// Fails the storefront build if pricing.json is malformed.
import fs from 'node:fs';
const p = JSON.parse(fs.readFileSync(new URL('../supabase/functions/_shared/pricing.json', import.meta.url), 'utf8'));
const errs = [];
for (const k of ['plan_1m', 'plan_3m', 'plan_6m', 'plan_1y', 'trial_1d', 'password_reset']) {
  const e = p.plans?.[k];
  if (!e || !Number.isInteger(e.cents) || e.cents < 0) errs.push(`${k}: cents must be a whole number >= 0`);
}
for (const k of ['plan_1m', 'plan_3m', 'plan_6m', 'plan_1y']) {
  const e = p.plans?.[k];
  if (!e || !(e.cents > 0) || ![1, 3, 6, 12].includes(e.months)) errs.push(`${k}: needs cents > 0 and months of 1, 3, 6 or 12`);
}
if (!Number.isInteger(p.referralCreditCents) || p.referralCreditCents < 0) errs.push('referralCreditCents must be a whole number >= 0');
if (!['plan_1m', 'plan_3m', 'plan_6m', 'plan_1y'].includes(p.trialConvertsTo)) errs.push('trialConvertsTo must be a paid plan');
if (errs.length) {
  console.error('PRICING CHECK FAILED:\n - ' + errs.join('\n - '));
  process.exit(1);
}
console.log('pricing.json OK: ' + Object.entries(p.plans).map(([k, v]) => `${k}=${v.cents}`).join(' '));
