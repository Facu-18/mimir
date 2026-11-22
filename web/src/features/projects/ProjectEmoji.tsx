import { DEFAULT_PROJECT_EMOJI, Emoji, emojiImage } from '@/shared/ui/emoji/Emoji';
import { cx } from '@/shared/lib/cx';
import styles from './ProjectEmoji.module.css';

/**
 * Figma emoji images the shared `<Emoji>` map does not have yet (screen 05 uses 📦 `55:933`).
 * Keys are the emoji without the variation selector U+FE0F.
 */
const EXTRA_EMOJI_IMAGES: Record<string, string> = {
  '📦': '/figma/emoji-package.png',
};

export function projectEmojiImage(emoji: string): string | undefined {
  return emojiImage(emoji) ?? EXTRA_EMOJI_IMAGES[emoji.replace(/️/g, '')];
}

export interface ProjectEmojiProps {
  emoji: string | null;
  size: number;
  className?: string;
}

/** A project's emoji as its Figma PNG, the API's emoji as text otherwise, or the default 📝. */
export function ProjectEmoji({ emoji, size, className }: ProjectEmojiProps) {
  const value = emoji ?? DEFAULT_PROJECT_EMOJI;
  const extra = emojiImage(value) ? undefined : EXTRA_EMOJI_IMAGES[value.replace(/️/g, '')];
  if (extra) {
    return <img src={extra} width={size} height={size} alt="" aria-hidden className={cx(styles.emoji, className)} />;
  }
  return <Emoji emoji={value} size={size} className={className} />;
}
