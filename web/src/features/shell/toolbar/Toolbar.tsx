'use client';

import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Button } from '@/shared/ui/button/Button';
import { Icon } from '@/shared/ui/icon/Icon';
import type { ToolbarConfig } from './toolbar-context';
import styles from './Toolbar.module.css';

export interface ToolbarProps {
  config: ToolbarConfig;
  /** Rendered when `config.center` asks for the view switch. */
  viewSwitch: ReactNode;
  /** Window controls shown in the toolbar while the sidebar is collapsed. */
  leading?: ReactNode;
}

/**
 * The v3 top bar (`92:1466`–`92:1492`): the page title, the center slot (view switch), and the
 * primary pill button. Three columns with equal sides keep the center switch centered whatever
 * the title length. A page with a subtitle and no accessory shows it under a smaller title, like
 * the note's top bar (`91:1540`); with an accessory, both move to the row under the bar (`ToolbarSubbar`).
 */
export function Toolbar({ config, viewSwitch, leading }: ToolbarProps) {
  const spring = useSpring('gentle');
  const center = config.center === undefined || config.center === 'views' ? viewSwitch : config.center;
  const action = config.primaryAction;
  const inlineSubtitle = config.accessory ? undefined : config.subtitle;

  return (
    <header className={styles.toolbar}>
      <div className={styles.start} data-toolbar-column="start">
        <AnimatePresence initial={false}>
          {leading && (
            <motion.div
              key="leading"
              className={styles.leading}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={spring}
            >
              {leading}
            </motion.div>
          )}
        </AnimatePresence>

        <div className={styles.title}>
          <h1 className={inlineSubtitle ? styles.compactTitle : styles.pageTitle}>{config.title}</h1>
          {inlineSubtitle && <p className={styles.subtitle}>{inlineSubtitle}</p>}
        </div>
      </div>

      <div className={styles.center} data-toolbar-column="center">
        {center}
      </div>

      <div className={styles.actions} data-toolbar-column="end">
        {action && (
          <Button
            variant="primary"
            size="large"
            icon={action.icon ? <Icon name={action.icon} tone="current" /> : undefined}
            onClick={action.onClick}
            disabled={action.disabled}
          >
            {action.label}
          </Button>
        )}
      </div>
    </header>
  );
}

/** The row under the top bar (`92:1497`): the page's accessory (the project scope chip) and its subtitle. */
export function ToolbarSubbar({ config }: { config: ToolbarConfig }) {
  if (!config.accessory) return null;
  return (
    <div className={styles.subbar}>
      {config.accessory}
      {config.subtitle && <p className={cx(styles.subtitle, styles.subbarText)}>{config.subtitle}</p>}
    </div>
  );
}
