export type OrderType = 'plan_1m' | 'plan_3m' | 'plan_6m' | 'plan_1y' | 'trial_1d' | 'password_reset';

export type OrderStatus = 'pending' | 'paid_verified' | 'provisioning' | 'active' | 'failed';

export type SubscriptionStatus =
  | 'inactive'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'expired';

export interface Profile {
  id: string;
  email: string;
  service_username: string | null;
  referral_code: string;
  referred_by_user_id: string | null;
  referral_reward_claimed: boolean;
  subscription_status: SubscriptionStatus;
  active_plan: Exclude<OrderType, 'password_reset'> | null;
  current_period_end: string | null;
  free_months_earned: number;
  trial_used: boolean;
  created_at: string;
}

export interface Order {
  id: string;
  user_id: string;
  stripe_session_id: string;
  stripe_payment_intent_id: string | null;
  stripe_subscription_id: string | null;
  order_type: OrderType;
  amount_cents: number;
  status: OrderStatus;
  payment_double_checked_at: string | null;
  created_at: string;
}

export interface ReferralLedgerEntry {
  id: string;
  referrer_user_id: string;
  referred_user_id: string;
  triggering_order_id: string | null;
  reward_months: number;
  status: 'pending_payment' | 'earned' | 'applied_at_warehouse';
  stripe_credit_applied_at: string | null;
  created_at: string;
}

export interface SupportMessage {
  id: string;
  user_id: string;
  sender: 'customer' | 'agent';
  message: string;
  created_at: string;
}

export interface PlanDefinition {
  id: OrderType;
  name: string;
  tagline: string;
  priceDisplay: string;
  cadence: string;
  savingsBadge?: string;
  badge?: string;
  highlight?: boolean;
  features: string[];
  ctaLabel: string;
}
