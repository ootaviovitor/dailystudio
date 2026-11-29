import { handleAuthProxyRequest } from '@neon/auth/server';

const AUTH_PREFIX = '/api/auth/';
const endpoints: Readonly<Record<string, readonly string[]>> = {
  'get-session': ['GET', 'POST'],
  'sign-up/email': ['POST'],
  'sign-in/email': ['POST'],
  'sign-out': ['POST'],
  'email-otp/send-verification-otp': ['POST'],
  'email-otp/verify-email': ['POST'],
  'email-otp/request-password-reset': ['POST'],
  'email-otp/reset-password': ['POST'],
};

const noCache = { 'Cache-Control': 'no-store' };

export default {
  fetch(request: Request) {
    return handleNeonAuthRequest(request);
  },
};

export async function handleNeonAuthRequest(request: Request, env = process.env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.startsWith(AUTH_PREFIX)
    ? url.pathname.slice(AUTH_PREFIX.length)
    : url.searchParams.get('authPath') ?? '';

  if (!Object.hasOwn(endpoints, path)) {
    return Response.json({ code: 'NOT_FOUND' }, { status: 404, headers: noCache });
  }
  if (!endpoints[path].includes(request.method)) {
    return Response.json({ code: 'METHOD_NOT_ALLOWED' }, {
      status: 405,
      headers: { ...noCache, Allow: endpoints[path].join(', ') },
    });
  }
  if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) {
    return Response.json({ code: 'INVALID_ORIGIN' }, { status: 403, headers: noCache });
  }

  const baseUrl = env.NEON_AUTH_BASE_URL?.replace(/\/$/, '');
  const cookieSecret = env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl || !URL.canParse(baseUrl) || new URL(baseUrl).protocol !== 'https:'
    || !cookieSecret || cookieSecret.length < 32) {
    return Response.json({ code: 'AUTH_UNAVAILABLE' }, { status: 503, headers: noCache });
  }

  url.searchParams.delete('authPath');
  if (path === 'get-session') {
    // Always ask Neon so a cached cookie cannot restore a revoked session.
    url.searchParams.set('disableCookieCache', 'true');
  }

  const authRequest = new Request(url, request);
  const response = await handleAuthProxyRequest({ request: authRequest, path, baseUrl, cookieSecret });
  const headers = new Headers(response.headers);
  // Node fetch has already decoded the upstream body.
  headers.delete('Content-Encoding');
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, headers });
}
