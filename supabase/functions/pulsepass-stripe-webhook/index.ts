import { PRICING } from '../_shared/pricing.ts';
import type Stripe from 'npm:stripe@17';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabase.ts';
import { getStripeClient, stripeCryptoProvider } from '../_shared/stripe.ts';
import { PLAN_CATALOG, isValidOrderType, type OrderType } from '../_shared/plans.ts';
import { findQueuedJobId, runInBackground, triggerFulfillmentIntake } from '../_shared/intake.ts';

const ONE_MONTH_REFERRAL_CREDIT_CENTS = PRICING.referralCreditCents; // $30.00 credit applied via Stripe Customer Balance Transaction

function toIsoFromUnix(unixSeconds: number | null | undefined): string | null {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return null;
  }
  return new Date(unixSeconds * 1000).toISOString();
}

function mapStripeSubStatus(status: string): string {
  switch (status) {
    case 'active':
    case 'trialing':
    case 'past_due':
    case 'canceled':
      return status;
    case 'incomplete_expired':
    case 'unpaid':
      return 'expired';
    default:
      return 'inactive';
  }
}

async function processFirstPaidReferralReward(params: {
  admin: SupabaseClient;
  stripe: Stripe;
  referredUserId: string;
  triggeringOrderId: string;
}): Promise<string | null> {
  const { admin, stripe, referredUserId, triggeringOrderId } = params;

  // Atomically claim the referral reward once so replays or subsequent renewals never double-credit.
  const { data: claimedProfile, error: claimErr } = await admin
    .from('profiles')
    .update({ referral_reward_claimed: true })
    .eq('id', referredUserId)
    .eq('referral_reward_claimed', false)
    .not('referred_by_user_id', 'is', null)
    .select('id, referred_by_user_id')
    .maybeSingle();

  if (claimErr || !claimedProfile || !claimedProfile.referred_by_user_id) {
    return null;
  }

  const referrerId = claimedProfile.referred_by_user_id;

  const { data: referrerProfile } = await admin
    .from('profiles')
    .select('id, email, service_username, stripe_customer_id')
    .eq('id', referrerId)
    .maybeSingle();

  if (!referrerProfile) {
    return null;
  }

  // Apply 1-month ($30.00) Stripe Customer Balance credit so it automatically offsets the next invoice
  // across monthly ($30), 3-month ($75), 6-month ($150), or annual ($300) subscriptions.
  let referrerStripeCustomerId = referrerProfile.stripe_customer_id as string | null;
  if (!referrerStripeCustomerId) {
    const customer = await stripe.customers.create({
      email: referrerProfile.email,
      metadata: {
        user_id: referrerProfile.id,
        service_username: referrerProfile.service_username ?? '',
      },
    });
    referrerStripeCustomerId = customer.id;
    await admin
      .from('profiles')
      .update({ stripe_customer_id: referrerStripeCustomerId })
      .eq('id', referrerId);
  }

  const balanceTx = await stripe.customers.createBalanceTransaction(
    referrerStripeCustomerId,
    {
      amount: -ONE_MONTH_REFERRAL_CREDIT_CENTS,
      currency: 'usd',
      description: `1-month referral credit earned from order ${triggeringOrderId}`,
      metadata: {
        referrer_user_id: referrerId,
        referred_user_id: referredUserId,
        triggering_order_id: triggeringOrderId,
      },
    },
    {
      idempotencyKey: `ref_credit_${referredUserId}_${triggeringOrderId}`,
    },
  );

  await admin.from('referral_ledger').upsert(
    {
      referrer_user_id: referrerId,
      referred_user_id: referredUserId,
      triggering_order_id: triggeringOrderId,
      reward_months: 1,
      status: 'earned',
      stripe_credit_applied_at: new Date().toISOString(),
      stripe_credit_reference: balanceTx.id,
    },
    { onConflict: 'referred_user_id' },
  );

  await admin.rpc('increment_free_months_earned', {
    target_user_id: referrerId,
    months_delta: 1,
  });

  const { error: rewardJobErr } = await admin.from('fulfillment_jobs').upsert(
    {
      order_id: triggeringOrderId,
      user_id: referrerId,
      job_type: 'extend_month',
      status: 'queued',
      manual_approval_required: false,
    },
    {
      onConflict: 'order_id,user_id,job_type',
      ignoreDuplicates: true,
    },
  );
  if (rewardJobErr) {
    console.error(`[stripe-webhook] referral reward job insert failed for order ${triggeringOrderId}: ${rewardJobErr.message}`);
  }

  return findQueuedJobId(admin, {
    orderId: triggeringOrderId,
    userId: referrerId,
    jobType: 'extend_month',
  });
}

