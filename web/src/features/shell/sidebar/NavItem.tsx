'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { pressable, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import styles from './Sidebar.module.css';

const MotionLink = motion.create(Link);

export interface SidebarLinkProps {
  href: string;
  label: string;
  active: boolean;
  /** Shared-layout id of the selection highlight; items of one group slide it between them. */
  selectionId: string;
  leading: ReactNode;
  trailing?: ReactNode;
  /** `nav` rows are 36px tall (NavItem `11:12`); `project` rows are 44px library rows with a cover and a strong name. */
  kind: 'nav' | 'project';
  className?: string | undefined;
}

/** One sidebar row. The active row carries the sliding `bg/sunken` highlight. */
export function SidebarLink({ href, label, active, selectionId, leading, trailing, kind, className }: SidebarLinkProps) {
  const spring = useSpring('snappy');
  return (
    <MotionLink
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cx(styles.item, kind === 'nav' ? styles.navItem : styles.projectItem, active && styles.active, className)}
      {...pressable}
    >
      {active && <motion.span layoutId={selectionId} className={styles.selection} transition={spring} />}
      <span className={styles.itemLeading}>{leading}</span>
      <span className={cx(styles.itemLabel, active || kind === 'project' ? 'text-body-strong' : 'text-body')}>{label}</span>
      {trailing}
    </MotionLink>
  );
}

export interface NavItemProps {
  href: string;
  label: string;
  active: boolean;
  icon: ReactNode;
  count?: number | undefined;
  className?: string | undefined;
}

/** Figma NavItem `11:12`: icon, label, and an optional count. */
export function NavItem({ href, label, active, icon, count, className }: NavItemProps) {
  return (
    <SidebarLink
      kind="nav"
      href={href}
      label={label}
      active={active}
      selectionId="sidebar-nav-selection"
      className={className}
      leading={icon}
      trailing={count !== undefined && <span className={cx('text-caption', styles.count)}>{count}</span>}
    />
  );
}
