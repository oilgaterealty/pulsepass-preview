export type OrderType = 'plan_1m' | 'plan_3m' | 'plan_6m' | 'plan_1y' | 'trial_1d' | 'password_reset';

export interface PlanConfig {
  orderType: OrderType;
  label: string;
  description: string;
  mode: 'subscription' | 'payment';
  expectedCheckoutAmountCents: number;
  recurringAmountCents?: number;
  interval?: 'month' | 'year';
  intervalCount?: number;
  trialPeriodDays?: number;
  priceEnvVar?: string;
  eligibleForReferralReward: boolean;
  fulfillmentJobType: 'create_account' | 'activate_trial' | 'password_reset';
}

export const PLAN_CATALOG: Record<OrderType, PlanConfig> = {
  plan_1m: {
    orderType: 'plan_1m',
    label: 'PulsePass 1-Month Plan',
    description: 'Auto-renewing monthly subscription with instant service access.',
    mode: 'subscription',
    expectedCheckoutAmountCents: 3000,
    recurringAmountCents: 3000,
    interval: 'month',
    intervalCount: 1,
    priceEnvVar: 'STRIPE_PRICE_PLAN_1M',
    eligibleForReferralReward: true,
    fulfillmentJobType: 'create_account',
  },
  plan_3m: {
    orderType: 'plan_3m',
    label: 'PulsePass 3-Month Plan',
    description: 'Auto-renewing 3-month subscription ($75 every 3 months â€” Save $15).',
    mode: 'subscription',
    expectedCheckoutAmountCents: 7500,
    recurringAmountCents: 7500,
    interval: 'month',
    intervalCount: 3,
    priceEnvVar: 'STRIPE_PRICE_PLAN_3M',
    eligibleForReferralReward: true,
    fulfillmentJobType: 'create_account',
  },
  plan_6m: {
    orderType: 'plan_6m',
    label: 'PulsePass 6-Month Plan',
    description: 'Auto-renewing 6-month subscription ($150 every 6 months, save $30).',
    mode: 'subscription',
    expectedCheckoutAmountCents: 15000,
    recurringAmountCents: 15000,
    interval: 'month',
    intervalCount: 6,
    priceEnvVar: 'STRIPE_PRICE_PLAN_6M',
    eligibleForReferralReward: true,
    fulfillmentJobType: 'create_account',
  },
  plan_1y: {
    orderType: 'plan_1y',
    label: 'PulsePass 1-Year Plan',
    description: 'Auto-renewing annual subscription ($300/year â€” Save $60).',
    mode: 'subscription',
    expectedCheckoutAmountCents: 30000,
    recurringAmountCents: 30000,
    interval: 'year',
    intervalCount: 1,
    priceEnvVar: 'STRIPE_PRICE_PLAN_1Y',
    eligibleForReferralReward: true,
    fulfillmentJobType: 'create_account',
  },
  trial_1d: {
    orderType: 'trial_1d',
    label: 'PulsePass 1-Day Free Trial',
    description: '24-hour full access trial (card required; auto-converts to $30/mo unless canceled).',
    mode: 'subscription',
    expectedCheckoutAmountCents: 0,
    recurringAmountCents: 3000,
    interval: 'month',
    intervalCount: 1,
    trialPeriodDays: 1,
    priceEnvVar: 'STRIPE_PRICE_TRIAL_CONVERT_1M',
    eligibleForReferralReward: false,
    fulfillmentJobType: 'activate_trial',
  },
  password_reset: {
    orderType: 'password_reset',
    label: 'Service Password Reset',
    description: 'One-time priority service credential reset add-on.',
    mode: 'payment',
    expectedCheckoutAmountCents: 500,
    priceEnvVar: 'STRIPE_PRICE_PASSWORD_RESET',
    eligibleForReferralReward: false,
    fulfillmentJobType: 'password_reset',
  },
};

export function isValidOrderType(value: unknown): value is OrderType {
  return typeof value === 'string' && value in PLAN_CATALOG;
}

export function resolveBaseUrl(): string {
  const raw = ((Deno.env.get('PULSEPASS_APP_BASE_URL') ?? Deno.env.get('APP_BASE_URL')) ?? 'http://localhost:5173').trim();
  return raw.replace(/\/+$/, '');
}

export function sanitizeRedirectUrl(candidate: unknown, fallbackPath: string): string {
  const baseUrl = resolveBaseUrl();
  const baseOrigin = new URL(baseUrl).origin;
  if (typeof candidate === 'string' && candidate.trim().length > 0) {
    try {
      const parsed = new URL(candidate);
      if (parsed.origin === baseOrigin) {
        return parsed.toString();
      }
    } catch {
      // Fall through to safe default
    }
  }
  return `${baseUrl}${fallbackPath}`;
}
