'use client';

import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useSpring } from '@/lib/motion';
import { Button } from '@/shared/ui/button/Button';
import { IconButton } from '@/shared/ui/button/IconButton';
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
 * The unified 52px toolbar (`13:234`): title and subtitle, the center slot, and actions. Three
 * columns with equal sides keep the center switch centered whatever the title length.
 */
export function Toolbar({ config, viewSwitch, leading }: ToolbarProps) {
  const spring = useSpring('gentle');
  const center = config.center === undefined || config.center === 'views' ? viewSwitch : config.center;
  const action = config.primaryAction;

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
          <h1 className="text-heading">{config.title}</h1>
          {config.subtitle && <p className={`text-caption ${styles.subtitle}`}>{config.subtitle}</p>}
        </div>
        {config.accessory && <div className={styles.accessory}>{config.accessory}</div>}
      </div>

      <div className={styles.center} data-toolbar-column="center">
        {center}
      </div>

      <div className={styles.actions} data-toolbar-column="end">
        {action && (
          <Button
            variant="primary"
            size="compact"
            icon={action.icon ? <Icon name={action.icon} /> : undefined}
            onClick={action.onClick}
            disabled={action.disabled}
          >
            {action.label}
          </Button>
        )}
        <IconButton label="More" icon={<Icon name="more20" />} />
      </div>
    </header>
  );
}
