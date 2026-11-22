import type { Transition, Variants } from 'motion/react';
import { springs } from '@/lib/motion';

/**
 * Board-only motion built on the shared spring presets. The shake is a keyframe tween because
 * a rollback is a short "no", not a physical move; candidates for `lib/motion.ts` if reused.
 */

/** Columns rise in one after another when the board mounts. */
export const columnsStagger: Variants = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.06 } },
};

export const columnEnter: Variants = {
  hidden: { opacity: 0, y: 10 },
  shown: { opacity: 1, y: 0, transition: springs.gentle },
};

/** The lifted card: a spring scale-up with the design's 2° tilt (`52:826`). */
export const lift = {
  initial: { scale: 1, rotate: 0 },
  animate: { scale: 1.03, rotate: 2 },
} as const;

/** A failed drop: the card returns and shakes once. */
export const shake = { x: [0, -6, 6, -4, 4, -2, 0] };
export const shakeTransition: Transition = { duration: 0.42, ease: 'easeInOut' };

/** How long a card stays marked as shaking. */
export const SHAKE_MS = 450;

/** The number in a column header rolls when it changes. */
export const countRoll = {
  initial: { y: -8, opacity: 0 },
  animate: { y: 0, opacity: 1 },
  exit: { y: 8, opacity: 0 },
} as const;
