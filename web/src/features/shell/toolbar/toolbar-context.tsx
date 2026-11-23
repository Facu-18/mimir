'use client';

import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import type { IconName } from '@/shared/ui/icon/icons';

export interface ToolbarAction {
  label: string;
  icon?: IconName;
  onClick: () => void;
  disabled?: boolean;
}

export interface ToolbarConfig {
  title: string;
  subtitle?: string;
  /** The dark primary Button on the right (`13:269`). */
  primaryAction?: ToolbarAction;
  /**
   * The toolbar's middle. `views` (default) is the Note / Board / List switch; a node replaces
   * it (for example the Projects Gallery / List switch); `null` leaves it empty.
   */
  center?: 'views' | ReactNode;
  /** A control right after the title, such as the project selector of Board and Tasks. */
  accessory?: ReactNode;
}

export const DEFAULT_TOOLBAR: ToolbarConfig = { title: 'Mimir' };

type SetToolbar = (config: ToolbarConfig | null) => void;

// Two contexts: pages only read the stable setter, so they never re-render when the toolbar does.
const ConfigContext = createContext<ToolbarConfig | null>(null);
const SetterContext = createContext<SetToolbar | null>(null);

export function ToolbarProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ToolbarConfig | null>(null);
  return (
    <SetterContext.Provider value={setConfig}>
      <ConfigContext.Provider value={config ?? DEFAULT_TOOLBAR}>{children}</ConfigContext.Provider>
    </SetterContext.Provider>
  );
}

/** What the toolbar renders now. */
export function useToolbarConfig(): ToolbarConfig {
  const config = useContext(ConfigContext);
  if (!config) throw new Error('useToolbarConfig must be used inside <ToolbarProvider>');
  return config;
}

/**
 * Lets a page fill the unified toolbar while it is mounted. The action's `onClick` may change
 * on every render; the toolbar always calls the latest one.
 */
export function usePageToolbar(config: ToolbarConfig): void {
  const setConfig = useContext(SetterContext);
  if (!setConfig) throw new Error('usePageToolbar must be used inside <ToolbarProvider>');

  const onClickRef = useRef(config.primaryAction?.onClick);
  useEffect(() => {
    onClickRef.current = config.primaryAction?.onClick;
  });

  const { title, subtitle, primaryAction, center, accessory } = config;
  const actionLabel = primaryAction?.label;
  const actionIcon = primaryAction?.icon;
  const actionDisabled = primaryAction?.disabled;

  useEffect(() => {
    const next: ToolbarConfig = { title, center };
    if (subtitle !== undefined) next.subtitle = subtitle;
    if (accessory !== undefined) next.accessory = accessory;
    if (actionLabel !== undefined) {
      next.primaryAction = {
        label: actionLabel,
        onClick: () => onClickRef.current?.(),
        ...(actionIcon !== undefined && { icon: actionIcon }),
        ...(actionDisabled !== undefined && { disabled: actionDisabled }),
      };
    }
    setConfig(next);
  }, [setConfig, title, subtitle, center, accessory, actionLabel, actionIcon, actionDisabled]);

  useEffect(() => () => setConfig(null), [setConfig]);
}
