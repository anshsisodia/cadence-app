import { env } from '../config/env.js';
import { AppError, IntegrationNotConfiguredError } from '../lib/errors.js';

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
  if (!env.GOOGLE_CLIENT_ID.trim()) {
    throw new IntegrationNotConfiguredError(
      'Google Sign-In',
      'GOOGLE_CLIENT_ID',
      'Google OAuth is not configured on this server. Set GOOGLE_CLIENT_ID in apps/api/.env (and VITE_GOOGLE_CLIENT_ID in apps/web/.env) to enable Google Sign-In.',
    );
  }

  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  if (!res.ok) {
    throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid or expired Google sign-in token.');
  }

  const data = (await res.json()) as {
    sub?: string;
    aud?: string;
    email?: string;
    email_verified?: string;
    name?: string;
    picture?: string;
  };

  if (data.aud !== env.GOOGLE_CLIENT_ID) {
    throw new AppError(401, 'GOOGLE_AUD_MISMATCH', 'Google token audience does not match this application.');
  }
  if (!data.sub || !data.email || data.email_verified !== 'true') {
    throw new AppError(401, 'GOOGLE_EMAIL_UNVERIFIED', 'A verified Google email address is required.');
  }

  return {
    sub: data.sub,
    email: data.email.toLowerCase(),
    name: data.name?.trim() || data.email.split('@')[0],
    picture: data.picture,
  };
}
