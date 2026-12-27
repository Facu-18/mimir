'use client';

import Link from 'next/link';
import { routes } from '@/features/shell/navigation';
import type { Project } from '@/lib/api/types';
import { cx } from '@/shared/lib/cx';
import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import type { ProjectStats } from './api';
import { ProgressBar } from './ProgressBar';
import styles from './ProjectCard.module.css';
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

/** The v3 project card (`92:2049`). The whole card opens the project's note; star and menu sit above it. */
export function ProjectCard({ project, stats, onToggleFavorite, onToggleArchive, onDelete }: ProjectCardProps) {
  const archived = project.archivedAt !== null;
  const progress = taskProgress(stats?.tasks ?? []);

  return (
    <article className={cx(styles.card, archived && styles.archived)} aria-label={project.name}>
      <div className={styles.top}>
        <span className={styles.icon}>
          <Emoji emoji={project.emoji ?? DEFAULT_PROJECT_EMOJI} size={38} />
        </span>
        <span className={styles.spacer} />
        <StarToggle projectName={project.name} isFavorite={project.isFavorite} onToggle={() => onToggleFavorite(project)} />
        <ProjectMenu
          projectName={project.name}
          archived={archived}
          onToggleArchive={() => onToggleArchive(project)}
          onDelete={() => onDelete(project)}
        />
      </div>

      <h3 className={styles.name}>
        <Link href={routes.projectNote(project.id)} className={styles.open}>
          {project.name}
        </Link>
      </h3>
      {project.description && <p className={styles.description}>{project.description}</p>}

      <div className={styles.progress}>
        <ProgressBar ratio={progress.ratio} tone={archived ? 'done' : 'default'} />
        <div className={styles.stats}>
          <span className={styles.done}>
            {stats?.tasks ? `${progress.done} of ${progress.total} done` : ' '}
          </span>
          <span className={styles.spacer} />
          <span className={styles.date}>{cardDateLabel(project)}</span>
        </div>
      </div>

      <footer className={styles.footer}>
        <span className={styles.count}>
          <Icon name="note13" tone="current" />
          <span>{stats?.notes ? plural(stats.notes.length, 'note') : '–'}</span>
        </span>
        <span className={styles.count}>
          <Icon name="tasks13" tone="current" />
          <span>{stats?.tasks ? plural(stats.tasks.length, 'task') : '–'}</span>
        </span>
      </footer>
    </article>
  );
}
