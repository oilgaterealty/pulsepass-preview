import { MONTHLY_CENTS, PRICING, dollars, paidPlanList, priceShort } from '../_shared/pricing.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, getAuthenticatedUser } from '../_shared/supabase.ts';
import { getStripeClient } from '../_shared/stripe.ts';
import { createStripeCheckoutForUser, type ProfileRow } from '../_shared/checkout.ts';

type SupportAction = 'history' | 'send' | 'quick_topic' | 'create_password_reset_checkout';

interface OrderSnapshot {
  id: string;
  order_type: string;
  status: string;
  amount_cents: number;
  payment_double_checked_at: string | null;
  created_at: string;
}

function formatPlanLabel(plan: string | null): string {
  switch (plan) {
    case 'plan_1m':
      return `1-Month Plan (${priceShort('plan_1m')})`;
    case 'plan_3m':
      return `3-Month Plan (${priceShort('plan_3m')})`;
    case 'plan_6m':
      return `6-Month Plan (${priceShort('plan_6m')})`;
    case 'plan_1y':
      return `1-Year Plan (${priceShort('plan_1y')})`;
    case 'trial_1d':
      return '1-Day Free Trial';
    default:
      return 'No active plan';
  }
}

function buildTroubleshootingReply(params: {
  topic: string;
  message: string;
  profile: ProfileRow;
  latestOrder: OrderSnapshot | null;
}): { reply: string; offerPasswordReset: boolean } {
  const { topic, message, profile, latestOrder } = params;
  const normalized = `${topic} ${message}`.toLowerCase();

  if (
    normalized.includes('password') ||
    normalized.includes('reset') ||
    normalized.includes('forgot') ||
    normalized.includes('locked')
  ) {
    return {
      reply: [
        `Password reset for service username "${profile.service_username ?? 'not set yet'}":`,
        '1. Your portal login password can be refreshed via email sign-in, while resetting your provisioned service password triggers a dedicated fulfillment job.',
        '2. Use the "$5 Password Reset" button below to open Stripe Checkout ($5.00 one-time). Once verified, our provisioning queue executes your credential reset automatically.',
      ].join('\n'),
      offerPasswordReset: true,
    };
  }

  if (
    normalized.includes('login') ||
    normalized.includes('sign in') ||
    normalized.includes('credential') ||
    normalized.includes('cannot access')
  ) {
    return {
      reply: [
        `Login check for ${profile.email}:`,
        `• Service Username: ${profile.service_username ?? 'Not configured — add one in your Account card'}`,
        `• Subscription Status: ${profile.subscription_status.toUpperCase()} (${formatPlanLabel(profile.active_plan)})`,
        '• Make sure you are signing into the service with your exact Service Username (case-sensitive) and the password chosen at signup.',
        'If your service password was changed or needs a reset, click "$5 Password Reset" below to queue an immediate reset.',
      ].join('\n'),
      offerPasswordReset: true,
    };
  }

  if (
    normalized.includes('activation') ||
    normalized.includes('order') ||
    normalized.includes('pending') ||
    normalized.includes('provisioning') ||
    normalized.includes('status')
  ) {
    if (!latestOrder) {
      return {
        reply:
          'We do not see any completed or pending orders on your account yet. Choose a plan or start your 1-Day Free Trial from the Pricing tab to activate access.',
        offerPasswordReset: false,
      };
    }

    const verifiedText = latestOrder.payment_double_checked_at
      ? `verified at ${new Date(latestOrder.payment_double_checked_at).toLocaleString('en-US')}`
      : 'awaiting Stripe verification';

    return {
      reply: [
        `Latest order summary (${latestOrder.order_type}):`,
        `• Order Status: ${latestOrder.status.toUpperCase()} (${verifiedText})`,
        `• Subscription State: ${profile.subscription_status.toUpperCase()}`,
        'Orders move from Pending → Paid Verified → Provisioning → Active automatically. If your order has been in Provisioning for over 10 minutes, reply here with any error details and our team will review the fulfillment queue.',
      ].join('\n'),
      offerPasswordReset: false,
    };
  }

  if (
    normalized.includes('trial') ||
    normalized.includes('cancel') ||
    normalized.includes('renew') ||
    normalized.includes('billing') ||
    normalized.includes('charge')
  ) {
    const renewLine = profile.current_period_end
      ? `Current period ends: ${new Date(profile.current_period_end).toLocaleString('en-US')}.`
      : 'No renewal date scheduled yet.';
    return {
      reply: [
        `Billing & Renewal details (${formatPlanLabel(profile.active_plan)}):`,
        `• Status: ${profile.subscription_status.toUpperCase()}`,
        `• ${renewLine}`,
        `• 1-Day Free Trials require a card on file and auto-convert to ${dollars(MONTHLY_CENTS)}/month after 24 hours unless canceled beforehand. Paid plans (${paidPlanList()}) auto-renew at the end of each cycle.`,
      ].join('\n'),
      offerPasswordReset: false,
    };
  }

  if (normalized.includes('referral') || normalized.includes('friend') || normalized.includes('free month')) {
    return {
      reply: [
        `Referral status for code ${profile.referral_code}:`,
        `• Free Months Earned: ${profile.free_months_earned}`,
        `• Share your referral link from the Referral Card. When a friend signs up with your code and completes their first paid plan (${paidPlanList()} — trials do not trigger rewards), you automatically receive a ${dollars(PRICING.referralCreditCents)} (1-month) credit on your next Stripe invoice.`,
      ].join('\n'),
      offerPasswordReset: false,
    };
  }

  return {
    reply: [
      `Hi ${profile.service_username ?? profile.email} — here is your current account snapshot:`,
      `• Plan: ${formatPlanLabel(profile.active_plan)} (${profile.subscription_status})`,
      `• Free Months Earned: ${profile.free_months_earned}`,
      'Use the quick troubleshooting topics (Login Issue, Activation Status, Billing & Trial, Referral Credit) or trigger a $5 Password Reset below anytime.',
    ].join('\n'),
    offerPasswordReset: false,
  };
}

