'use client';

import { type HTMLMotionProps, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { pressable } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import styles from './Button.module.css';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  /** Figma Button `11:28` variants. */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** `compact` is the 30px instance; `large` is the v3 44px pill of the top bar (`92:1492`). */
  size?: 'regular' | 'compact' | 'large';
  icon?: ReactNode;
  children: ReactNode;
}

export function Button({ variant = 'primary', size = 'regular', icon, children, className, type = 'button', ...rest }: ButtonProps) {
  return (
    <motion.button
      type={type}
      className={cx(styles.button, styles[variant], styles[size], size !== 'large' && 'text-body-strong', className)}
      {...pressable}
      {...rest}
    >
      {icon}
      <span>{children}</span>
    </motion.button>
  );
}
