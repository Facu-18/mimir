import type { Metadata } from 'next';
import { LoginScreen } from '@/features/auth/LoginScreen';

export const metadata: Metadata = { title: 'Log in · Mimir' };

/** Outside the `(app)` group: no sidebar or toolbar, just the login card. */
export default function LoginPage() {
  return <LoginScreen />;
}
