import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppProviders } from '@/features/shell/AppProviders';
import { Desktop } from '@/features/shell/Desktop';
import '@/styles/tokens.css';
import '@/styles/typography.css';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Mimir',
  description: 'Free-form notes that turn into tasks.',
};

/**
 * Every route sits on the desktop wallpaper. `(app)` routes render inside the main window
 * (`AppShell`); `(desktop)` routes, such as Settings, float their own window on the bare desktop.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppProviders>
          <Desktop>{children}</Desktop>
        </AppProviders>
      </body>
    </html>
  );
}
