import Stripe from 'npm:stripe@17';

export const stripeCryptoProvider = Stripe.createSubtleCryptoProvider();

export function getStripeClient(): Stripe {
  const secretKey = Deno.env.get('PULSEPASS_STRIPE_SECRET_KEY') ?? Deno.env.get('STRIPE_SECRET_KEY');
  if (!secretKey) {
    throw new Error('Missing PULSEPASS_STRIPE_SECRET_KEY');
  }

  return new Stripe(secretKey, {
    apiVersion: '2025-02-24.acacia',
    httpClient: Stripe.createFetchHttpClient(),
  });
}