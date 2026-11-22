'use client';

import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import { MimirAiPane } from './MimirAiPane';
import styles from './SettingsWindow.module.css';
import { useSettings } from './use-settings';

export type SettingsTabId = 'general' | 'mimir-ai' | 'notifications' | 'account';

interface TabEntry {
  id: SettingsTabId;
  label: string;
  icon: IconName;
}

/** The preference-pane tab bar (`Tabs` `61:1299`), in Figma order. */
export const settingsTabs: readonly TabEntry[] = [
  { id: 'general', label: 'General', icon: 'settings23' },
  { id: 'mimir-ai', label: 'Mimir AI', icon: 'logoMark24' },
  { id: 'notifications', label: 'Notifications', icon: 'bell23' },
  { id: 'account', label: 'Account', icon: 'user23' },
];

const placeholderCopy: Record<Exclude<SettingsTabId, 'mimir-ai'>, string> = {
  general: 'General preferences are not available yet.',
  notifications: 'Notification preferences are not available yet.',
  account: 'Account settings arrive once Mimir has sign-in.',
};

/** Tracks an element's height, so the window can spring to the height of the next pane. */
function useMeasuredHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | 'auto'>('auto');
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setHeight(entry.contentRect.height);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, height };
}

/**
 * The macOS Settings window (screen 06 `61:1292`): the title follows the selected tab, the
 * selection background slides between tabs, and panes crossfade while the window springs to
 * the new height.
 */
export function SettingsWindow({
  initialTab = 'mimir-ai',
  onClose,
}: {
  initialTab?: SettingsTabId;
  /** Called by the red close light; without it the lights stay decorative. */
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const { settings, update } = useSettings();
  const snappy = useSpring('snappy');
  const gentle = useSpring('gentle');
  const { ref: paneRef, height } = useMeasuredHeight<HTMLDivElement>();
  const current = settingsTabs.find((entry) => entry.id === tab) ?? settingsTabs[1];
  const tabRefs = useRef(new Map<SettingsTabId, HTMLButtonElement>());

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = settingsTabs[(index + step + settingsTabs.length) % settingsTabs.length];
    if (!next) return;
    setTab(next.id);
    tabRefs.current.get(next.id)?.focus();
  };

  return (
    <section className={styles.window} aria-labelledby="settings-window-title">
      <header className={styles.titlebar}>
        <div className={styles.trafficLights}>
          <Icon name="trafficLights" />
          {onClose && (
            <button type="button" aria-label="Close Settings" title="Close" className={styles.closeLight} onClick={onClose} />
          )}
        </div>
        <h2 id="settings-window-title" className="text-body-strong">
          {current?.label}
        </h2>
        <LayoutGroup id="settings-tabs">
          <div role="tablist" aria-label="Settings" className={styles.tabs}>
            {settingsTabs.map((entry, index) => {
              const selected = entry.id === tab;
              return (
                <button
                  key={entry.id}
                  ref={(element) => {
                    if (element) tabRefs.current.set(entry.id, element);
                    else tabRefs.current.delete(entry.id);
                  }}
                  type="button"
                  role="tab"
                  id={`settings-tab-${entry.id}`}
                  aria-selected={selected}
                  aria-controls="settings-pane"
                  tabIndex={selected ? 0 : -1}
                  className={cx('text-caption', styles.tab, selected && styles.tabSelected)}
                  onClick={() => setTab(entry.id)}
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                >
                  {selected && <motion.span layoutId="settings-tab-background" className={styles.tabBackground} transition={snappy} />}
                  <Icon name={entry.icon} className={styles.tabIcon} />
                  <span className={styles.tabLabel}>{entry.label}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </header>

      <motion.div className={styles.paneViewport} initial={false} animate={{ height }} transition={gentle}>
        <div ref={paneRef} className={styles.paneMeasure}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={tab}
              id="settings-pane"
              role="tabpanel"
              aria-labelledby={`settings-tab-${tab}`}
              className={styles.pane}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ ...gentle, opacity: { duration: 0.18 } }}
            >
              {tab === 'mimir-ai' ? (
                <MimirAiPane settings={settings} onChange={update} />
              ) : (
                <p className={`text-body ${styles.placeholder}`}>{placeholderCopy[tab]}</p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </section>
  );
}
