import type { OrderType, PlanDefinition } from '../types/database';
import {
  MONTHLY_CENTS,
  PAID_PLANS,
  PRICING,
  dollars,
  effectiveMonthly,
  priceCents,
  priceShort,
  savingsCents,
  type PaidPlan,
} from '../../supabase/functions/_shared/pricing.ts';

// Every price on the site comes from supabase/functions/_shared/pricing.json.
export const MONTHLY_PRICE = dollars(MONTHLY_CENTS);
export const REFERRAL_CREDIT = dollars(PRICING.referralCreditCents);
export const PASSWORD_RESET_PRICE = dollars(priceCents('password_reset'));
export const PAID_PRICE_LIST = (() => {
  const all = PAID_PLANS.map((p) => dollars(priceCents(p)));
  return `${all.slice(0, -1).join(', ')}, or ${all[all.length - 1]}`;
})();
export { priceShort };

const price = (p: PaidPlan) => dollars(priceCents(p));
const saveBadge = (p: PaidPlan) => `Save ${dollars(savingsCents(p))}`;
const rateLine = (p: PaidPlan) => `${effectiveMonthly(p)} effective monthly rate (${dollars(savingsCents(p))} saved)`;

export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'plan_1m',
    name: 'Monthly Access',
    tagline: 'Flexible month-to-month access with instant provisioning.',
    priceDisplay: price('plan_1m'),
    cadence: '/ month',
    features: [
      'Instant account activation after payment verification',
      'Dedicated service username provisioning',
      'Auto-renews monthly — cancel anytime',
      'Full portal & live order status tracking',
    ],
    ctaLabel: `Start Monthly (${price('plan_1m')})`,
  },
  {
    id: 'plan_3m',
    name: 'Quarterly Pass',
    tagline: 'Our most popular tier for uninterrupted 90-day coverage.',
    priceDisplay: price('plan_3m'),
    cadence: '/ 3 months',
    savingsBadge: saveBadge('plan_3m'),
    badge: 'Most Popular',
    highlight: true,
    features: [
      'Everything in Monthly Access',
      rateLine('plan_3m'),
      'Auto-renews every 3 months',
      'Priority provisioning & portal support',
    ],
    ctaLabel: `Choose 3-Month (${price('plan_3m')})`,
  },
  {
    id: 'plan_6m',
    name: '6-Month Pass',
    tagline: 'Half a year of uninterrupted access at a locked-in rate.',
    priceDisplay: price('plan_6m'),
    cadence: '/ 6 months',
    savingsBadge: saveBadge('plan_6m'),
    features: [
      'Everything in Quarterly Pass',
      rateLine('plan_6m'),
      'Auto-renews every 6 months',
      'Priority provisioning & portal support',
    ],
    ctaLabel: `Choose 6-Month (${price('plan_6m')})`,
  },
  {
    id: 'plan_1y',
    name: 'Annual Pass',
    tagline: 'Lock in a full year of continuous access at the lowest rate.',
    priceDisplay: price('plan_1y'),
    cadence: '/ year',
    savingsBadge: saveBadge('plan_1y'),
    badge: 'Best Value',
    features: [
      'Everything in 6-Month Pass',
      rateLine('plan_1y'),
      'Auto-renews annually — stackable with referral credits',
      'Zero monthly renewal interruptions',
    ],
    ctaLabel: `Go Annual (${price('plan_1y')})`,
  },
];

export const TRIAL_PLAN: PlanDefinition = {
  id: 'trial_1d',
  name: '1-Day Free Trial',
  tagline: 'Test full access for 24 hours before your subscription begins.',
  priceDisplay: '$0',
  cadence: 'for 24 hours',
  badge: 'Card Required',
  features: [
    'Full service access for 24 hours with zero upfront charge',
    'Payment method required on file to activate trial',
    'Automatically expires if canceled before the 24-hour mark',
    `Auto-converts to ${MONTHLY_PRICE}/month if not canceled within 24 hours`,
  ],
  ctaLabel: 'Start 1-Day Trial ($0)',
};

export function getPlanDisplayName(orderType: OrderType | string | null): string {
  switch (orderType) {
    case 'plan_1m':
      return `Monthly Access (${priceShort('plan_1m')})`;
    case 'plan_3m':
      return `Quarterly Pass (${priceShort('plan_3m')})`;
    case 'plan_6m':
      return `6-Month Pass (${priceShort('plan_6m')})`;
    case 'plan_1y':
      return `Annual Pass (${priceShort('plan_1y')})`;
    case 'trial_1d':
      return '1-Day Free Trial';
    case 'password_reset':
      return `Password Reset Add-On (${PASSWORD_RESET_PRICE})`;
    default:
      return 'No Active Plan';
  }
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