async function fetchLatestOrder(admin: SupabaseClient, userId: string): Promise<OrderSnapshot | null> {
  const { data } = await admin
    .from('orders')
    .select('id, order_type, status, amount_cents, payment_double_checked_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<OrderSnapshot>();
  return data ?? null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, req);
  }

  try {
    const admin = getAdminClient();
    const user = await getAuthenticatedUser(req, admin);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized' }, 401, req);
    }

    const body = await req.json().catch(() => ({}));
    const action = (body?.action ?? 'send') as SupportAction;

    const { data: profile, error: profileErr } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single<ProfileRow>();

    if (profileErr || !profile) {
      return jsonResponse({ error: 'Customer profile not found' }, 404, req);
    }

    if (action === 'history') {
      const { data: messages, error: msgErr } = await admin
        .from('support_messages')
        .select('id, user_id, sender, message, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .limit(100);

      if (msgErr) {
        return jsonResponse({ error: msgErr.message }, 500, req);
      }

      return jsonResponse({ messages: messages ?? [] }, 200, req);
    }

    if (action === 'create_password_reset_checkout') {
      const stripe = getStripeClient();
      const checkout = await createStripeCheckoutForUser({
        admin,
        stripe,
        profile,
        orderType: 'password_reset',
        successUrl: typeof body?.success_url === 'string' ? body.success_url : null,
        cancelUrl: typeof body?.cancel_url === 'string' ? body.cancel_url : null,
      });

      await admin.from('support_messages').insert([
        {
          user_id: user.id,
          sender: 'customer',
          message: 'Requested $5 Password Reset checkout link.',
        },
        {
          user_id: user.id,
          sender: 'agent',
          message:
            'Your $5.00 Password Reset Stripe Checkout session is ready. Once payment is verified, your service password reset job will be queued automatically.',
        },
      ]);

      return jsonResponse(
        {
          checkout_url: checkout.url,
          session_id: checkout.session_id,
          order_id: checkout.order_id,
        },
        200,
        req,
      );
    }

    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    const topic = typeof body?.topic === 'string' ? body.topic.trim() : '';
    const customerText = rawMessage || (topic ? `Troubleshooting help: ${topic}` : '');

    if (!customerText || customerText.length > 4000) {
      return jsonResponse({ error: 'Message must be between 1 and 4000 characters' }, 400, req);
    }

    const latestOrder = await fetchLatestOrder(admin, user.id);
    const { reply, offerPasswordReset } = buildTroubleshootingReply({
      topic,
      message: customerText,
      profile,
      latestOrder,
    });

    const { data: insertedRows, error: insertErr } = await admin
      .from('support_messages')
      .insert([
        {
          user_id: user.id,
          sender: 'customer',
          message: customerText,
        },
        {
          user_id: user.id,
          sender: 'agent',
          message: reply,
        },
      ])
      .select('id, user_id, sender, message, created_at');

    if (insertErr || !insertedRows || insertedRows.length < 2) {
      return jsonResponse({ error: insertErr?.message ?? 'Failed to save support messages' }, 500, req);
    }

    return jsonResponse(
      {
        customer_message: insertedRows[0],
        agent_reply: insertedRows[1],
        offer_password_reset: offerPasswordReset,
      },
      200,
      req,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Support endpoint error';
    return jsonResponse({ error: message }, 500, req);
  }
});
