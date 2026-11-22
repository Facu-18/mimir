import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppProviders } from '@/features/shell/AppProviders';
import { AppShell } from '@/features/shell/AppShell';
import '@/styles/tokens.css';
import '@/styles/typography.css';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Mimir',
  description: 'Free-form notes that turn into tasks.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProviders>
          <AppShell>{children}</AppShell>
        </AppProviders>
      </body>
    </html>
  );
}
