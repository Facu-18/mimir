'use client';

import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useMemo, useState } from 'react';
import { usePageToolbar } from '@/features/shell/toolbar/toolbar-context';
import { ViewSwitch } from '@/features/shell/toolbar/ViewSwitch';
import type { Project } from '@/lib/api/types';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { type ProjectStats, useProjectActions, useProjectsGallery } from './api';
import { NewProjectSheet } from './NewProjectSheet';
import { type ProjectCardActions, ProjectCard } from './ProjectCard';
import { gallerySubtitle, type ProjectSections, splitSections } from './project-model';
import styles from './ProjectsGallery.module.css';
import { ProjectsList } from './ProjectsList';
import { SECTION_COPY, Section } from './Section';

export type ProjectsView = 'gallery' | 'list';

const VIEW_OPTIONS = [
  { id: 'gallery', label: 'Gallery', icon: 'board16' },
  // The design's 16px list icon is in public/figma/icon-list-16.svg but not registered in the
  // shared icon map yet; the 17px glyph is the closest registered one.
  { id: 'list', label: 'List', icon: 'list' },
] as const;

/** Delay between cards entering, in seconds. */
const STAGGER = 0.035;

/** Screen 05 · Projects (`58:1025`): favorites, other projects, and archived ones. */
export function ProjectsGallery() {
  const [view, setView] = useState<ProjectsView>('gallery');
  const [sheetOpen, setSheetOpen] = useState(false);
  const { projects, stats, isPending, error } = useProjectsGallery();
  const { setFavorite, setArchived, remove } = useProjectActions();

  const center = useMemo(
    () => <ViewSwitch label="Projects view" options={VIEW_OPTIONS} value={view} onChange={setView} />,
    [view],
  );
  usePageToolbar({
    title: 'Projects',
    ...(!isPending && !error && { subtitle: gallerySubtitle(projects) }),
    primaryAction: { label: 'New Project', icon: 'plusInverse', onClick: () => setSheetOpen(true) },
    center,
  });

  const sections = splitSections(projects);
  const actions: ProjectCardActions = {
    onToggleFavorite: (project) => setFavorite.mutate({ projectId: project.id, isFavorite: !project.isFavorite }),
    onToggleArchive: (project) => setArchived.mutate({ projectId: project.id, archived: project.archivedAt === null }),
    onDelete: (project) => remove.mutate(project.id),
  };
  const openSheet = () => setSheetOpen(true);

  let body: ReactNode;
  if (error) {
    body = <p className={cx('text-body', styles.message)}>The projects could not be loaded. {error.message}</p>;
  } else if (isPending) {
    body = <p className={cx('text-body', styles.message)}>Loading projects…</p>;
  } else if (view === 'list') {
    body = <ProjectsList sections={sections} stats={stats} actions={actions} />;
  } else {
    body = <GallerySections sections={sections} stats={stats} actions={actions} onNewProject={openSheet} />;
  }

  return (
    <div className={styles.page}>
      <div className={styles.body}>{body}</div>
      <NewProjectSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
    </div>
  );
}

interface GallerySectionsProps {
  sections: ProjectSections;
  stats: Map<string, ProjectStats>;
  actions: ProjectCardActions;
  onNewProject: () => void;
}

function GallerySections({ sections, stats, actions, onNewProject }: GallerySectionsProps) {
  // The dashed new-project card closes the first section, as in the design. With no active
  // projects, Favorites still shows so the card has a home.
  const showOthers = sections.others.length > 0;
  const showFavorites = sections.favorites.length > 0 || !showOthers;
  const newCardIn = showFavorites ? 'favorites' : 'others';

  return (
    <LayoutGroup id="projects-gallery">
      <div className={styles.sections}>
        {showFavorites && (
          <Section {...SECTION_COPY.favorites}>
            <CardGrid
              projects={sections.favorites}
              stats={stats}
              actions={actions}
              offset={0}
              onNewProject={newCardIn === 'favorites' ? onNewProject : undefined}
            />
          </Section>
        )}
        {showOthers && (
          <Section {...SECTION_COPY.others}>
            <CardGrid
              projects={sections.others}
              stats={stats}
              actions={actions}
              offset={sections.favorites.length + 1}
              onNewProject={newCardIn === 'others' ? onNewProject : undefined}
            />
          </Section>
        )}
        {sections.archived.length > 0 && (
          <Section {...SECTION_COPY.archived}>
            <CardGrid
              projects={sections.archived}
              stats={stats}
              actions={actions}
              offset={sections.favorites.length + sections.others.length + 1}
            />
          </Section>
        )}
      </div>
    </LayoutGroup>
  );
}

interface CardGridProps {
  projects: Project[];
  stats: Map<string, ProjectStats>;
  actions: ProjectCardActions;
  /** Index of the first card on the page, so the entrance stagger runs across sections. */
  offset: number;
  /** Shows the dashed "New Project" card at the end when set. */
  onNewProject?: (() => void) | undefined;
}

function CardGrid({ projects, stats, actions, offset, onNewProject }: CardGridProps) {
  const spring = useSpring('gentle');
  const reduce = useReducedMotion();
  const enter = (index: number) => ({ ...spring, delay: reduce ? 0 : (offset + index) * STAGGER });

  return (
    <div className={styles.grid}>
      <AnimatePresence mode="popLayout">
        {projects.map((project, index) => (
          // The layoutId lets a card glide from one section to another when it is
          // favorited, unfavorited, archived, or restored.
          <motion.div
            key={project.id}
            layoutId={`project-${project.id}`}
            layout
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: enter(index) }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={spring}
          >
            <ProjectCard project={project} stats={stats.get(project.id)} {...actions} />
          </motion.div>
        ))}
        {onNewProject && (
          <motion.button
            key="new-project"
            type="button"
            layout
            className={styles.newCard}
            onClick={onNewProject}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: enter(projects.length) }}
            transition={spring}
            whileTap={{ scale: 0.98 }}
          >
            <span className={styles.newCardPlus}>
              <Icon name="plus20" tone="current" />
            </span>
            <span className="text-body-strong">New Project</span>
            <span className={cx('text-caption', styles.hint)}>Start with a blank note</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
