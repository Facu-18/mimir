'use client';

import Link from 'next/link';
import { routes } from '@/features/shell/navigation';
import type { Project } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import type { ProjectStats } from './api';
import { ProgressBar } from './ProgressBar';
import styles from './ProjectCard.module.css';
import { ProjectEmoji } from './ProjectEmoji';
import { ProjectMenu } from './ProjectMenu';
import { cardDateLabel, plural, taskProgress } from './project-model';
import { StarToggle } from './StarToggle';

export interface ProjectCardActions {
  onToggleFavorite: (project: Project) => void;
  onToggleArchive: (project: Project) => void;
  onDelete: (project: Project) => void;
}

export interface ProjectCardProps extends ProjectCardActions {
  project: Project;
  stats: ProjectStats | undefined;
}

/** ProjectCard (`58:984`). The whole card opens the project's note; star and menu sit above it. */
export function ProjectCard({ project, stats, onToggleFavorite, onToggleArchive, onDelete }: ProjectCardProps) {
  const archived = project.archivedAt !== null;
  const progress = taskProgress(stats?.tasks ?? []);

  return (
    <article className={cx(styles.card, archived && styles.archived)} aria-label={project.name}>
      <div className={styles.top}>
        <ProjectEmoji emoji={project.emoji} size={36} />
        <span className={styles.spacer} />
        <StarToggle projectName={project.name} isFavorite={project.isFavorite} onToggle={() => onToggleFavorite(project)} />
        <ProjectMenu
          projectName={project.name}
          archived={archived}
          onToggleArchive={() => onToggleArchive(project)}
          onDelete={() => onDelete(project)}
        />
      </div>

      <h3 className={cx('text-heading', styles.name)}>
        <Link href={routes.projectNote(project.id)} className={styles.open}>
          {project.name}
        </Link>
      </h3>
      {project.description && <p className={cx('text-caption', styles.description)}>{project.description}</p>}

      <div className={styles.progress}>
        <ProgressBar ratio={progress.ratio} tone={archived ? 'done' : 'default'} />
        <div className={styles.stats}>
          <span className={cx('text-caption', styles.secondary)}>
            {stats?.tasks ? `${progress.done} of ${progress.total} done` : ' '}
          </span>
          <span className={styles.spacer} />
          <span className={cx('text-caption', styles.date)}>{cardDateLabel(project)}</span>
        </div>
      </div>

      <footer className={styles.footer}>
        <span className={styles.count}>
          <img src="/figma/icon-note-13.svg" width={13} height={13} alt="" aria-hidden />
          <span className={cx('text-caption', styles.secondary)}>{stats?.notes ? plural(stats.notes.length, 'note') : '–'}</span>
        </span>
        <span className={styles.count}>
          <img src="/figma/icon-tasks-13.svg" width={13} height={13} alt="" aria-hidden />
          <span className={cx('text-caption', styles.secondary)}>{stats?.tasks ? plural(stats.tasks.length, 'task') : '–'}</span>
        </span>
      </footer>
    </article>
  );
}
