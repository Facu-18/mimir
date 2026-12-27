'use client';

import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import { SidebarLink } from './NavItem';
import styles from './Sidebar.module.css';

export interface ProjectItemProps {
  href: string;
  name: string;
  emoji: string | null;
  active: boolean;
  /** The design's "Unsynced" dot (`12:52`). */
  showDot?: boolean;
  /** Shared-layout id of the highlight; each list of projects slides its own. */
  selectionId?: string;
}

/** Figma ProjectItem `12:58` as a library row: the emoji on a rounded-square cover and the project name. */
export function ProjectItem({ href, name, emoji, active, showDot = false, selectionId = 'sidebar-project-selection' }: ProjectItemProps) {
  return (
    <SidebarLink
      kind="project"
      href={href}
      label={name}
      active={active}
      selectionId={selectionId}
      leading={
        <span className={styles.cover}>
          <Emoji emoji={emoji ?? DEFAULT_PROJECT_EMOJI} size={18} />
        </span>
      }
      trailing={showDot && <Icon name="dotUnsynced" />}
    />
  );
}
