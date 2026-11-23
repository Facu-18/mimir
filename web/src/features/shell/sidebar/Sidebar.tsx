'use client';

import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSpring } from '@/lib/motion';
import type { Project } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { navEntries, navHref, projectViewHref, routes, sectionOf } from '../navigation';
import { NavItem } from './NavItem';
import { ProjectItem } from './ProjectItem';
import styles from './Sidebar.module.css';
import { SidebarSearch } from './SidebarSearch';

export interface SidebarProps {
  pathname: string;
  /** Counts appear once known; undefined hides them instead of showing a guess. */
  counts: { projects?: number | undefined; tasks?: number | undefined };
  favorites: readonly Pick<Project, 'id' | 'name' | 'emoji'>[];
  /** Every non-archived project, listed under Projects. */
  projects: readonly Pick<Project, 'id' | 'name' | 'emoji'>[];
  /** The project whose pages are open, so its rows are selected. */
  activeProjectId: string | undefined;
  /** The project Board and Tasks open: the one in the URL, else the last visited, else the first. */
  currentProjectId: string | undefined;
  onToggleSidebar: () => void;
}

/** The translucent "liquid glass" sidebar (Figma Sidebar `12:59`). Presentational. */
export function Sidebar({ pathname, counts, favorites, projects, activeProjectId, currentProjectId, onToggleSidebar }: SidebarProps) {
  const section = sectionOf(pathname);
  const [projectsOpen, setProjectsOpen] = useState(true);
  // Opening the gallery also opens the list, so Projects always shows where you can go.
  useEffect(() => {
    if (pathname === routes.projects) setProjectsOpen(true);
  }, [pathname]);
  const gentle = useSpring('gentle');
  const snappy = useSpring('snappy');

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
            const item = (
              <NavItem
                key={entry.section}
                href={navHref(entry, currentProjectId)}
                label={entry.label}
                active={section === entry.section}
                icon={<Icon name={entry.icon} tone="current" />}
                count={entry.count ? counts[entry.count] : undefined}
                className={entry.section === 'projects' ? styles.withDisclosure : undefined}
              />
            );
            if (entry.section !== 'projects') return item;
            const toggleLabel = projectsOpen ? 'Hide project list' : 'Show project list';
            return (
              <div key={entry.section} className={styles.disclosureGroup}>
                <div className={styles.disclosureRow}>
                  {item}
                  <button
                    type="button"
                    aria-label={toggleLabel}
                    title={toggleLabel}
                    aria-expanded={projectsOpen}
                    aria-controls="sidebar-project-list"
                    className={styles.disclosure}
                    onClick={() => setProjectsOpen((open) => !open)}
                  >
                    <motion.span className={styles.disclosureIcon} initial={false} animate={{ rotate: projectsOpen ? 90 : 0 }} transition={snappy}>
                      <Icon name="chevronRight11" />
                    </motion.span>
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {projectsOpen && (
                    <motion.ul
                      key="project-list"
                      id="sidebar-project-list"
                      aria-label="Project list"
                      className={styles.projectList}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={gentle}
                    >
                      <LayoutGroup id="sidebar-project-list">
                        {projects.map((project) => (
                          <li key={project.id}>
                            <ProjectItem
                              href={projectViewHref(project.id, pathname)}
                              name={project.name}
                              emoji={project.emoji}
                              active={project.id === activeProjectId}
                              selectionId="sidebar-project-list-selection"
                            />
                          </li>
                        ))}
                      </LayoutGroup>
                    </motion.ul>
                  )}
                </AnimatePresence>
              </div>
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
          aria-current={section === 'settings' ? 'page' : undefined}
          className={styles.settingsLink}
        >
          <Icon name="settings23" />
        </Link>
      </div>
    </nav>
  );
}
