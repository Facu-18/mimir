import type { Metadata } from 'next';
import { ForgotPasswordScreen } from '@/features/auth/ForgotPasswordScreen';

export const metadata: Metadata = { title: 'Forgot password · Mimir' };

/** Outside the `(app)` group like /login: a signed-out user asks for a reset link here. */
export default function ForgotPasswordPage() {
  return <ForgotPasswordScreen />;
}
