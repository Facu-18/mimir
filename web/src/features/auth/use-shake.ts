'use client';

import { useCallback, useEffect, useState } from 'react';
import { SHAKE_MS, shake } from '@/lib/motion';

/** The rejected-action shake of the auth cards: spread `motion` on the card, call `trigger` on an error. */
export function useShake() {
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (!shaking) return;
    const timer = window.setTimeout(() => setShaking(false), SHAKE_MS);
    return () => window.clearTimeout(timer);
  }, [shaking]);

  const trigger = useCallback(() => setShaking(true), []);
  return { motion: { animate: shaking ? shake.keyframes : shake.rest, transition: shake.transition }, trigger };
}
