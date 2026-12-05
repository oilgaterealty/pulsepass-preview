// Price helpers built on pricing.json (the single source of truth).
// Shared by the Supabase functions (Deno) and the storefront (Vite).
import pricing from './pricing.json' with { type: 'json' };

export type PricedOrderType = 'plan_1m' | 'plan_3m' | 'plan_6m' | 'plan_1y' | 'trial_1d' | 'password_reset';
export type PaidPlan = 'plan_1m' | 'plan_3m' | 'plan_6m' | 'plan_1y';

interface PriceEntry {
  cents: number;
  months?: number;
}

export const PRICING = pricing as unknown as {
  currency: string;
  referralCreditCents: number;
  trialConvertsTo: PaidPlan;
  plans: Record<PricedOrderType, PriceEntry>;
};

export const PAID_PLANS: readonly PaidPlan[] = ['plan_1m', 'plan_3m', 'plan_6m', 'plan_1y'];

export function priceCents(t: PricedOrderType): number {
  return PRICING.plans[t].cents;
}

export function planMonths(t: PricedOrderType): number {
  return PRICING.plans[t].months ?? 0;
}

export const MONTHLY_CENTS = priceCents('plan_1m');

/** "$75" for whole dollars, "$12.50" otherwise. */
export function dollars(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** How much a multi-month plan saves versus paying monthly. */
export function savingsCents(t: PaidPlan): number {
  const m = planMonths(t);
  return m > 1 ? MONTHLY_CENTS * m - priceCents(t) : 0;
}

export function effectiveMonthly(t: PaidPlan): string {
  return `$${(priceCents(t) / planMonths(t) / 100).toFixed(2)}`;
}

/** "$75/3mo", "$30/mo", "$300/yr". */
export function priceShort(t: PaidPlan): string {
  const m = planMonths(t);
  const unit = m === 12 ? 'yr' : m === 1 ? 'mo' : `${m}mo`;
  return `${dollars(priceCents(t))}/${unit}`;
}

export function stripeRecurring(t: PaidPlan): { interval: 'month' | 'year'; intervalCount: number } {
  const m = planMonths(t);
  return m === 12 ? { interval: 'year', intervalCount: 1 } : { interval: 'month', intervalCount: m };
}

/** "$30/mo, $75/3mo, $150/6mo, $300/yr" */
export function paidPlanList(): string {
  return PAID_PLANS.map(priceShort).join(', ');
}
