'use client';

import { useEffect, useRef } from 'react';
import { Icon } from '@/shared/ui/icon/Icon';
import styles from './Sidebar.module.css';

/** The sidebar search field (`12:90`). ⌘K (Ctrl+K elsewhere) focuses it. Search itself is not built yet. */
export function SidebarSearch() {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <label className={styles.search}>
      <Icon name="search" />
      <input ref={inputRef} type="search" placeholder="Search" aria-label="Search" className={`text-body ${styles.searchInput}`} />
      <kbd className={`text-caption ${styles.kbd}`}>⌘K</kbd>
    </label>
  );
}
