import type { Metadata } from 'next';
import { SignupScreen } from '@/features/auth/SignupScreen';

export const metadata: Metadata = { title: 'Create account · Mimir' };

/** Outside the `(app)` group like /login: no sidebar or toolbar, just the sign-up card. */
export default function SignupPage() {
  return <SignupScreen />;
}
