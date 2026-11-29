import assert from 'node:assert/strict';
import test from 'node:test';
import proxy from '../api/neon-auth.ts';
import { getAuthFailure } from '../src/auth/errors.ts';
import {
  canImportLegacyEditorData,
  claimLegacyEditorData,
  declineLegacyEditorData,
  getEditorStorageKeys,
  LEGACY_EDITOR_KEYS,
} from '../src/store/editorStorage.ts';

test('Neon SDK failures preserve the upstream verification code and status', () => {
  const error = Object.assign(new Error('Email not verified'), {
    code: 'email_not_confirmed',
    status: 422,
    error: { code: 'EMAIL_NOT_VERIFIED', status: 403 },
  });
  assert.deepEqual(getAuthFailure(error), { code: 'EMAIL_NOT_VERIFIED', status: 403 });
  assert.deepEqual(getAuthFailure({ code: 'INVALID_OTP', status: 400 }), { code: 'INVALID_OTP', status: 400 });
});

test('the proxy checks the origin and relays only supported endpoints', async (t) => {
  const originalBaseUrl = process.env.NEON_AUTH_BASE_URL;
  const originalSecret = process.env.NEON_AUTH_COOKIE_SECRET;
  t.after(() => {
    if (originalBaseUrl === undefined) delete process.env.NEON_AUTH_BASE_URL;
    else process.env.NEON_AUTH_BASE_URL = originalBaseUrl;
    if (originalSecret === undefined) delete process.env.NEON_AUTH_COOKIE_SECRET;
    else process.env.NEON_AUTH_COOKIE_SECRET = originalSecret;
  });
  process.env.NEON_AUTH_BASE_URL = 'https://neon.test/neondb/auth';
  process.env.NEON_AUTH_COOKIE_SECRET = 'local-test-signing-secret-at-least-32-characters';

  const upstream = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      assert.equal(new URL(url).pathname, '/neondb/auth/email-otp/request-password-reset');
      assert.deepEqual(JSON.parse(String(init.body)), { email: 'editor@example.test' });
      return Response.json({ success: true });
    }
    assert.equal(url, 'https://neon.test/neondb/auth/get-session?disableCookieCache=true');
    return Response.json(null, { headers: [
      ['Content-Encoding', 'gzip'],
      ['Set-Cookie', '__Secure-neon-auth.session_token=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=None'],
      ['Set-Cookie', '__Secure-neon-auth.test=1; Path=/; Secure; HttpOnly; SameSite=None'],
    ] });
  });

  const origin = 'https://editor.test';
  const recoveryPath = '/api/auth/email-otp/request-password-reset';
  assert.equal((await proxy.fetch(new Request(`${origin}/api/auth/admin/list-users`))).status, 404);
  assert.equal((await proxy.fetch(new Request(`${origin}${recoveryPath}`))).status, 405);
  assert.equal((await proxy.fetch(new Request(`${origin}${recoveryPath}`, {
    method: 'POST', headers: { Origin: 'https://other.test' },
  }))).status, 403);
  assert.equal(upstream.mock.callCount(), 0);

  const recovery = await proxy.fetch(new Request(`${origin}/api/neon-auth?authPath=email-otp%2Frequest-password-reset`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'editor@example.test' }),
  }));
  assert.equal(recovery.status, 200);

  const session = await proxy.fetch(new Request(`${origin}/api/auth/get-session`));
  assert.equal(session.status, 200);
  assert.equal(session.headers.get('Cache-Control'), 'no-store');
  assert.equal(session.headers.get('Content-Encoding'), null);
  assert.equal(await session.json(), null);
  const cookies = session.headers.getSetCookie();
  assert.ok(cookies.some((cookie) => cookie.startsWith('__Secure-neon-auth.session_token=') && /Max-Age=0/i.test(cookie)));
  assert.ok(cookies.some((cookie) => cookie.startsWith('__Secure-neon-auth.test=') && /HttpOnly/i.test(cookie)));
  assert.equal(upstream.mock.callCount(), 2);
});

test('legacy data can be claimed by only one account and never replaces saved data', async (t) => {
  const globals = {
    localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
  };
  t.after(() => {
    for (const [key, descriptor] of Object.entries(globals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  } });
  let lock = Promise.resolve();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: {
    request: (_key: string, action: () => boolean) => {
      const result = lock.then(action);
      lock = result.then(() => undefined);
      return result;
    },
  } } });

  const firstKeys = getEditorStorageKeys('account-a');
  const secondKeys = getEditorStorageKeys('account-b');
  assert.notEqual(firstKeys.document, secondKeys.document);
  storage.set(firstKeys.document, 'existing');
  storage.set(LEGACY_EDITOR_KEYS.document, 'legacy document');
  storage.set(LEGACY_EDITOR_KEYS.templates, 'legacy templates');
  storage.set(LEGACY_EDITOR_KEYS.favorites, 'legacy favorites');
  assert.equal(canImportLegacyEditorData('account-a'), true);
  declineLegacyEditorData('account-c');
  assert.equal(canImportLegacyEditorData('account-c'), false);

  assert.deepEqual(await Promise.all([
    claimLegacyEditorData('account-a'), claimLegacyEditorData('account-b'),
  ]), [true, false]);
  assert.deepEqual(getEditorStorageKeys('account-a'), { ...LEGACY_EDITOR_KEYS, document: firstKeys.document });
  assert.equal(storage.get(firstKeys.document), 'existing');
  assert.deepEqual(getEditorStorageKeys('account-b'), secondKeys);
  assert.equal(canImportLegacyEditorData('account-b'), false);
});
