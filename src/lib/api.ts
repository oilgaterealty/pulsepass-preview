import { supabase } from './supabase';
import type {
  Order,
  OrderType,
  Profile,
  ReferralLedgerEntry,
  SupportMessage,
} from '../types/database';

function requireClient() {
  if (!supabase) {
    throw new Error(
      'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured yet.',
    );
  }
  return supabase;
}

export async function fetchCustomerPortalData(userId: string): Promise<{
  profile: Profile | null;
  orders: Order[];
  referrals: ReferralLedgerEntry[];
  messages: SupportMessage[];
}> {
  const client = requireClient();

  const [profileRes, ordersRes, referralsRes, messagesRes] = await Promise.all([
    client
      .from('profiles')
      .select(
        'id, email, service_username, referral_code, referred_by_user_id, referral_reward_claimed, subscription_status, active_plan, current_period_end, free_months_earned, trial_used, created_at',
      )
      .eq('id', userId)
      .maybeSingle<Profile>(),
    client
      .from('orders')
      .select(
        'id, user_id, stripe_session_id, stripe_payment_intent_id, stripe_subscription_id, order_type, amount_cents, status, payment_double_checked_at, created_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)
      .returns<Order[]>(),
    client
      .from('referral_ledger')
      .select(
        'id, referrer_user_id, referred_user_id, triggering_order_id, reward_months, status, stripe_credit_applied_at, created_at',
      )
      .eq('referrer_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25)
      .returns<ReferralLedgerEntry[]>(),
    client
      .from('support_messages')
      .select('id, user_id, sender, message, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(100)
      .returns<SupportMessage[]>(),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (ordersRes.error) throw ordersRes.error;
  if (referralsRes.error) throw referralsRes.error;
  if (messagesRes.error) throw messagesRes.error;

  return {
    profile: profileRes.data ?? null,
    orders: ordersRes.data ?? [],
    referrals: referralsRes.data ?? [],
    messages: messagesRes.data ?? [],
  };
}

export async function createCheckoutSession(params: {
  orderType: OrderType;
  referralCode?: string;
}): Promise<{ url: string; session_id: string; order_id: string }> {
  const client = requireClient();
  const baseUrl = window.location.href.split('#')[0].split('?')[0];

  const { data, error } = await client.functions.invoke('pulsepass-create-checkout-session', {
    body: {
      order_type: params.orderType,
      referral_code: params.referralCode || undefined,
      success_url: `${baseUrl}?checkout=success&order_type=${params.orderType}#portal`,
      cancel_url: `${baseUrl}?checkout=canceled&order_type=${params.orderType}#pricing`,
    },
  });

  if (error) {
    throw new Error(error.message || 'Unable to start Stripe Checkout');
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  if (!data?.url) {
    throw new Error('Checkout URL was not returned');
  }
  return data;
}

export async function sendSupportMessage(params: {
  message?: string;
  topic?: string;
}): Promise<{
  customer_message: SupportMessage;
  agent_reply: SupportMessage;
  offer_password_reset?: boolean;
}> {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('pulsepass-support-chat', {
    body: {
      action: params.topic && !params.message ? 'quick_topic' : 'send',
      message: params.message,
      topic: params.topic,
    },
  });

  if (error) throw new Error(error.message || 'Support request failed');
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function createPasswordResetCheckout(): Promise<{
  checkout_url: string;
  session_id: string;
  order_id: string;
}> {
  const client = requireClient();
  const baseUrl = window.location.href.split('#')[0].split('?')[0];

  const { data, error } = await client.functions.invoke('pulsepass-support-chat', {
    body: {
      action: 'create_password_reset_checkout',
      success_url: `${baseUrl}?checkout=success&order_type=password_reset#portal`,
      cancel_url: `${baseUrl}?checkout=canceled&order_type=password_reset#portal`,
    },
  });

  if (error) throw new Error(error.message || 'Failed to launch password reset checkout');
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function updateServiceUsername(userId: string, serviceUsername: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('profiles')
    .update({ service_username: serviceUsername })
    .eq('id', userId);
  if (error) throw error;
}
