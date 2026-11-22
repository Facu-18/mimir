'use client';

import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { pageEnter, useSpring } from '@/lib/motion';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './AppShell.module.css';
import { Sidebar } from './sidebar/Sidebar';
import { Toolbar } from './toolbar/Toolbar';
import { ToolbarProvider, useToolbarConfig } from './toolbar/toolbar-context';
import { ViewSwitchNav } from './toolbar/ViewSwitchNav';
import { useShellData } from './use-shell-data';

/** Matches `--sidebar-width` in tokens.css; motion animates numbers, not CSS variables. */
const SIDEBAR_WIDTH = 256;

/** The macOS window on the desktop wallpaper: glass sidebar, unified toolbar, page content. */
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

  return (
    <div className={styles.desktop}>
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
            activeProjectId={data.routeProjectId}
            onToggleSidebar={toggleSidebar}
          />
        </motion.div>

        <main className={styles.main}>
          <Toolbar
            config={toolbar}
            viewSwitch={<ViewSwitchNav projectId={data.currentProjectId} />}
            leading={
              sidebarOpen ? undefined : (
                <>
                  <Icon name="trafficLights" />
                  <button type="button" aria-label="Show sidebar" title="Show sidebar" className={styles.showSidebar} onClick={toggleSidebar}>
                    <Icon name="sidebar" />
                  </button>
                </>
              )
            }
          />
          <motion.div key={data.pathname} className={styles.content} {...pageEnter}>
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
