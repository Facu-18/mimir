'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import type { IconName } from '@/shared/ui/icon/icons';
export interface Option<T> {
  value: T;
  label: string;
}
import styles from './PopupButton.module.css';

export interface PopupButtonProps<T extends string | number> {
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** The accessible name; the visible label lives in the row next to it. */
  label: string;
  /** Locked: shown with the native disabled look, not focusable, and never opens. */
  disabled?: boolean;
  /** The button edge the menu lines up with: `end` for a trailing control, `start` for a leading one. */
  align?: 'start' | 'end';
  /**
   * `popup`: the v3 value chip with a chevron after it (`92:2262`, `92:2264`). `chip`: the v3 filter chip
   * (`92:1497`) with a leading icon and no chevron, such as the project scope picker.
   */
  variant?: 'popup' | 'chip';
  /** The chip's leading icon. */
  icon?: IconName;
}

/**
 * The macOS popup button (`Popup` `61:1374`): shows the current choice and opens a menu that
 * scales and fades out of the button.
 */
export function PopupButton<T extends string | number>({
  value,
  options,
  onChange,
  label,
  disabled = false,
  align = 'end',
  variant = 'popup',
  icon,
}: PopupButtonProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const spring = useSpring('snappy');
  const current = options.find((option) => option.value === value) ?? options[0];

  // Close on a click outside, the way a native menu dismisses.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Focus the checked item when the menu opens, so arrow keys start from it.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const choose = (next: T) => {
    if (next !== value) onChange(next);
    close();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items[(index + step + items.length) % items.length]?.focus();
  };

  return (
    <div ref={rootRef} className={styles.root}>
      <button
        ref={buttonRef}
        type="button"
        className={cx(styles.button, variant === 'chip' && styles.chipButton)}
        aria-label={label}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((isOpen) => !isOpen)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className={styles.chip}>
          {icon && <Icon name={icon} tone="current" />}
          <span className={styles.value}>{current?.label}</span>
        </span>
        {variant === 'popup' && <Icon name="chevronDown18" tone="current" className={styles.chevron} />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            className={align === 'start' ? `${styles.menu} ${styles.menuStart}` : styles.menu}
            style={{ transformOrigin: align === 'start' ? 'top left' : 'top right' }}
            initial={{ opacity: 0, scale: 0.94, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -2, transition: { duration: 0.12 } }}
            transition={spring}
            onKeyDown={onMenuKeyDown}
          >
            {options.map((option) => {
              const checked = option.value === value;
              return (
                <button
                  key={String(option.value)}
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  tabIndex={-1}
                  className={styles.item}
                  onClick={() => choose(option.value)}
                >
                  <span className={styles.check} aria-hidden>
                    {checked ? '✓' : ''}
                  </span>
                  {option.label}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
