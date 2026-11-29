import type { OrderType, PlanDefinition } from '../types/database';

export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'plan_1m',
    name: 'Monthly Access',
    tagline: 'Flexible month-to-month access with instant provisioning.',
    priceDisplay: '$30',
    cadence: '/ month',
    features: [
      'Instant account activation after payment verification',
      'Dedicated service username provisioning',
      'Auto-renews monthly — cancel anytime',
      'Full portal & live order status tracking',
    ],
    ctaLabel: 'Start Monthly ($30)',
  },
  {
    id: 'plan_3m',
    name: 'Quarterly Pass',
    tagline: 'Our most popular tier for uninterrupted 90-day coverage.',
    priceDisplay: '$80',
    cadence: '/ 3 months',
    savingsBadge: 'Save $10',
    badge: 'Most Popular',
    highlight: true,
    features: [
      'Everything in Monthly Access',
      '$26.67 effective monthly rate ($10 saved)',
      'Auto-renews every 3 months',
      'Priority provisioning & portal support',
    ],
    ctaLabel: 'Choose 3-Month ($80)',
  },
  {
    id: 'plan_1y',
    name: 'Annual Pass',
    tagline: 'Lock in a full year of continuous access at the lowest rate.',
    priceDisplay: '$300',
    cadence: '/ year',
    savingsBadge: 'Save $60',
    badge: 'Best Value',
    features: [
      'Everything in Quarterly Pass',
      '$25.00 effective monthly rate ($60 saved)',
      'Auto-renews annually — stackable with referral credits',
      'Zero monthly renewal interruptions',
    ],
    ctaLabel: 'Go Annual ($300)',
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
    'Auto-converts to $30/month if not canceled within 24 hours',
  ],
  ctaLabel: 'Start 1-Day Trial ($0)',
};

export function getPlanDisplayName(orderType: OrderType | string | null): string {
  switch (orderType) {
    case 'plan_1m':
      return 'Monthly Access ($30/mo)';
    case 'plan_3m':
      return 'Quarterly Pass ($80/3mo)';
    case 'plan_1y':
      return 'Annual Pass ($300/yr)';
    case 'trial_1d':
      return '1-Day Free Trial';
    case 'password_reset':
      return 'Password Reset Add-On ($5)';
    default:
      return 'No Active Plan';
  }
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
