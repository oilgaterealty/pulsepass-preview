import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type Stripe from 'npm:stripe@17';
import { PLAN_CATALOG, type OrderType, sanitizeRedirectUrl } from './plans.ts';

export interface ProfileRow {
  id: string;
  email: string;
  service_username: string | null;
  referral_code: string;
  referred_by_user_id: string | null;
  referral_reward_claimed: boolean;
  subscription_status: string;
  active_plan: string | null;
  current_period_end: string | null;
  free_months_earned: number;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  trial_used: boolean;
}

export interface CheckoutSessionResult {
  url: string;
  session_id: string;
  order_id: string;
}

function buildLineItem(orderType: OrderType): Stripe.Checkout.SessionCreateParams.LineItem {
  const plan = PLAN_CATALOG[orderType];
  const configuredPriceId = plan.priceEnvVar ? Deno.env.get(plan.priceEnvVar)?.trim() : '';

  if (configuredPriceId) {
    return {
      price: configuredPriceId,
      quantity: 1,
    };
  }

  if (plan.mode === 'subscription') {
    return {
      price_data: {
        currency: 'usd',
        unit_amount: plan.recurringAmountCents ?? plan.expectedCheckoutAmountCents,
        recurring: {
          interval: plan.interval ?? 'month',
          interval_count: plan.intervalCount ?? 1,
        },
        product_data: {
          name: plan.label,
          description: plan.description,
        },
      },
      quantity: 1,
    };
  }

  return {
    price_data: {
      currency: 'usd',
      unit_amount: plan.expectedCheckoutAmountCents,
      product_data: {
        name: plan.label,
        description: plan.description,
      },
    },
    quantity: 1,
  };
}

export async function attachReferralIfEligible(
  admin: SupabaseClient,
  profile: ProfileRow,
  rawReferralCode?: string | null,
): Promise<string | null> {
  if (profile.referred_by_user_id) {
    return profile.referred_by_user_id;
  }

  const cleaned = (rawReferralCode ?? '').trim().toUpperCase();
  if (!cleaned) {
    return null;
  }

  const { data: referrer, error: referrerErr } = await admin
    .from('profiles')
    .select('id, referral_code')
    .eq('referral_code', cleaned)
    .neq('id', profile.id)
    .maybeSingle();

  if (referrerErr || !referrer) {
    return null;
  }

  const { error: updateErr } = await admin
    .from('profiles')
    .update({ referred_by_user_id: referrer.id })
    .eq('id', profile.id)
    .is('referred_by_user_id', null);

  if (!updateErr) {
    await admin
      .from('referral_ledger')
      .upsert(
        {
          referrer_user_id: referrer.id,
          referred_user_id: profile.id,
          reward_months: 1,
          status: 'pending_payment',
        },
        { onConflict: 'referred_user_id', ignoreDuplicates: true },
      );
    return referrer.id;
  }

  return null;
}

export async function createStripeCheckoutForUser(params: {
  admin: SupabaseClient;
  stripe: Stripe;
  profile: ProfileRow;
  orderType: OrderType;
  referralCode?: string | null;
  successUrl?: string | null;
  cancelUrl?: string | null;
}): Promise<CheckoutSessionResult> {
  const { admin, stripe, profile, orderType, referralCode, successUrl, cancelUrl } = params;
  const plan = PLAN_CATALOG[orderType];

  if (orderType === 'trial_1d' && profile.trial_used) {
    throw new Error('TRIAL_ALREADY_USED');
  }

  await attachReferralIfEligible(admin, profile, referralCode);

  let stripeCustomerId = profile.stripe_customer_id;
  if (!stripeCustomerId) {
    const customer = await stripe.customers.create({
      email: profile.email,
      metadata: {
        user_id: profile.id,
        service_username: profile.service_username ?? '',
      },
    });
    stripeCustomerId = customer.id;

    await admin
      .from('profiles')
      .update({ stripe_customer_id: stripeCustomerId })
      .eq('id', profile.id);
  }

  const resolvedSuccess = sanitizeRedirectUrl(
    successUrl,
    `/?checkout=success&order_type=${orderType}&session_id={CHECKOUT_SESSION_ID}#portal`,
  );
  const resolvedCancel = sanitizeRedirectUrl(
    cancelUrl,
    `/?checkout=canceled&order_type=${orderType}#pricing`,
  );

  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: plan.mode,
    customer: stripeCustomerId,
    client_reference_id: profile.id,
    line_items: [buildLineItem(orderType)],
    success_url: resolvedSuccess,
    cancel_url: resolvedCancel,
    // Referred friends do not receive a checkout discount; referrer earns 1 free month after paid conversion.
    allow_promotion_codes: false,
    metadata: {
      user_id: profile.id,
      order_type: orderType,
      expected_amount_cents: String(plan.expectedCheckoutAmountCents),
    },
  };

  if (plan.mode === 'subscription') {
    sessionParams.payment_method_collection = 'always';
    sessionParams.subscription_data = {
      metadata: {
        user_id: profile.id,
        order_type: orderType,
      },
    };

    if (orderType === 'trial_1d' && plan.trialPeriodDays) {
      sessionParams.subscription_data.trial_period_days = plan.trialPeriodDays;
      sessionParams.subscription_data.trial_settings = {
        end_behavior: {
          missing_payment_method: 'cancel',
        },
      };
    }
  } else {
    sessionParams.payment_intent_data = {
      metadata: {
        user_id: profile.id,
        order_type: orderType,
      },
    };
  }

  const session = await stripe.checkout.sessions.create(sessionParams);
  if (!session.url) {
    throw new Error('Stripe did not return a checkout URL');
  }

  const { data: orderRow, error: orderErr } = await admin
    .from('orders')
    .insert({
      user_id: profile.id,
      stripe_session_id: session.id,
      order_type: orderType,
      amount_cents: plan.expectedCheckoutAmountCents,
      status: 'pending',
    })
    .select('id')
    .single();

  if (orderErr || !orderRow) {
    throw new Error(`Failed to record pending order: ${orderErr?.message ?? 'unknown error'}`);
  }

  return {
    url: session.url,
    session_id: session.id,
    order_id: orderRow.id,
  };
}
