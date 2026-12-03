export function getCorsHeaders(req: Request): Record<string, string> {
  const requestOrigin = req.headers.get('origin') ?? '';
  const rawAllowed = (Deno.env.get('PULSEPASS_ALLOWED_ORIGINS') ?? Deno.env.get('PULSEPASS_APP_BASE_URL') ?? Deno.env.get('ALLOWED_ORIGINS') ?? Deno.env.get('APP_BASE_URL')) ?? '*';
  const allowedList = rawAllowed
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  let allowOrigin = '*';
  if (!allowedList.includes('*')) {
    const normalizedReq = requestOrigin.replace(/\/+$/, '');
    allowOrigin = allowedList.includes(normalizedReq)
      ? requestOrigin
      : (allowedList[0] ?? '*');
  } else if (requestOrigin) {
    allowOrigin = requestOrigin;
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  req?: Request,
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(req ? getCorsHeaders(req) : {}),
  };
  return new Response(JSON.stringify(body), { status, headers });
}
