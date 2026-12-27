'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { pageEnter, useSpring } from '@/lib/motion';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './AppShell.module.css';
import { projectIdFromPath, viewHref } from './navigation';
import { resolveShortcut } from './shortcuts';
import { ShortcutsDialog } from './ShortcutsDialog';
import { Sidebar } from './sidebar/Sidebar';
import { Toolbar } from './toolbar/Toolbar';
import { ToolbarProvider, useToolbarConfig } from './toolbar/toolbar-context';
import { ViewSwitchNav } from './toolbar/ViewSwitchNav';
import { useShellData } from './use-shell-data';

/**
 * The sidebar panels (`--sidebar-width`) plus the `--panel-gap` after them, from tokens.css;
 * motion animates numbers, not CSS variables. Collapsing to 0 also removes the gap.
 */
const SIDEBAR_WIDTH = 256 + 8;

/**
 * The app frame, filling the browser: separate rounded panels on the app background, Spotify-style:
 * the sidebar panels, then one content panel holding the toolbar and the page.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToolbarProvider>
      <ShellLayout>{children}</ShellLayout>
    </ToolbarProvider>
  );
}

function ShellLayout({ children }: { children: ReactNode }) {
  const data = useShellData();
  const toolbar = useToolbarConfig();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const panelSpring = useSpring('gentle');
  const toggleSidebar = () => setSidebarOpen((open) => !open);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);
  const router = useRouter();
  const { pathname, currentProjectId } = data;

  // Global shortcuts. Bubble phase on window, so anything that handles the key first
  // (and marks it with preventDefault) wins over the shell.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolveShortcut(event);
      if (!action) return;
      event.preventDefault();
      if (action.type === 'toggleSidebar') setSidebarOpen((open) => !open);
      else if (action.type === 'showShortcuts') setShortcutsOpen(true);
      else {
        // Same scope as the view switch: the note follows the current project, the others the URL.
        const projectId = action.view === 'note' ? currentProjectId : projectIdFromPath(pathname);
        const href = viewHref(action.view, projectId);
        if (href && href !== pathname) router.push(href);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [router, pathname, currentProjectId]);

  return (
    <div className={styles.window}>
      <motion.div
        className={styles.sidebarSlot}
        initial={false}
        animate={{ width: sidebarOpen ? SIDEBAR_WIDTH : 0 }}
        transition={panelSpring}
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
      >
        <Sidebar
          pathname={data.pathname}
          counts={{ projects: data.projectsCount, tasks: data.openTasksCount }}
          favorites={data.favorites}
          projects={data.activeProjects}
          activeProjectId={data.routeProjectId}
          currentProjectId={data.currentProjectId}
          onToggleSidebar={toggleSidebar}
        />
      </motion.div>

      <main className={styles.main}>
        <Toolbar
          config={toolbar}
          viewSwitch={<ViewSwitchNav projectId={data.currentProjectId} />}
          leading={
            sidebarOpen ? undefined : (
              <button type="button" aria-label="Show sidebar" title="Show sidebar" className={styles.showSidebar} onClick={toggleSidebar}>
                <Icon name="sidebar" />
              </button>
            )
          }
        />
        <motion.div key={data.pathname} className={styles.content} {...pageEnter}>
          {children}
        </motion.div>
      </main>
      {shortcutsOpen && <ShortcutsDialog onClose={closeShortcuts} />}
    </div>
  );
}
