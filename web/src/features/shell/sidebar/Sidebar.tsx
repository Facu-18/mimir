'use client';

import { LayoutGroup } from 'motion/react';
import Link from 'next/link';
import type { Project } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { isNavActive, navEntries, routes } from '../navigation';
import { NavItem } from './NavItem';
import { ProjectItem } from './ProjectItem';
import styles from './Sidebar.module.css';
import { SidebarSearch } from './SidebarSearch';

export interface SidebarProps {
  pathname: string;
  /** Counts appear once known; undefined hides them instead of showing a guess. */
  counts: { projects?: number | undefined; tasks?: number | undefined };
  favorites: readonly Pick<Project, 'id' | 'name' | 'emoji'>[];
  /** The project whose pages are open, so its favorite row is selected. */
  activeProjectId: string | undefined;
  onToggleSidebar: () => void;
}

/** The translucent "liquid glass" sidebar (Figma Sidebar `12:59`). Presentational. */
export function Sidebar({ pathname, counts, favorites, activeProjectId, onToggleSidebar }: SidebarProps) {
  return (
    <nav aria-label="Sidebar" className={styles.sidebar}>
      <div className={styles.header}>
        <span className={styles.spacer} />
        <button type="button" aria-label="Hide sidebar" title="Hide sidebar" className={styles.headerButton} onClick={onToggleSidebar}>
          <Icon name="sidebar" />
        </button>
      </div>

      <SidebarSearch />

      <LayoutGroup id="sidebar-nav">
        <div className={styles.group}>
          {navEntries.map((entry) => {
            const active = isNavActive(entry.href, pathname);
            return (
              <NavItem
                key={entry.href}
                href={entry.href}
                label={entry.label}
                active={active}
                icon={<Icon name={entry.icon} tone="current" />}
                count={entry.count ? counts[entry.count] : undefined}
              />
            );
          })}
        </div>
      </LayoutGroup>

      <section aria-labelledby="sidebar-favorites" className={styles.group}>
        <div className={styles.sectionHeading}>
          <h2 id="sidebar-favorites" className={cx('text-overline', styles.overline)}>
            Favorites
          </h2>
          <Link href={routes.projects} aria-label="Add a favorite" title="Add a favorite" className={styles.sectionAction}>
            <Icon name="plus16" />
          </Link>
        </div>
        <LayoutGroup id="sidebar-favorites">
          {favorites.map((project) => (
            <ProjectItem
              key={project.id}
              href={routes.projectNote(project.id)}
              name={project.name}
              emoji={project.emoji}
              active={project.id === activeProjectId}
            />
          ))}
        </LayoutGroup>
      </section>

      <span className={styles.fill} />

      <div className={styles.footer}>
        <Link href={routes.projects} className={cx('text-body', styles.newProject)}>
          <Icon name="plus17" />
          New Project
        </Link>
        <Link
          href={routes.settings}
          aria-label="Settings"
          title="Settings"
          aria-current={isNavActive(routes.settings, pathname) ? 'page' : undefined}
          className={styles.settingsLink}
        >
          <Icon name="settings23" />
        </Link>
      </div>
    </nav>
  );
}
