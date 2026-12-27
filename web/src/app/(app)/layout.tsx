import type { ReactNode } from 'react';
import { AppShell } from '@/features/shell/AppShell';

/** Routes that live inside the main window: sidebar, unified toolbar, and page content. */
export default function MainWindowLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
