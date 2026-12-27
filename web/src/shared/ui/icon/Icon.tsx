import type { CSSProperties } from 'react';
import { cx } from '@/shared/lib/cx';
import styles from './Icon.module.css';
import { type IconName, iconSize, icons } from './icons';

export interface IconProps {
  name: IconName;
  /**
   * `original` draws the Figma SVG with its own colors. `current` tints the same geometry with
   * the parent's `color` (a token), for icons whose color follows state, such as nav items.
   */
  tone?: 'original' | 'current';
  className?: string;
}

/** A Figma icon at its native size. Decorative: the control around it carries the label. */
export function Icon({ name, tone = 'original', className }: IconProps) {
  const { src } = icons[name];
  const { width, height } = iconSize(name);

  if (tone === 'original') {
    return <img src={src} width={width} height={height} alt="" aria-hidden className={cx(styles.icon, className)} />;
  }

  const style = { width, height, '--icon-src': `url(${src})` } as CSSProperties;
  return <span aria-hidden className={cx(styles.icon, styles.tinted, className)} style={style} />;
}
