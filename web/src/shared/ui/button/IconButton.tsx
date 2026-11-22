'use client';

import { type HTMLMotionProps, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { pressable } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import styles from './IconButton.module.css';

export interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children' | 'aria-label'> {
  /** Required: the button shows only an icon. */
  label: string;
  icon: ReactNode;
}

/** Figma IconButton `11:29`: a 32px square with a 20px icon. */
export function IconButton({ label, icon, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <motion.button type={type} aria-label={label} title={label} className={cx(styles.iconButton, className)} {...pressable} {...rest}>
      {icon}
    </motion.button>
  );
}