async function handleCheckoutCompleted(
  admin: SupabaseClient,
  stripe: Stripe,
  eventSession: Stripe.Checkout.Session,
): Promise<{ duplicate?: boolean; ignored?: boolean; reason?: string; intakeJobIds?: string[] }> {
  // 2nd-step live Stripe API re-verification
  const liveSession = await stripe.checkout.sessions.retrieve(eventSession.id, {
    expand: ['payment_intent', 'subscription'],
  });

  const { data: existingOrder } = await admin
    .from('orders')
    .select('id, user_id, order_type, amount_cents, status, payment_double_checked_at')
    .eq('stripe_session_id', liveSession.id)
    .maybeSingle();

  if (
    existingOrder &&
    (existingOrder.payment_double_checked_at !== null ||
      ['paid_verified', 'provisioning', 'active'].includes(existingOrder.status))
  ) {
    return { duplicate: true };
  }

  const userId = liveSession.metadata?.user_id ?? liveSession.client_reference_id ?? existingOrder?.user_id;
  const rawOrderType = liveSession.metadata?.order_type ?? existingOrder?.order_type;

  if (!userId || !isValidOrderType(rawOrderType)) {
    return { ignored: true, reason: 'Missing or invalid user_id / order_type metadata' };
  }

  const orderType: OrderType = rawOrderType;
  const plan = PLAN_CATALOG[orderType];

  if (liveSession.status !== 'complete') {
    return { ignored: true, reason: `Live checkout session status is ${liveSession.status}` };
  }

  const liveSub =
    typeof liveSession.subscription === 'object' && liveSession.subscription !== null
      ? (liveSession.subscription as Stripe.Subscription)
      : null;

  const livePiId =
    typeof liveSession.payment_intent === 'string'
      ? liveSession.payment_intent
      : liveSession.payment_intent?.id ?? null;

  const liveSubId =
    typeof liveSession.subscription === 'string'
      ? liveSession.subscription
      : liveSub?.id ?? null;

  // Strict live amount & payment status check
  const isTrialValid =
    orderType === 'trial_1d' &&
    // Stripe reports $0 trial subscription checkouts as 'paid' (card collected) or 'no_payment_required'.
    (liveSession.payment_status === 'no_payment_required' || liveSession.payment_status === 'paid') &&
    (liveSession.amount_total ?? 0) === 0 &&
    liveSub?.status === 'trialing';

  const isPaidValid =
    orderType !== 'trial_1d' &&
    liveSession.payment_status === 'paid' &&
    liveSession.amount_total === plan.expectedCheckoutAmountCents;

  if (!isTrialValid && !isPaidValid) {
    if (existingOrder) {
      await admin
        .from('orders')
        .update({ status: 'failed' })
        .eq('id', existingOrder.id);
    }
    return {
      ignored: true,
      reason: `Verification failed: payment_status=${liveSession.payment_status}, amount_total=${liveSession.amount_total}`,
    };
  }

  const verifiedAt = new Date().toISOString();

  const { data: verifiedOrder, error: orderUpsertErr } = await admin
    .from('orders')
    .upsert(
      {
        user_id: userId,
        stripe_session_id: liveSession.id,
        stripe_payment_intent_id: livePiId,
        stripe_subscription_id: liveSubId,
        order_type: orderType,
        amount_cents: plan.expectedCheckoutAmountCents,
        status: 'paid_verified',
        payment_double_checked_at: verifiedAt,
      },
      { onConflict: 'stripe_session_id' },
    )
    .select('id')
    .single();

  if (orderUpsertErr || !verifiedOrder) {
    throw new Error(`Failed to persist verified order: ${orderUpsertErr?.message ?? 'unknown'}`);
  }

  const stripeCustomerId =
    typeof liveSession.customer === 'string'
      ? liveSession.customer
      : liveSession.customer?.id ?? null;

  if (orderType !== 'password_reset') {
    const profilePatch: Record<string, unknown> = {
      active_plan: orderType,
      subscription_status: orderType === 'trial_1d' ? 'trialing' : 'active',
      stripe_subscription_id: liveSubId,
      current_period_end: toIsoFromUnix(liveSub?.current_period_end),
    };
    if (stripeCustomerId) {
      profilePatch.stripe_customer_id = stripeCustomerId;
    }
    if (orderType === 'trial_1d') {
      profilePatch.trial_used = true;
    }

    await admin.from('profiles').update(profilePatch).eq('id', userId);
  }

  const { error: jobInsertErr } = await admin.from('fulfillment_jobs').upsert(
    {
      order_id: verifiedOrder.id,
      user_id: userId,
      job_type: plan.fulfillmentJobType,
      status: 'queued',
      manual_approval_required: false,
    },
    {
      onConflict: 'order_id,user_id,job_type',
      ignoreDuplicates: true,
    },
  );
  if (jobInsertErr) {
    console.error(`[stripe-webhook] fulfillment job insert failed for order ${verifiedOrder.id}: ${jobInsertErr.message}`);
  }

  await admin
    .from('orders')
    .update({ status: 'provisioning' })
    .eq('id', verifiedOrder.id);

  // Instant intake applies to every verified intake: free trials AND paid orders.
  const intakeJobIds: string[] = [];
  const customerJobId = await findQueuedJobId(admin, {
    orderId: verifiedOrder.id,
    userId,
    jobType: plan.fulfillmentJobType,
  });
  if (customerJobId) intakeJobIds.push(customerJobId);

  // Referral reward runs ONLY on the referred user's FIRST real paid plan checkout (never on trial or password_reset)
  if (plan.eligibleForReferralReward) {
    const rewardJobId = await processFirstPaidReferralReward({
      admin,
      stripe,
      referredUserId: userId,
      triggeringOrderId: verifiedOrder.id,
    });
    if (rewardJobId) intakeJobIds.push(rewardJobId);
  }

  return { intakeJobIds };
}

