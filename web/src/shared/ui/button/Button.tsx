'use client';

import { type HTMLMotionProps, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { pressable } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import styles from './Button.module.css';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  /** Figma Button `11:28` variants. */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** `compact` is the 30px instance used in the 52px toolbar (5px vertical padding). */
  size?: 'regular' | 'compact';
  icon?: ReactNode;
  children: ReactNode;
}

export function Button({ variant = 'primary', size = 'regular', icon, children, className, type = 'button', ...rest }: ButtonProps) {
  return (
    <motion.button
      type={type}
      className={cx(styles.button, styles[variant], styles[size], 'text-body-strong', className)}
      {...pressable}
      {...rest}
    >
      {icon}
      <span>{children}</span>
    </motion.button>
  );
}
