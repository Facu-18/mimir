import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';

/** CSS classes the live preview puts on the note; the editor passes its CSS Module classes. */
export interface LivePreviewClasses {
  heading1: string;
  heading2: string;
  heading: string;
  strong: string;
  emphasis: string;
  quote: string;
  listMark: string;
  bullet: string;
  /** `<u>…</u>` text (S1: the toolbar's underline). */
  underline: string;
  /** The text of a `[text](url)` link. */
  link: string;
}

/** An underline written as HTML tags, the only HTML the toolbar writes. */
const UNDERLINE = /<u>(.+?)<\/u>/g;

/** The `•` drawn in place of a `-`, `*` or `+` list marker on a line the caret is not on. */
class BulletWidget extends WidgetType {
  constructor(private readonly className: string) {
    super();
  }

  eq(other: BulletWidget): boolean {
    return other.className === this.className;
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = this.className;
    span.textContent = '•';
    return span;
  }
}

/** Line numbers touched by any selection range: their Markdown markers stay visible. */
function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number;
    const last = state.doc.lineAt(range.to).number;
    for (let line = first; line <= last; line += 1) lines.add(line);
  }
  return lines;
}

const HEADING = /^ATXHeading(\d)$/;

/**
 * Builds the live preview of the Markdown note (S1): headings, bold, italic, underline, links, quotes and lists are
 * styled from the syntax tree. While the editor has focus, line markers (#, >, list marks) show on the
 * lines holding the selection, and inline markers (**, *, <u>, link brackets) show only for the span
 * the selection touches, so the rest of a long paragraph keeps reading formatted. Only decorations change; the document stays the same Markdown text.
 */
export function buildLivePreview(
  state: EditorState,
  visible: readonly { from: number; to: number }[],
  classes: LivePreviewClasses,
  focused = true,
): DecorationSet {
  // Without focus nobody is editing, so every line reads as finished text.
  const active = focused ? activeLines(state) : new Set<number>();
  const isActive = (pos: number) => active.has(state.doc.lineAt(pos).number);
  /** Whether any selection range touches [from, to], ends included (a caret right after a span counts). */
  const touches = (from: number, to: number) =>
    focused && state.selection.ranges.some((range) => range.from <= to && range.to >= from);
  const decorations: Range<Decoration>[] = [];
  const hide = Decoration.replace({});
  const lineClass = (from: number, to: number, className: string) => {
    const last = state.doc.lineAt(to).number;
    for (let line = state.doc.lineAt(from).number; line <= last; line += 1) {
      decorations.push(Decoration.line({ class: className }).range(state.doc.line(line).from));
    }
  };
  /**
   * Hides a marker and the single space that follows it, so the text starts where the marker was.
   * `revealed` says whether the marker should stay visible; it defaults to the line rule.
   */
  const hideMarker = (from: number, to: number, withSpace: boolean, revealed = isActive(from)) => {
    if (revealed) return;
    const end = withSpace && state.doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
    if (end > from) decorations.push(hide.range(from, end));
  };

  for (const { from, to } of visible) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const heading = HEADING.exec(node.name);
        if (heading) {
          const level = Number(heading[1]);
          const levelClass = level === 1 ? classes.heading1 : classes.heading2;
          lineClass(node.from, node.to, `${classes.heading} ${levelClass}`);
          return;
        }
        switch (node.name) {
          case 'HeaderMark':
            hideMarker(node.from, node.to, true);
            break;
          case 'StrongEmphasis':
            decorations.push(Decoration.mark({ class: classes.strong }).range(node.from, node.to));
            break;
          case 'Emphasis':
            decorations.push(Decoration.mark({ class: classes.emphasis }).range(node.from, node.to));
            break;
          case 'EmphasisMark': {
            const span = node.node.parent ?? node.node;
            hideMarker(node.from, node.to, false, touches(span.from, span.to));
            break;
          }
          case 'Blockquote':
            lineClass(node.from, node.to, classes.quote);
            break;
          case 'QuoteMark':
            hideMarker(node.from, node.to, true);
            break;
          case 'Link': {
            const marks = node.node.getChildren('LinkMark');
            const open = marks[0];
            const close = marks[1];
            if (!open || !close || state.doc.sliceString(open.from, open.to) !== '[') break;
            if (close.from > open.to) decorations.push(Decoration.mark({ class: classes.link }).range(open.to, close.from));
            const revealed = touches(node.from, node.to);
            hideMarker(open.from, open.to, false, revealed);
            // "](url)" goes with the closing bracket.
            hideMarker(close.from, node.to, false, revealed);
            break;
          }
          case 'ListMark': {
            const marker = state.doc.sliceString(node.from, node.to);
            if (/^[-*+]$/.test(marker) && !isActive(node.from)) {
              decorations.push(Decoration.replace({ widget: new BulletWidget(classes.bullet) }).range(node.from, node.to));
            } else {
              decorations.push(Decoration.mark({ class: classes.listMark }).range(node.from, node.to));
            }
            break;
          }
          default:
            break;
        }
      },
    });
  }

  // <u>…</u>: Markdown parses the tags as inline HTML, so they are found on each visible line.
  for (const { from, to } of visible) {
    const first = state.doc.lineAt(from).number;
    const last = state.doc.lineAt(to).number;
    for (let number = first; number <= last; number += 1) {
      const line = state.doc.line(number);
      for (const match of line.text.matchAll(UNDERLINE)) {
        const start = line.from + (match.index ?? 0);
        const end = start + match[0].length;
        decorations.push(Decoration.mark({ class: classes.underline }).range(start + 3, end - 4));
        const revealed = touches(start, end);
        hideMarker(start, start + 3, false, revealed);
        hideMarker(end - 4, end, false, revealed);
      }
    }
  }
  return Decoration.set(decorations, true);
}

/** The view plugin that keeps the live preview in step with the text, viewport and selection. */
export function livePreview(classes: LivePreviewClasses) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildLivePreview(view.state, view.visibleRanges, classes, view.hasFocus);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          update.focusChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.decorations = buildLivePreview(update.state, update.view.visibleRanges, classes, update.view.hasFocus);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
