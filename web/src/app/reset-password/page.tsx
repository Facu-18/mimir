import type { Metadata } from 'next';
import { ResetPasswordScreen } from '@/features/auth/ResetPasswordScreen';

export const metadata: Metadata = { title: 'Set a new password · Mimir' };

/** Outside the `(app)` group: the link in the reset email lands here signed out. */
export default function ResetPasswordPage() {
  return <ResetPasswordScreen />;
}
