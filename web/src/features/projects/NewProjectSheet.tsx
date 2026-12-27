'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Button } from '@/shared/ui/button/Button';
import { DEFAULT_PROJECT_EMOJI, Emoji } from '@/shared/ui/emoji/Emoji';
import { useCreateProject } from './api';
import styles from './NewProjectSheet.module.css';

/** The emoji that have a Figma PNG first, then a few common ones shown as text. */
export const PICKER_EMOJI = ['📝', '🎟️', '🛍️', '📱', '💡', '📦', '🚀', '🎯', '📚', '🏠', '✈️', '🎨'] as const;

export interface NewProjectSheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * A macOS sheet that slides down from the toolbar. Creating a project also creates its first
 * empty note and opens it.
 */
export function NewProjectSheet({ open, onClose }: NewProjectSheetProps) {
  const spring = useSpring('gentle');
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="sheet-backdrop"
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={spring}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            className={styles.sheet}
            initial={{ y: -16, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -16, opacity: 0, scale: 0.98 }}
            transition={spring}
          >
            <SheetForm onClose={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SheetForm({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const nameId = useId();
  const descriptionId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [emoji, setEmoji] = useState<string>(DEFAULT_PROJECT_EMOJI);
  const nameRef = useRef<HTMLInputElement>(null);
  const create = useCreateProject();
  const snappy = useSpring('snappy');

  useEffect(() => {
    nameRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const canSubmit = name.trim() !== '' && !create.isPending;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    create.mutate({ name, description, emoji }, { onSuccess: onClose });
  };

  return (
    <form role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.form} onSubmit={submit}>
      <h2 id={titleId} className="text-heading">
        New Project
      </h2>

      <div className={styles.field}>
        <label htmlFor={nameId} className={cx('text-caption', styles.label)}>
          Name
        </label>
        <input
          ref={nameRef}
          id={nameId}
          className={cx('text-body', styles.input)}
          value={name}
          maxLength={200}
          placeholder="Untitled project"
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor={descriptionId} className={cx('text-caption', styles.label)}>
          Description
        </label>
        <textarea
          id={descriptionId}
          className={cx('text-body', styles.input, styles.textarea)}
          value={description}
          rows={2}
          maxLength={2000}
          placeholder="Optional"
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>

      <fieldset className={styles.field}>
        <legend className={cx('text-caption', styles.label)}>Emoji</legend>
        <div role="radiogroup" aria-label="Emoji" className={styles.emojiGrid}>
          {PICKER_EMOJI.map((option) => {
            const selected = option === emoji;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={option}
                className={styles.emojiOption}
                onClick={() => setEmoji(option)}
              >
                {selected && <motion.span layoutId="emoji-picker-ring" className={styles.ring} transition={snappy} />}
                <Emoji emoji={option} size={22} className={styles.emojiGlyph} />
              </button>
            );
          })}
        </div>
      </fieldset>

      {create.isError && (
        <p role="alert" className={cx('text-caption', styles.error)}>
          {create.error.message}
        </p>
      )}

      <div className={styles.actions}>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={!canSubmit}>
          {create.isPending ? 'Creating…' : 'Create Project'}
        </Button>
      </div>
    </form>
  );
}
