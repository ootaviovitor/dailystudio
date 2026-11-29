import { createAuthClient } from '@neon/auth';
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters';

const client = createAuthClient(new URL('/api/auth', window.location.origin).href, {
  adapter: BetterAuthReactAdapter({
    sessionOptions: { refetchInterval: 60 },
    fetchOptions: {
      onRequest(request) {
        if (new URL(request.url).pathname.endsWith('/get-session')) {
          // Bypass the SDK's in-memory copy so revalidation catches session revocation.
          request.headers.set('X-Force-Fetch', 'true');
        }
      },
    },
  }),
});

type OtpResult = Promise<{ error: { code?: string; status?: number } | null }>;

// The React adapter includes Email OTP at runtime, but 0.8.2's inferred client type omits it.
export const authClient = client as typeof client & {
  emailOtp: {
    sendVerificationOtp(data: { email: string; type: 'email-verification' }): OtpResult;
    verifyEmail(data: { email: string; otp: string }): OtpResult;
    requestPasswordReset(data: { email: string }): OtpResult;
    resetPassword(data: { email: string; otp: string; password: string }): OtpResult;
  };
};
