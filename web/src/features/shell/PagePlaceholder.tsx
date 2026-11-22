'use client';

import type { ReactNode } from 'react';
import styles from './PagePlaceholder.module.css';
import { type ToolbarConfig, usePageToolbar } from './toolbar/toolbar-context';

export interface PagePlaceholderProps {
  toolbar: ToolbarConfig;
  heading: string;
  children?: ReactNode;
}

/** A centered message inside the shell, for routes whose screen is not built yet or have no data. */
export function PagePlaceholder({ toolbar, heading, children }: PagePlaceholderProps) {
  usePageToolbar(toolbar);
  return (
    <section className={styles.placeholder}>
      <h2 className="text-heading">{heading}</h2>
      <div className={`text-body ${styles.body}`}>{children}</div>
    </section>
  );
}
