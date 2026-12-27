'use client';

import { type TargetAndTransition, type Transition, useReducedMotion } from 'motion/react';

/**
 * macOS-like spring presets (S5). Every animated state change uses one of these, so the app
 * moves with one voice. Tune here, never inline in components.
 */
export const springs = {
  /** Controls: segmented pill, selection highlight, button press. Fast, no overshoot. */
  snappy: { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 },
  /** Panels and surfaces: sidebar collapse, inspector, popovers. Soft and settled. */
  gentle: { type: 'spring', stiffness: 260, damping: 32, mass: 1 },
  /** Small celebratory moments: task check-off. A visible overshoot. */
  bouncy: { type: 'spring', stiffness: 620, damping: 18, mass: 0.7 },
} as const satisfies Record<string, Transition>;

export type SpringName = keyof typeof springs;

/** An instant transition, for users who ask the OS for reduced motion. */
export const instant: Transition = { duration: 0 };

/** Returns the named spring, or an instant transition when the user prefers reduced motion. */
export function useSpring(name: SpringName): Transition {
  const reduce = useReducedMotion();
  return reduce ? instant : springs[name];
}

/** Hover and press feedback for small controls (nav items, buttons). Transform-only, so
 * MotionConfig's `reducedMotion="user"` disables it automatically. */
export const pressable = {
  whileTap: { scale: 0.97 },
  transition: springs.snappy,
} as const;

/**
 * A rejected action, such as a drop the server refused: one short horizontal shake. A keyframe
 * tween, not a spring, because it is a "no", not a physical move. Transform-only, so
 * MotionConfig's `reducedMotion="user"` disables it automatically.
 */
export const shake: { keyframes: TargetAndTransition; rest: TargetAndTransition; transition: Transition } = {
  keyframes: { x: [0, -6, 6, -4, 4, -2, 0] },
  rest: { x: 0 },
  transition: { duration: 0.42, ease: 'easeInOut' },
};

/** How long an element stays marked as shaking: the shake plus a small margin. */
export const SHAKE_MS = 450;

/** Route content entrance: a short fade and rise. */
export const pageEnter = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: springs.gentle,
} as const;
