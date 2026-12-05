import { PRICING, dollars, priceCents, savingsCents, stripeRecurring } from './pricing.ts';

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

// Every amount below comes from pricing.json. Change prices there, nowhere else.
function paidPlan(
  orderType: 'plan_1m' | 'plan_3m' | 'plan_6m' | 'plan_1y',
  label: string,
  every: string,
  priceEnvVar: string,
): PlanConfig {
  const cents = priceCents(orderType);
  const save = savingsCents(orderType);
  return {
    orderType,
    label,
    description: `Auto-renewing subscription (${dollars(cents)} ${every}${save > 0 ? `, save ${dollars(save)}` : ''}).`,
    mode: 'subscription',
    expectedCheckoutAmountCents: cents,
    recurringAmountCents: cents,
    ...stripeRecurring(orderType),
    priceEnvVar,
    eligibleForReferralReward: true,
    fulfillmentJobType: 'create_account',
  };
}

const trialTarget = PRICING.trialConvertsTo;

export const PLAN_CATALOG: Record<OrderType, PlanConfig> = {
  plan_1m: paidPlan('plan_1m', 'PulsePass 1-Month Plan', 'every month', 'STRIPE_PRICE_PLAN_1M'),
  plan_3m: paidPlan('plan_3m', 'PulsePass 3-Month Plan', 'every 3 months', 'STRIPE_PRICE_PLAN_3M'),
  plan_6m: paidPlan('plan_6m', 'PulsePass 6-Month Plan', 'every 6 months', 'STRIPE_PRICE_PLAN_6M'),
  plan_1y: paidPlan('plan_1y', 'PulsePass 1-Year Plan', 'every year', 'STRIPE_PRICE_PLAN_1Y'),
  trial_1d: {
    orderType: 'trial_1d',
    label: 'PulsePass 1-Day Free Trial',
    description: `24-hour full access trial (card required; auto-converts to ${dollars(priceCents(trialTarget))}/mo unless canceled).`,
    mode: 'subscription',
    expectedCheckoutAmountCents: priceCents('trial_1d'),
    recurringAmountCents: priceCents(trialTarget),
    ...stripeRecurring(trialTarget),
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
    expectedCheckoutAmountCents: priceCents('password_reset'),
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
