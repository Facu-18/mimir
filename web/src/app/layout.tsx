import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppProviders } from '@/features/shell/AppProviders';
import { THEME_BOOT_SCRIPT } from '@/lib/theme';
import '@/styles/tokens.css';
import '@/styles/typography.css';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Mimir',
  description: 'Free-form notes that turn into tasks.',
};

/** Every route renders inside the `(app)` group, whose layout fills the browser with `AppShell`. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The boot script sets data-theme before hydration, so React must not warn about it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
