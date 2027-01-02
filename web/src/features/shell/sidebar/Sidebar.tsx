'use client';

import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSpring } from '@/lib/motion';
import type { Project } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { navEntries, navHref, routes, sectionOf } from '../navigation';
import { AppearanceControl } from '@/shared/ui/appearance-control/AppearanceControl';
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

/**
 * The v3 sidebar (symbols `91:1326`–`91:1494`): one full-height `panel` column with the logo,
 * search, the destinations (Projects expands its project list), Favorites, and at the bottom the
 * Appearance control, New project, and Settings. Presentational.
 */
export function Sidebar({ pathname, counts, favorites, projects, activeProjectId, currentProjectId, onToggleSidebar }: SidebarProps) {
  const section = sectionOf(pathname);
  const [projectsOpen, setProjectsOpen] = useState(true);
  // Opening the gallery also opens the list, so Projects always shows where you can go.
  useEffect(() => {
    if (pathname === routes.projects) setProjectsOpen(true);
  }, [pathname]);
  const gentle = useSpring('gentle');
  const snappy = useSpring('snappy');

  const navItem = (entry: (typeof navEntries)[number]) => (
    <NavItem
      key={entry.section}
      href={navHref(entry, currentProjectId)}
      label={entry.label}
      active={section === entry.section}
      icon={
        <span className={styles.navIcon}>
          <Icon name={entry.icon} tone="current" />
        </span>
      }
      count={entry.count ? counts[entry.count] : undefined}
      className={entry.section === 'projects' ? styles.withDisclosure : undefined}
    />
  );
  const toggleLabel = projectsOpen ? 'Hide project list' : 'Show project list';

  return (
    <nav aria-label="Sidebar" className={styles.sidebar}>
      <div className={styles.header}>
        <Icon name="logoMark38" />
        <span role="img" aria-label="Mimir" data-wordmark className={styles.wordmark} />
        <button type="button" aria-label="Hide sidebar" title="Hide sidebar" className={styles.iconButton} onClick={onToggleSidebar}>
          <Icon name="sidebar" tone="current" />
        </button>
      </div>

      <SidebarSearch />

      {/* One LayoutGroup over every destination: the highlight slides from Home to Settings. */}
      <LayoutGroup id="sidebar-nav">
        <div className={styles.scroll}>
          <div className={styles.group}>
            {navEntries.map((entry) =>
              entry.section !== 'projects' ? (
                navItem(entry)
              ) : (
                <div key={entry.section} className={styles.disclosureGroup}>
                  <div className={styles.disclosureRow}>
                    {navItem(entry)}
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
                        <Icon name="chevronRight11" tone="current" />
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
                                href={routes.projectNote(project.id)}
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
              ),
            )}
          </div>

          <section aria-labelledby="sidebar-favorites" className={cx(styles.group, styles.favorites)}>
            <div className={styles.sectionHeading}>
              <h2 id="sidebar-favorites" className={styles.overline}>
                Favorites
              </h2>
              <Link href={routes.projects} aria-label="Add a favorite" title="Add a favorite" className={styles.iconButton}>
                <Icon name="plus18" tone="current" />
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
        </div>

        <div className={styles.footer}>
          <AppearanceControl />
          <div className={cx(styles.group, styles.footerRows)}>
            <Link href={routes.projects} className={cx(styles.item, styles.navItem, styles.newProject)}>
              <span className={styles.itemLeading}>
                <Icon name="plus20" tone="current" />
              </span>
              <span className={styles.itemLabel}>New project</span>
            </Link>
            <NavItem
              href={routes.settings}
              label="Settings"
              active={section === 'settings'}
              icon={
                <span className={styles.navIcon}>
                  <Icon name="settings22" tone="current" />
                </span>
              }
            />
          </div>
        </div>
      </LayoutGroup>
    </nav>
  );
}
