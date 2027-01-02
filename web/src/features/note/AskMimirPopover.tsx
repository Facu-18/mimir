'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { pressable, useSpring } from '@/lib/motion';
import { cx } from '@/shared/lib/cx';
import { Icon } from '@/shared/ui/icon/Icon';
import { type InstructResult, summarizeChanges } from './instruct';
import styles from './AskMimirPopover.module.css';

type Phase = { name: 'ask' } | { name: 'pending'; instruction: string } | { name: 'result'; result: InstructResult };

export interface AskMimirPopoverProps {
  /** The selected note text, quoted in the header. */
  selection: string;
  /** Sends the instruction; resolves to what the popover shows. Must not throw. */
  onSubmit: (instruction: string) => Promise<InstructResult>;
  onClose: () => void;
  /** Reports the phase so the toolbar can say "Waiting for your instruction…". */
  onPhaseChange?: (phase: Phase['name']) => void;
}

/**
 * Ask Mimir (screen 02 `93:1141`): a high-contrast pill beside the selected text, with Mimir's logo
 * as the avatar and a round send button. Ask about the selection, then show what changed in a card
 * under the pill.
 */
export function AskMimirPopover({ selection, onSubmit, onClose, onPhaseChange }: AskMimirPopoverProps) {
  const [instruction, setInstruction] = useState('');
  const [phase, setPhase] = useState<Phase>({ name: 'ask' });
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pop = useSpring('bouncy');
  const surface = useSpring('gentle');
  const swap = useSpring('snappy');

  const onCloseRef = useRef(onClose);
  const onPhaseRef = useRef(onPhaseChange);
  useEffect(() => {
    onCloseRef.current = onClose;
    onPhaseRef.current = onPhaseChange;
  });

  useEffect(() => onPhaseRef.current?.(phase.name), [phase.name]);

  // No focus on open: the note keeps it, so Backspace, Delete and typing still act on the selected
  // text. The instruction field takes focus when the person clicks or tabs into it.

  // Esc closes; so does a click anywhere outside the popover.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = instruction.trim();
    if (!text || phase.name === 'pending') return;
    setPhase({ name: 'pending', instruction: text });
    const result = await onSubmit(text);
    setPhase({ name: 'result', result });
  };

  const askAgain = () => {
    setPhase({ name: 'ask' });
    requestAnimationFrame(() => inputRef.current?.select());
  };

  return (
    <motion.div
      ref={rootRef}
      role="dialog"
      aria-label="Ask Mimir"
      className={styles.popover}
      // Grows out of Mimir's avatar, next to the selection.
      style={{ transformOrigin: '26px 24px' }}
      initial={{ opacity: 0, scale: 0.6, x: -8 }}
      animate={{ opacity: 1, scale: 1, x: 0, transition: pop }}
      exit={{ opacity: 0, scale: 0.9, x: -4, transition: surface }}
    >
      <form className={styles.pill} onSubmit={submit}>
        <span role="img" aria-label="Mimir" className={styles.avatar}>
          <Icon name="noteLogoMark34" />
        </span>
        {/* The selection stays highlighted in the note; screen readers hear it here. */}
        <blockquote className={styles.quote}>{selection}</blockquote>
        <input
          ref={inputRef}
          className={styles.input}
          aria-label="Instruction for Mimir"
          placeholder="Ask Mimir…"
          value={instruction}
          maxLength={1000}
          disabled={phase.name === 'pending'}
          onChange={(event) => setInstruction(event.target.value)}
        />
        <motion.button type="submit" className={styles.send} aria-label="Send instruction" disabled={!instruction.trim() || phase.name === 'pending'} {...pressable}>
          <Icon name="noteArrowUp18" tone="current" />
        </motion.button>
      </form>

      <div className={styles.lowerSlot}>
        <AnimatePresence initial={false} mode="popLayout">
          {phase.name === 'pending' ? (
            <motion.section
              key="pending"
              className={styles.lower}
              aria-live="polite"
              aria-busy
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={swap}
            >
              <p className={cx('text-overline', styles.overline)}>Mimir is working on it</p>
              <div className={styles.shimmer} data-testid="ask-shimmer">
                <span />
                <span />
                <span />
              </div>
            </motion.section>
          ) : null}

          {phase.name === 'result' ? (
            <motion.section
              key="result"
              className={styles.lower}
              aria-live="polite"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={swap}
            >
              <ResultView result={phase.result} onAskAgain={askAgain} onDone={onClose} />
            </motion.section>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function ResultView({ result, onAskAgain, onDone }: { result: InstructResult; onAskAgain: () => void; onDone: () => void }) {
  if (result.kind === 'message') {
    return (
      <>
        <p className={cx('text-overline', styles.overline)}>{result.tone === 'error' ? 'Couldn’t apply' : 'No change'}</p>
        <p className={cx('text-body', styles.message)} role={result.tone === 'error' ? 'alert' : undefined}>
          {result.message}
        </p>
        <Actions note="Your note is unchanged" onAskAgain={onAskAgain} onDone={onDone} />
      </>
    );
  }

  const count = result.tasks.length;
  return (
    <>
      <p className={cx('text-overline', styles.overline)}>Applied change</p>
      {result.tasks.map((task) => (
        <div key={task.id} className={styles.task}>
          <Icon name="checkTodo" />
          <span className="text-body">{task.title}</span>
        </div>
      ))}
      <p className={cx(styles.summary)}>{summarizeChanges(result)}</p>
      <Actions
        note={count > 1 ? `Only these ${count} tasks change` : 'Only this task changes'}
        onAskAgain={onAskAgain}
        onDone={onDone}
      />
    </>
  );
}

function Actions({ note, onAskAgain, onDone }: { note: string; onAskAgain: () => void; onDone: () => void }) {
  return (
    <div className={styles.actions}>
      <span className={cx('text-caption', styles.actionsNote)}>{note}</span>
      <span className={styles.spacer} />
      <motion.button type="button" className={cx('text-body-strong', styles.secondary)} onClick={onAskAgain} {...pressable}>
        Ask again
      </motion.button>
      <motion.button type="button" className={cx('text-body-strong', styles.primary)} onClick={onDone} {...pressable}>
        Done
      </motion.button>
    </div>
  );
}
