# PulsePass Storefront

Standalone customer-facing subscription storefront built with React, Vite, TypeScript, Supabase (Postgres, Auth, Edge Functions), and Stripe Checkout, ready for static hosting on GitHub Pages.

## Features

- **Subscription & Trial Checkout**
  - `$30 / month` auto-renewing plan
  - `$75 / 3 months` auto-renewing plan (Save $15)
- `$150 / 6 months` auto-renewing plan (Save $30)
  - `$300 / year` auto-renewing plan (Save $60)
  - `1-Day Free Trial` (card required on file; auto-converts to `$30/mo` unless canceled within 24 hours)
- **Customer Accounts & Referral Tracking**
  - Signup captures desired `service_username` and optional `referral_code` (locked to the account even on trial signup; no discount for the referred friend).
  - First verified real paid checkout credits the referrer with 1 free month (`$30.00` Stripe Customer Balance Transaction), increments `free_months_earned`, updates `referral_ledger`, and queues an `extend_month` fulfillment job.
- **Double-Verified Stripe Webhooks**
  - Verifies Stripe webhook signatures, then performs a 2nd-step live `stripe.checkout.sessions.retrieve` check (`payment_status`, exact amount, and idempotency) before enqueuing `fulfillment_jobs`.
- **Returning Customer Portal**
  - Active plan & renewal status, personal referral code/share link + earned free months counter, live order tracker, and embedded Support Chat with `$5` Password Reset checkout trigger.

## Local Development

```bash
npm install
cp .env.example .env
npm run dev
```

## Database & Edge Function Setup

1. Apply `supabase/migrations/001_initial_schema.sql` to your Supabase project.
2. Set Edge Function secrets:
   ```bash
   supabase secrets set \
     STRIPE_SECRET_KEY=your-stripe-secret-key \
     STRIPE_WEBHOOK_SECRET=your-stripe-webhook-signing-secret \
     APP_BASE_URL=https://your-org.github.io/your-repo \
     ALLOWED_ORIGINS=https://your-org.github.io
   ```
3. Deploy Edge Functions:
   ```bash
   supabase functions deploy create-checkout-session
   supabase functions deploy stripe-webhook --no-verify-jwt
   supabase functions deploy support-chat
   ```
4. Configure a Stripe Webhook pointing to `https://<project-ref>.supabase.co/functions/v1/stripe-webhook` for events:
   - `checkout.session.completed`
   - `invoice.paid`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