async function handleInvoicePaid(
  admin: SupabaseClient,
  stripe: Stripe,
  eventInvoice: Stripe.Invoice,
): Promise<string[]> {
  const liveInvoice = await stripe.invoices.retrieve(eventInvoice.id, {
    expand: ['subscription'],
  });

  if (!liveInvoice.paid || (liveInvoice.amount_paid ?? 0) <= 0) {
    return [];
  }

  const sub =
    typeof liveInvoice.subscription === 'object' && liveInvoice.subscription !== null
      ? (liveInvoice.subscription as Stripe.Subscription)
      : null;

  const customerId =
    typeof liveInvoice.customer === 'string'
      ? liveInvoice.customer
      : liveInvoice.customer?.id ?? null;

  if (!customerId) {
    return [];
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('id, active_plan, referral_reward_claimed, referred_by_user_id')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();

  if (!profile) {
    return [];
  }

  const periodEnd = toIsoFromUnix(sub?.current_period_end ?? liveInvoice.lines?.data?.[0]?.period?.end);
  const convertedPlan = profile.active_plan === 'trial_1d' ? 'plan_1m' : profile.active_plan;

  await admin
    .from('profiles')
    .update({
      subscription_status: 'active',
      active_plan: convertedPlan,
      current_period_end: periodEnd,
    })
    .eq('id', profile.id);

  // If this user started on a 1-day trial and just paid their first real conversion invoice,
  // record a verified invoice order and credit the referrer now.
  if (
    liveInvoice.billing_reason === 'subscription_cycle' &&
    profile.referred_by_user_id &&
    !profile.referral_reward_claimed &&
    (liveInvoice.amount_paid ?? 0) >= PLAN_CATALOG.plan_1m.expectedCheckoutAmountCents
  ) {
    const syntheticSessionId = `inv_${liveInvoice.id}`;
    const piId =
      typeof liveInvoice.payment_intent === 'string'
        ? liveInvoice.payment_intent
        : liveInvoice.payment_intent?.id ?? null;

    const { data: convOrder } = await admin
      .from('orders')
      .upsert(
        {
          user_id: profile.id,
          stripe_session_id: syntheticSessionId,
          stripe_payment_intent_id: piId,
          stripe_subscription_id: sub?.id ?? null,
          order_type: (isValidOrderType(convertedPlan) ? convertedPlan : 'plan_1m'),
          amount_cents: liveInvoice.amount_paid,
          status: 'active',
          payment_double_checked_at: new Date().toISOString(),
        },
        { onConflict: 'stripe_session_id' },
      )
      .select('id')
      .single();

    if (convOrder) {
      const rewardJobId = await processFirstPaidReferralReward({
        admin,
        stripe,
        referredUserId: profile.id,
        triggeringOrderId: convOrder.id,
      });
      return rewardJobId ? [rewardJobId] : [];
    }
  }
  return [];
}

async function handleSubscriptionLifecycle(
  admin: SupabaseClient,
  subscription: Stripe.Subscription,
) {
  const customerId =
    typeof subscription.customer === 'string'
      ? subscription.customer
      : subscription.customer?.id ?? null;

  if (!customerId) {
    return;
  }

  await admin
    .from('profiles')
    .update({
      subscription_status: mapStripeSubStatus(subscription.status),
      stripe_subscription_id: subscription.id,
      current_period_end: toIsoFromUnix(subscription.current_period_end),
    })
    .eq('stripe_customer_id', customerId);
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const signature = req.headers.get('stripe-signature');
  const webhookSecret = (Deno.env.get('PULSEPASS_STRIPE_WEBHOOK_SECRET') ?? Deno.env.get('STRIPE_WEBHOOK_SECRET'));

  if (!signature || !webhookSecret) {
    return jsonResponse({ error: 'Missing webhook signature or secret' }, 400);
  }

  const rawBody = await req.text();
  const stripe = getStripeClient();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      webhookSecret,
      undefined,
      stripeCryptoProvider,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid signature';
    return jsonResponse({ error: `Webhook signature verification failed: ${msg}` }, 400);
  }

  const admin = getAdminClient();

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const { intakeJobIds = [], ...result } = await handleCheckoutCompleted(
          admin,
          stripe,
          event.data.object as Stripe.Checkout.Session,
        );
        if (intakeJobIds.length) {
          await runInBackground(triggerFulfillmentIntake(intakeJobIds));
        }
        return jsonResponse({ received: true, ...result, intake_triggered: intakeJobIds.length }, 200);
      }
      case 'invoice.paid': {
        const intakeJobIds = await handleInvoicePaid(admin, stripe, event.data.object as Stripe.Invoice);
        if (intakeJobIds.length) {
          await runInBackground(triggerFulfillmentIntake(intakeJobIds));
        }
        return jsonResponse({ received: true, intake_triggered: intakeJobIds.length }, 200);
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        await handleSubscriptionLifecycle(admin, event.data.object as Stripe.Subscription);
        return jsonResponse({ received: true }, 200);
      }
      default:
        return jsonResponse({ received: true, ignored: true, event_type: event.type }, 200);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook handler failure';
    return jsonResponse({ error: message }, 500);
  }
});
