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

/** A v3 project row (`92:682`): the project's 23px emoji and its name. */
export function ProjectItem({ href, name, emoji, active, showDot = false, selectionId = 'sidebar-project-selection' }: ProjectItemProps) {
  return (
    <SidebarLink
      kind="project"
      href={href}
      label={name}
      active={active}
      selectionId={selectionId}
      leading={
        <span className={styles.emoji}>
          <Emoji emoji={emoji ?? DEFAULT_PROJECT_EMOJI} size={23} />
        </span>
      }
      trailing={showDot && <Icon name="dotUnsynced" />}
    />
  );
}
