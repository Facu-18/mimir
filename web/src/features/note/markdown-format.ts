/**
 * Markdown formatting for the plain-text note (S1): the toolbar and its shortcuts write Markdown
 * markers into the text, so the save contract and the AI pipeline see plain text as before.
 *
 * Every function is pure: it returns one `TextEdit` that the editor applies as a single undoable
 * insertion, with the selection to restore afterwards.
 */

/** Replace `value.slice(from, to)` with `insert`, then select `selectionStart..selectionEnd` of the result. */
export interface TextEdit {
  from: number;
  to: number;
  insert: string;
  selectionStart: number;
  selectionEnd: number;
}

export type InlineFormat = 'bold' | 'italic';
export type BlockFormat = 'bullet' | 'numbered' | 'quote';
export type TextStyle = 'body' | 'title' | 'heading';

const INLINE_MARKERS: Record<InlineFormat, string> = { bold: '**', italic: '*' };
const STYLE_PREFIXES: Record<TextStyle, string> = { body: '', title: '# ', heading: '## ' };
/** One block prefix per line: a heading, a list marker, or a quote. */
const BLOCK_PREFIX = /^(?:#{1,6} |[-*+] |\d+[.)] |> )/;
const BLOCK_TESTS: Record<BlockFormat, RegExp> = { bullet: /^[-*+] /, numbered: /^\d+[.)] /, quote: /^> / };

export function applyTextEdit(value: string, edit: TextEdit): { text: string; selectionStart: number; selectionEnd: number } {
  return {
    text: value.slice(0, edit.from) + edit.insert + value.slice(edit.to),
    selectionStart: edit.selectionStart,
    selectionEnd: edit.selectionEnd,
  };
}

const countRun = (text: string, char: string, fromEnd: boolean) => {
  let count = 0;
  while (count < text.length && text[fromEnd ? text.length - 1 - count : count] === char) count += 1;
  return count;
};

/**
 * Wraps the selection in `**` (bold) or `*` (italic), or unwraps it when the markers already
 * surround it. With no selection, inserts the pair and leaves the caret between them.
 */
export function toggleInline(value: string, start: number, end: number, format: InlineFormat): TextEdit {
  const marker = INLINE_MARKERS[format];
  const selected = value.slice(start, end);
  // Asterisks right around the selection: 2 means bold, 1 italic, 3 both.
  const before = countRun(value.slice(Math.max(0, start - 3), start), '*', true);
  const after = countRun(value.slice(end, end + 3), '*', false);
  const wrapped = format === 'bold' ? before >= 2 && after >= 2 : before % 2 === 1 && after % 2 === 1;

  if (wrapped) {
    const from = start - marker.length;
    return { from, to: end + marker.length, insert: selected, selectionStart: from, selectionEnd: from + selected.length };
  }
  const from = start + marker.length;
  return { from: start, to: end, insert: `${marker}${selected}${marker}`, selectionStart: from, selectionEnd: from + selected.length };
}

interface LineBlock {
  from: number;
  to: number;
  lines: string[];
}

function linesAround(value: string, start: number, end: number): LineBlock {
  const from = value.lastIndexOf('\n', start - 1) + 1;
  const lastBreak = value.indexOf('\n', end);
  const to = lastBreak === -1 ? value.length : lastBreak;
  return { from, to, lines: value.slice(from, to).split('\n') };
}

/**
 * Rewrites every line the selection touches with `rewrite`. A caret moves with its line's text
 * (never into the new prefix); a selection grows to cover the rewritten lines.
 */
function rewriteLines(value: string, start: number, end: number, rewrite: (line: string, index: number) => string): TextEdit {
  const block = linesAround(value, start, end);
  const rewritten = block.lines.map((line, index) => rewrite(line, index));
  const insert = rewritten.join('\n');
  if (start !== end) {
    return { ...block, insert, selectionStart: block.from, selectionEnd: block.from + insert.length };
  }
  const line = block.lines[0] ?? '';
  const next = rewritten[0] ?? '';
  const oldPrefix = line.length - stripPrefix(line).length;
  const newPrefix = next.length - stripPrefix(next).length;
  const offset = Math.max(0, start - block.from - oldPrefix);
  const caret = block.from + newPrefix + offset;
  return { ...block, insert, selectionStart: caret, selectionEnd: caret };
}

const stripPrefix = (line: string) => line.replace(BLOCK_PREFIX, '');

/**
 * Toggles a bulleted list (`- `), numbered list (`1. `, `2. `, ...) or quote (`> `) on the lines
 * the selection touches: removed when every line has it, otherwise set on each line, replacing
 * any other block prefix.
 */
export function toggleBlock(value: string, start: number, end: number, format: BlockFormat): TextEdit {
  const { lines } = linesAround(value, start, end);
  const test = BLOCK_TESTS[format];
  const allSet = lines.every((line) => test.test(line));
  return rewriteLines(value, start, end, (line, index) => {
    const text = stripPrefix(line);
    if (allSet) return text;
    const prefix = format === 'bullet' ? '- ' : format === 'numbered' ? `${index + 1}. ` : '> ';
    return prefix + text;
  });
}

/** Sets the text style of the lines the selection touches: a title (`# `), a heading (`## `), or body text. */
export function setTextStyle(value: string, start: number, end: number, style: TextStyle): TextEdit {
  return rewriteLines(value, start, end, (line) => STYLE_PREFIXES[style] + stripPrefix(line));
}

/** The text style of the line under `caret`. */
export function lineStyleAt(value: string, caret: number): TextStyle {
  const from = value.lastIndexOf('\n', caret - 1) + 1;
  const line = value.slice(from, from + 3);
  if (line.startsWith('## ')) return 'heading';
  if (line.startsWith('# ')) return 'title';
  return 'body';
}
