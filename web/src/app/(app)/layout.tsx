import type { ReactNode } from 'react';
import { AuthGate } from '@/features/auth/AuthGate';
import { AppShell } from '@/features/shell/AppShell';

/**
 * Routes that live inside the main window: sidebar, unified toolbar, and page content. The gate
 * shows them only to a signed-in user, so a signed-out visit never flashes app content.
 */
export default function MainWindowLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <AppShell>{children}</AppShell>
    </AuthGate>
  );
}
