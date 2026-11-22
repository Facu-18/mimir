import { cx } from '@/shared/lib/cx';
import styles from './Emoji.module.css';

/**
 * Apple emoji images from Figma (`55:913`–`55:935`, as used on screen 01, plus the screen 04
 * group headers). S4: emoji render as these PNGs, not as system glyphs, whenever an image
 * exists. Keys are the emoji without the variation selector U+FE0F, so "🎟" and "🎟️" (or
 * "☀" and "☀️") match the same image.
 */
const EMOJI_IMAGES: Record<string, string> = {
  '📝': '/figma/emoji-memo.png',
  '🎟': '/figma/emoji-ticket.png',
  '🛍': '/figma/emoji-shopping.png',
  '📱': '/figma/emoji-phone.png',
  '💡': '/figma/emoji-bulb.png',
  '📦': '/figma/emoji-package.png',
  // Task-list group headers on screen 04 (`53:865`, `53:907`, `53:929`, `53:991`).
  '☀': '/figma/emoji-sun.png',
  '🗓': '/figma/emoji-spiral-calendar.png',
  '📅': '/figma/emoji-calendar.png',
  '📭': '/figma/emoji-mailbox.png',
};

/** The design's default project emoji (ProjectItem `12:58`), used when a project has none. */
export const DEFAULT_PROJECT_EMOJI = '📝';

export function emojiImage(emoji: string): string | undefined {
  return EMOJI_IMAGES[emoji.replace(/️/g, '')];
}

export interface EmojiProps {
  emoji: string;
  /** Rendered square size in px (the Figma slots use 14, 18, 22, 32, and 40). */
  size: number;
  className?: string;
}

/** The emoji's Figma PNG, or the API's emoji as text when no image matches it. */
export function Emoji({ emoji, size, className }: EmojiProps) {
  const src = emojiImage(emoji);
  if (src) {
    return <img src={src} width={size} height={size} alt="" aria-hidden className={cx(styles.emoji, className)} />;
  }
  return (
    <span aria-hidden className={cx(styles.emoji, styles.glyph, className)} style={{ width: size, height: size, fontSize: size * 0.85 }}>
      {emoji}
    </span>
  );
}
