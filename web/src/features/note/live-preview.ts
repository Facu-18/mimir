import { syntaxTree } from '@codemirror/language';
import { type EditorState, Prec, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';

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
 * lines holding the selection; inline markers (**, *, <u>, link brackets and address) are always hidden,
 * so formatted text reads finished while you write in it. The hidden inline markers are also returned
 * as `atomic` ranges: the caret steps over them as one unit. Only decorations change; the document stays the same Markdown text.
 */
export function buildLivePreview(
  state: EditorState,
  visible: readonly { from: number; to: number }[],
  classes: LivePreviewClasses,
  focused = true,
): DecorationSet {
  return buildPreview(state, visible, classes, focused).decorations;
}

function buildPreview(
  state: EditorState,
  visible: readonly { from: number; to: number }[],
  classes: LivePreviewClasses,
  focused: boolean,
): { decorations: DecorationSet; atomic: DecorationSet } {
  // Without focus nobody is editing, so every line reads as finished text.
  const active = focused ? activeLines(state) : new Set<number>();
  const isActive = (pos: number) => active.has(state.doc.lineAt(pos).number);
  const decorations: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const hide = Decoration.replace({});
  const lineClass = (from: number, to: number, className: string) => {
    const last = state.doc.lineAt(to).number;
    for (let line = state.doc.lineAt(from).number; line <= last; line += 1) {
      decorations.push(Decoration.line({ class: className }).range(state.doc.line(line).from));
    }
  };
  /** Hides a line marker and the single space that follows it, except on the lines holding the selection. */
  const hideMarker = (from: number, to: number, withSpace: boolean) => {
    if (isActive(from)) return;
    const end = withSpace && state.doc.sliceString(to, to + 1) === ' ' ? to + 1 : to;
    if (end > from) decorations.push(hide.range(from, end));
  };
  /** Hides an inline marker everywhere and makes it atomic, so the caret never lands inside it. */
  const hideInline = (from: number, to: number) => {
    if (to <= from) return;
    decorations.push(hide.range(from, to));
    atomic.push(hide.range(from, to));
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
          case 'EmphasisMark':
            hideInline(node.from, node.to);
            break;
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
            hideInline(open.from, open.to);
            // "](url)" goes with the closing bracket.
            hideInline(close.from, node.to);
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
        hideInline(start, start + 3);
        hideInline(end - 4, end);
      }
    }
  }
  return { decorations: Decoration.set(decorations, true), atomic: Decoration.set(atomic, true) };
}

/**
 * Backspace right after a hidden inline marker deletes the character before the marker, which is the
 * one the writer sees before the caret (the last letter of a bold word), and keeps the formatting.
 */
function deleteBeforeHiddenMarker(view: EditorView, atomic: DecorationSet | undefined): boolean {
  const { main, ranges } = view.state.selection;
  if (!atomic || ranges.length !== 1 || !main.empty) return false;
  const pos = main.head;
  let markerFrom = -1;
  atomic.between(Math.max(0, pos - 1), pos, (from, to) => {
    if (to === pos) markerFrom = from;
  });
  if (markerFrom <= 0) return false;
  view.dispatch({
    changes: { from: markerFrom - 1, to: markerFrom },
    selection: { anchor: markerFrom - 1 },
    userEvent: 'delete.backward',
    scrollIntoView: true,
  });
  return true;
}

/** The view plugin that keeps the live preview in step with the text, viewport and selection. */
export function livePreview(classes: LivePreviewClasses) {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      atomic: DecorationSet;

      constructor(view: EditorView) {
        ({ decorations: this.decorations, atomic: this.atomic } = buildPreview(view.state, view.visibleRanges, classes, view.hasFocus));
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          update.focusChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          ({ decorations: this.decorations, atomic: this.atomic } = buildPreview(
            update.state,
            update.view.visibleRanges,
            classes,
            update.view.hasFocus,
          ));
        }
      }
    },
    {
      decorations: (value) => value.decorations,
      provide: (self) => EditorView.atomicRanges.of((view) => view.plugin(self)?.atomic ?? Decoration.none),
    },
  );
  return [
    plugin,
    Prec.high(keymap.of([{ key: 'Backspace', run: (view) => deleteBeforeHiddenMarker(view, view.plugin(plugin)?.atomic) }])),
  ];
}
