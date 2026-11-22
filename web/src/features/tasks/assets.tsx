import { cx } from '@/shared/lib/cx';
import styles from './assets.module.css';

/**
 * Screen 04 (`53:683`) assets that the shared registries (`icons.ts`, `Emoji.tsx`) do not have
 * yet. They are mapped here until the parent registers them there; the files live in
 * `public/figma/` like every other Figma asset.
 */
const LOCAL_ICONS = {
  flag16: { src: '/figma/icon-flag-16.svg', size: 16 },
  calendar16: { src: '/figma/icon-calendar-16.svg', size: 16 },
  clock16: { src: '/figma/icon-clock-16.svg', size: 16 },
  folder16: { src: '/figma/icon-folder-16.svg', size: 16 },
  chevronDown12: { src: '/figma/icon-chevron-down-12.svg', size: 12 },
  chevronRight11: { src: '/figma/icon-chevron-right-11.svg', size: 11 },
  ai12: { src: '/figma/icon-ai-12.svg', size: 12 },
  ai14: { src: '/figma/icon-ai-14.svg', size: 14 },
  user14: { src: '/figma/icon-user-14.svg', size: 14 },
  trash16: { src: '/figma/icon-trash-16.svg', size: 16 },
  /** The inspector's 20px in-progress ring (`53:1015`). */
  ringProgress20: { src: '/figma/status-ring-progress-20.svg', size: 20 },
} as const;

export type LocalIconName = keyof typeof LOCAL_ICONS;

/** A screen-04 Figma icon at its native size; decorative, like the shared `<Icon>`. */
export function LocalIcon({ name, className }: { name: LocalIconName; className?: string }) {
  const { src, size } = LOCAL_ICONS[name];
  return <img src={src} width={size} height={size} alt="" aria-hidden className={cx(styles.asset, className)} />;
}

/** The group header emoji images (`53:865`, `53:907`, `53:929`, `53:991`). */
const GROUP_EMOJI: Record<string, string> = {
  '☀️': '/figma/emoji-sun.png',
  '🗓️': '/figma/emoji-spiral-calendar.png',
  '📅': '/figma/emoji-calendar.png',
  '📭': '/figma/emoji-mailbox.png',
};

export function GroupEmoji({ emoji }: { emoji: string }) {
  const src = GROUP_EMOJI[emoji];
  if (!src) return null;
  return <img src={src} width={22} height={22} alt="" aria-hidden className={styles.asset} />;
}
