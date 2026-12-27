/**
 * A deliberately mild autocorrect for the note (S4). Right after a space or a punctuation mark is
 * typed, it proposes at most one small replacement:
 *
 * - remove a space before `, . ; : ! ?` ("hola ," → "hola,");
 * - collapse a double space between words into one (indentation at a line start stays);
 * - capitalize the first word of a sentence: at the note or line start, after a list, quote or
 *   heading marker, or after `. ! ?` and a space. Only a word that starts with a lowercase letter;
 *   never a URL-ish token, and never after an abbreviation ("p.ej.") or an ellipsis.
 *
 * Pure: the editor applies the replacement as one undoable edit.
 */

/** Replace `text.slice(start, end)` with `text`. */
export interface Correction {
  start: number;
  end: number;
  text: string;
}

const PUNCTUATION = ',.;:!?';
/** A word, maybe followed by the punctuation that ended it. URL-ish tokens (`/ @ :` or inner dots) fail it. */
const WORD = /^\p{Ll}[\p{L}\p{M}'’-]*[,.;:!?]*$/u;
/** What may stand between a line start and its first word. */
const LINE_MARKER = /^\s*(?:(?:[-*+]|\d+[.)]|>|#{1,6})\s+)?$/;
const isSpace = (char: string | undefined) => char === ' ' || char === '\t';

/** The correction for the character just typed before `caret`, or null. */
export function autocorrect(text: string, caret: number): Correction | null {
  const typed = text[caret - 1];
  if (typed === undefined) return null;
  const typedPunctuation = PUNCTUATION.includes(typed);
  if (!isSpace(typed) && !typedPunctuation) return null;

  const before = text[caret - 2];
  const beforeThat = text[caret - 3];
  const followsWord = beforeThat !== undefined && !/\s/.test(beforeThat);

  if (typedPunctuation && before === ' ' && followsWord) return { start: caret - 2, end: caret, text: typed };
  if (isSpace(typed) && before === ' ' && followsWord) return { start: caret - 2, end: caret, text: ' ' };

  return capitalize(text, caret - 1);
}

/** Capitalizes the word that ends at `end` when it starts a sentence. */
function capitalize(text: string, end: number): Correction | null {
  let start = end;
  while (start > 0 && !/\s/.test(text[start - 1] ?? '')) start -= 1;
  const word = text.slice(start, end);
  if (!WORD.test(word) || !startsSentence(text, start)) return null;

  const first = word[0] ?? '';
  const upper = first.toLocaleUpperCase('es');
  return upper === first ? null : { start, end: start + first.length, text: upper };
}

function startsSentence(text: string, start: number): boolean {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const linePrefix = text.slice(lineStart, start);
  if (LINE_MARKER.test(linePrefix)) return true;

  // `. ! ?` and a space, unless the previous token is an abbreviation, a URL, or an ellipsis.
  const match = /(\S+)\s+$/.exec(linePrefix);
  const previous = match?.[1];
  if (!previous || !/[.!?]$/.test(previous)) return false;
  if (previous.endsWith('..')) return false;
  return !/\S\.\S/.test(previous);
}

/** Applies a correction and moves a caret that sat at the end of the replaced range. */
export function applyCorrection(text: string, correction: Correction): { text: string; caret: number } {
  return {
    text: text.slice(0, correction.start) + correction.text + text.slice(correction.end),
    caret: correction.start + correction.text.length,
  };
}
