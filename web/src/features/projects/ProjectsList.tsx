'use client';

import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import Link from 'next/link';
import { routes } from '@/features/shell/navigation';
import type { Project } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import type { ProjectStats } from './api';
import { ProgressBar } from './ProgressBar';
import type { ProjectCardActions } from './ProjectCard';
import { ProjectMenu } from './ProjectMenu';
import { cardDateLabel, plural, type ProjectSections, taskProgress } from './project-model';
import { SECTION_COPY, Section } from './Section';
import styles from './ProjectsList.module.css';
import { StarToggle } from './StarToggle';

export interface ProjectsListProps {
  sections: ProjectSections;
  stats: Map<string, ProjectStats>;
  actions: ProjectCardActions;
}

/** The List view of screen 05: the same sections as compact rows (no Figma frame; it reuses the card's parts). */
export function ProjectsList({ sections, stats, actions }: ProjectsListProps) {
  const groups = (['favorites', 'others', 'archived'] as const).filter((key) => sections[key].length > 0);
  return (
    <LayoutGroup id="projects-list">
      <div className={styles.sections}>
        {groups.map((key) => (
          <Section key={key} {...SECTION_COPY[key]}>
            <ul className={styles.list}>
              <AnimatePresence mode="popLayout">
                {sections[key].map((project) => (
                  <Row key={project.id} project={project} stats={stats.get(project.id)} actions={actions} />
                ))}
              </AnimatePresence>
            </ul>
          </Section>
        ))}
      </div>
    </LayoutGroup>
  );
}

function Row({ project, stats, actions }: { project: Project; stats: ProjectStats | undefined; actions: ProjectCardActions }) {
  const spring = useSpring('gentle');
  const archived = project.archivedAt !== null;
  const progress = taskProgress(stats?.tasks ?? []);

  return (
    <motion.li
      layoutId={`project-row-${project.id}`}
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: archived ? 0.6 : 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={spring}
      className={styles.row}
      aria-label={project.name}
    >
      <Emoji emoji={project.emoji ?? DEFAULT_PROJECT_EMOJI} size={22} />
      <div className={styles.text}>
        <Link href={routes.projectNote(project.id)} className={cx('text-body-strong', styles.name)}>
          {project.name}
        </Link>
        {project.description && <span className={cx('text-caption', styles.description)}>{project.description}</span>}
      </div>
      <div className={styles.progress}>
        <ProgressBar ratio={progress.ratio} tone={archived ? 'done' : 'default'} />
        <span className={cx('text-caption', styles.secondary)}>
          {stats?.tasks ? `${progress.done} of ${progress.total} done` : ' '}
        </span>
      </div>
      <span className={cx('text-caption', styles.secondary, styles.counts)}>
        {stats?.notes ? plural(stats.notes.length, 'note') : '–'} · {stats?.tasks ? plural(stats.tasks.length, 'task') : '–'}
      </span>
      <span className={cx('text-caption', styles.date)}>{cardDateLabel(project)}</span>
      <div className={styles.actions}>
        <StarToggle projectName={project.name} isFavorite={project.isFavorite} onToggle={() => actions.onToggleFavorite(project)} />
        <ProjectMenu
          projectName={project.name}
          archived={archived}
          onToggleArchive={() => actions.onToggleArchive(project)}
          onDelete={() => actions.onDelete(project)}
        />
      </div>
    </motion.li>
  );
}
