'use client';

import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import { Icon } from '@/shared/ui/icon/Icon';
import { SidebarLink } from './NavItem';

export interface ProjectItemProps {
  href: string;
  name: string;
  emoji: string | null;
  active: boolean;
  /** The design's "Unsynced" dot (`12:52`). */
  showDot?: boolean;
}

/** Figma ProjectItem `12:58`: an 18px emoji image and the project name. */
export function ProjectItem({ href, name, emoji, active, showDot = false }: ProjectItemProps) {
  return (
    <SidebarLink
      kind="project"
      href={href}
      label={name}
      active={active}
      selectionId="sidebar-project-selection"
      leading={<Emoji emoji={emoji ?? DEFAULT_PROJECT_EMOJI} size={18} />}
      trailing={showDot && <Icon name="dotUnsynced" />}
    />
  );
}
