import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient, getAuthenticatedUser } from '../_shared/supabase.ts';
import { getStripeClient } from '../_shared/stripe.ts';
import { isValidOrderType } from '../_shared/plans.ts';
import { createStripeCheckoutForUser, type ProfileRow } from '../_shared/checkout.ts';

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, req);
  }

  try {
    const admin = getAdminClient();
    const user = await getAuthenticatedUser(req, admin);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized' }, 401, req);
    }

    const body = await req.json().catch(() => null);
    if (!body || !isValidOrderType(body.order_type)) {
      return jsonResponse({ error: 'Invalid or missing order_type' }, 400, req);
    }

    const { data: profile, error: profileErr } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single<ProfileRow>();

    if (profileErr || !profile) {
      return jsonResponse({ error: 'Customer profile not found' }, 404, req);
    }

    const stripe = getStripeClient();
    const result = await createStripeCheckoutForUser({
      admin,
      stripe,
      profile,
      orderType: body.order_type,
      referralCode: typeof body.referral_code === 'string' ? body.referral_code : null,
      successUrl: typeof body.success_url === 'string' ? body.success_url : null,
      cancelUrl: typeof body.cancel_url === 'string' ? body.cancel_url : null,
    });

    return jsonResponse(result, 200, req);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Checkout creation failed';
    if (message === 'TRIAL_ALREADY_USED') {
      return jsonResponse(
        { error: 'The 1-Day Free Trial is limited to one per account. Please choose a subscription plan.' },
        409,
        req,
      );
    }
    return jsonResponse({ error: message }, 500, req);
  }
});
