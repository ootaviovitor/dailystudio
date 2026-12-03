import { handleNeonAuthRequest } from '../neon-auth.ts';

const headers = { 'Cache-Control': 'no-store' };

export type EditorAuth = { userId: string };

export async function authenticateEditor(
  request: Request,
  env = process.env,
  verifySession: typeof handleNeonAuthRequest = handleNeonAuthRequest,
): Promise<EditorAuth | Response> {
  const origin = new URL(request.url).origin;
  const cookie = request.headers.get('Cookie');
  const expectedAccount = request.headers.get('X-Editor-Account');
  if (!cookie || !expectedAccount) {
    return Response.json({ code: 'UNAUTHORIZED' }, { status: 401, headers });
  }

  try {
    const response = await verifySession(new Request(new URL('/api/auth/get-session', origin), {
      headers: { Cookie: cookie, Origin: origin },
    }), env);
    if (!response.ok && response.status !== 401) {
      return Response.json({ code: 'AUTH_UNAVAILABLE' }, { status: 503, headers });
    }
    const session = response.ok ? await response.json() : null;
    if (!session?.session || session.user?.emailVerified !== true || session.user.id !== expectedAccount) {
      return Response.json({ code: 'UNAUTHORIZED' }, { status: 401, headers });
    }
    return { userId: session.user.id };
  } catch {
    return Response.json({ code: 'AUTH_UNAVAILABLE' }, { status: 503, headers });
  }
}
