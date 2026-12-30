import type { Metadata } from 'next';
import { VerifyEmailScreen } from '@/features/auth/VerifyEmailScreen';

export const metadata: Metadata = { title: 'Confirm your email · Mimir' };

/** Outside the `(app)` group: the link in the verification email lands here signed out. */
export default function VerifyEmailPage() {
  return <VerifyEmailScreen />;
}
