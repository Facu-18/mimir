'use client';

import { LayoutGroup, motion } from 'motion/react';
import { useId } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
import styles from './ViewSwitch.module.css';

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  icon: IconName;
  disabled?: boolean;
}

export interface ViewSwitchProps<T extends string> {
  label: string;
  options: readonly SegmentOption<T>[];
  /** The selected option; none is selected when the current route is not one of them. */
  value: T | undefined;
  onChange: (value: T) => void;
}

/** The view switch (`13:241`) as pill chips; the inverse selection fill slides between options. */
export function ViewSwitch<T extends string>({ label, options, value, onChange }: ViewSwitchProps<T>) {
  const groupId = useId();
  const spring = useSpring('snappy');

  return (
    <LayoutGroup id={groupId}>
      <div role="radiogroup" aria-label={label} className={styles.switch}>
        {options.map((option) => {
          const selected = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              className={cx(styles.segment, selected && styles.selected)}
              onClick={() => {
                if (!selected) onChange(option.id);
              }}
            >
              {selected && <motion.span layoutId="view-switch-pill" className={styles.pill} transition={spring} />}
              <span className={styles.content}>
                <Icon name={option.icon} tone="current" />
                <span className={selected ? 'text-body-strong' : 'text-body'}>{option.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
