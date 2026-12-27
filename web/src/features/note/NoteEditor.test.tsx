import { fireEvent, render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveShortcut } from '@/features/shell/shortcuts';
import { PREFERENCES_STORAGE_KEY } from '@/lib/preferences';
import { NoteEditor, type NoteSelection } from './NoteEditor';
import { noteSelection, noteText, noteTextbox, renderedLines, selectInNote, typeInNote } from './note-editor-testing';

function Harness({
  initial,
  autocorrect = true,
  onSelectText = () => undefined,
}: {
  initial: string;
  autocorrect?: boolean;
  onSelectText?: (selection: NoteSelection) => void;
}) {
  const [content, setContent] = useState(initial);
  return (
    <MotionConfig transition={{ duration: 0 }} reducedMotion="always">
      <NoteEditor
        emoji="📝"
        title="Notes"
        titlePlaceholder="Notes"
        onRename={() => undefined}
        projectName="Suite Operaciones"
        dateLabel="Thursday, Nov 19"
        taskCount={0}
        editedTime="10:42"
        content={content}
        onChange={setContent}
        onBlur={() => undefined}
        excerpts={[]}
        askSelection={null}
        onSelectText={onSelectText}
        popover={null}
        autocorrect={autocorrect}
      />
      {/* What the parent stores, as `onChange` reported it. */}
      <output data-testid="stored">{content}</output>
    </MotionConfig>
  );
}

function setup(initial: string, options: { autocorrect?: boolean; onSelectText?: (selection: NoteSelection) => void } = {}) {
  render(<Harness initial={initial} {...options} />);
  return noteTextbox();
}

const stored = () => screen.getByTestId('stored').textContent;

afterEach(() => window.localStorage.clear());

describe('NoteEditor formatting toolbar', () => {
  it('names every control and announces the shortcuts', () => {
    setup('');
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' });
    expect(toolbar).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Text style' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-keyshortcuts', 'Control+B Meta+B');
    expect(screen.getByRole('button', { name: 'Italic' })).toHaveAttribute('aria-keyshortcuts', 'Control+I Meta+I');
    expect(screen.getByRole('button', { name: 'Bulleted list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Numbered list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Underline' })).toHaveAttribute('aria-keyshortcuts', 'Control+U Meta+U');
    expect(screen.getByRole('button', { name: 'Link' })).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Writing focus' })).toBeInTheDocument();
  });

  it('Underline wraps the selection in <u> tags, in the stored value too', async () => {
    setup('Hola mundo');
    selectInNote(5, 10);
    await userEvent.click(screen.getByRole('button', { name: 'Underline' }));
    expect(noteText()).toBe('Hola <u>mundo</u>');
    expect(stored()).toBe('Hola <u>mundo</u>');
    expect(noteSelection()).toEqual([8, 13]);
  });

  it('Link wraps the selection as [text](https://) with the caret inside the parentheses', async () => {
    setup('Ver el sitio');
    selectInNote(7, 12);
    await userEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect(noteText()).toBe('Ver el [sitio](https://)');
    expect(stored()).toBe('Ver el [sitio](https://)');
    expect(noteSelection()).toEqual([23, 23]);
  });

  it('Undo reverts the last edit', async () => {
    setup('Hola mundo');
    selectInNote(5, 10);
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(noteText()).toBe('Hola **mundo**');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(noteText()).toBe('Hola mundo');
    expect(stored()).toBe('Hola mundo');
  });

  it('Bold wraps the selection in ** markers, in the stored value too', async () => {
    setup('Hola mundo');
    selectInNote(5, 10);
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(noteText()).toBe('Hola **mundo**');
    expect(stored()).toBe('Hola **mundo**');
    expect(noteSelection()).toEqual([7, 12]);
  });

  it('Bold is one undo step', async () => {
    const editor = setup('Hola mundo');
    selectInNote(5, 10);
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
    expect(noteText()).toBe('Hola mundo');
    expect(stored()).toBe('Hola mundo');
  });

  it('Italic inserts markers at the caret', async () => {
    setup('Hola ');
    selectInNote(5);
    await userEvent.click(screen.getByRole('button', { name: 'Italic' }));
    expect(noteText()).toBe('Hola **');
    expect(noteSelection()[0]).toBe(6);
  });

  it('Bulleted list toggles the line prefix on and off', async () => {
    setup('Comprar pan');
    selectInNote(3);
    await userEvent.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(noteText()).toBe('- Comprar pan');
    await userEvent.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(noteText()).toBe('Comprar pan');
  });

  it('Numbered list and Quote set their prefixes', async () => {
    setup('Uno');
    selectInNote(0);
    await userEvent.click(screen.getByRole('button', { name: 'Numbered list' }));
    expect(noteText()).toBe('1. Uno');
    await userEvent.click(screen.getByRole('button', { name: 'Quote' }));
    expect(noteText()).toBe('> Uno');
  });

  it('Text style sets the current line to a title with "# "', async () => {
    const editor = setup('Plan\nResto');
    selectInNote(2);
    fireEvent.mouseUp(editor);
    await userEvent.click(screen.getByRole('button', { name: 'Text style' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Title' }));
    expect(noteText()).toBe('# Plan\nResto');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Text style' })).toHaveTextContent('Title'));
  });
});

describe('NoteEditor shortcuts', () => {
  it('Ctrl+B and Meta+B bold, Ctrl+I italic', () => {
    const editor = setup('uno dos');
    selectInNote(0, 3);
    fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
    expect(noteText()).toBe('**uno** dos');

    selectInNote(8, 11);
    fireEvent.keyDown(editor, { key: 'i', ctrlKey: true });
    expect(noteText()).toBe('**uno** *dos*');

    selectInNote(0);
    fireEvent.keyDown(editor, { key: 'B', metaKey: true });
    expect(noteText()).toBe('******uno** *dos*');
  });

  it('Ctrl+U underlines and Meta+K inserts a link', () => {
    const editor = setup('uno dos');
    selectInNote(0, 3);
    expect(fireEvent.keyDown(editor, { key: 'u', ctrlKey: true })).toBe(false);
    expect(noteText()).toBe('<u>uno</u> dos');

    selectInNote(11, 14);
    expect(fireEvent.keyDown(editor, { key: 'K', metaKey: true })).toBe(false);
    expect(noteText()).toBe('<u>uno</u> [dos](https://)');
  });

  it('Ctrl+S never opens the browser save dialog', () => {
    const editor = setup('uno');
    expect(fireEvent.keyDown(editor, { key: 's', ctrlKey: true })).toBe(false);
    expect(noteText()).toBe('uno');
  });
});

describe('NoteEditor Enter on markup', () => {
  it('leaves a quote or list when Enter is pressed on a line with only its marker', () => {
    for (const [text, expected] of [
      ['> cita\n> ', '> cita\n'],
      ['> cita\n>', '> cita\n'],
      ['- uno\n- ', '- uno\n'],
      ['1. uno\n2. ', '1. uno\n'],
    ] as const) {
      const editor = setup(text);
      selectInNote(text.length);
      fireEvent.keyDown(editor, { key: 'Enter' });
      expect(noteText()).toBe(expected);
      cleanup();
    }
  });

  it('still continues a quote after a line with text', () => {
    const editor = setup('> cita');
    selectInNote(6);
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(noteText()).toBe('> cita\n> ');
  });
});

describe('NoteEditor live preview', () => {
  it('hides bold markers wherever the caret is, even inside the bold text', () => {
    const editor = setup('**negrita** al inicio\nsegunda línea');
    selectInNote(25);
    const [first] = renderedLines(editor);
    expect(first).toHaveTextContent(/^negrita al inicio$/);
    expect(first?.querySelector('.strong')).toHaveTextContent('negrita');

    selectInNote(4);
    expect(renderedLines(editor)[0]).toHaveTextContent(/^negrita al inicio$/);
    // The text itself never changed.
    expect(noteText()).toBe('**negrita** al inicio\nsegunda línea');
  });

  it('hides every marker, even on the caret line, while the note does not have focus', async () => {
    const editor = setup('# Plan\ntexto');
    const view = selectInNote(2);
    expect(renderedLines(editor)[0]).toHaveTextContent(/^# Plan$/);

    view.contentDOM.blur();
    fireEvent.blur(view.contentDOM);
    // CodeMirror reports focus changes asynchronously.
    await waitFor(() => expect(renderedLines(editor)[0]).toHaveTextContent(/^Plan$/));
  });

  it('shows italic as emphasis without its markers', () => {
    const editor = setup('un *poco* de énfasis\nfin');
    selectInNote(22);
    const [first] = renderedLines(editor);
    expect(first).toHaveTextContent(/^un poco de énfasis$/);
    expect(first?.querySelector('.emphasis')).toHaveTextContent('poco');
  });

  it('renders headings with the heading class and without "#"', () => {
    const editor = setup('# Plan\n## Detalle\ntexto');
    selectInNote(18);
    const [title, heading] = renderedLines(editor);
    expect(title).toHaveClass('heading', 'heading1');
    expect(title).toHaveTextContent(/^Plan$/);
    expect(heading).toHaveClass('heading', 'heading2');
    expect(heading).toHaveTextContent(/^Detalle$/);
  });

  it('styles quotes and draws bullets for list markers off the caret line', () => {
    const editor = setup('> una cita\n- uno\n1. dos\nfin');
    selectInNote(25);
    const [quote, bullet, numbered] = renderedLines(editor);
    expect(quote).toHaveClass('quote');
    expect(quote).toHaveTextContent(/^una cita$/);
    expect(bullet).toHaveTextContent(/^• uno$/);
    expect(numbered).toHaveTextContent(/^1\. dos$/);
    expect(numbered?.querySelector('.listMark')).toHaveTextContent('1.');

    selectInNote(12);
    expect(renderedLines(editor)[1]).toHaveTextContent(/^- uno$/);
  });
});

describe('NoteEditor live preview of underline and links', () => {
  it('keeps every inline marker hidden on the caret line, wherever the caret is', () => {
    const text = 'Uno **negrita** dos <u>sub</u> tres *it* cuatro [sitio](https://x.y) fin';
    const editor = setup(text);
    for (const caret of [text.length, text.indexOf('negrita') + 2, text.indexOf('sub') + 1, text.indexOf('sitio') + 2]) {
      selectInNote(caret);
      expect(renderedLines(editor)[0]).toHaveTextContent(/^Uno negrita dos sub tres it cuatro sitio fin$/);
    }
    expect(noteText()).toBe(text);
  });

  it('Backspace right after formatted text deletes its last letter, not a hidden marker', () => {
    const editor = setup('Hola **mundo** y <u>sub</u>');
    selectInNote('Hola **mundo**'.length);
    fireEvent.keyDown(editor, { key: 'Backspace' });
    expect(noteText()).toBe('Hola **mund** y <u>sub</u>');

    selectInNote('Hola **mund** y <u>sub</u>'.length);
    fireEvent.keyDown(editor, { key: 'Backspace' });
    expect(noteText()).toBe('Hola **mund** y <u>su</u>');
  });

  it('underlines <u> text and hides its tags off the caret line', () => {
    const editor = setup('<u>subrayado</u> aquí\nfin');
    selectInNote(23);
    const [first] = renderedLines(editor);
    expect(first).toHaveTextContent(/^subrayado aquí$/);
    expect(first?.querySelector('.underline')).toHaveTextContent('subrayado');

    selectInNote(6);
    expect(renderedLines(editor)[0]).toHaveTextContent(/^subrayado aquí$/);
    expect(noteText()).toBe('<u>subrayado</u> aquí\nfin');
  });

  it('styles a link and hides its brackets and address off the caret line', () => {
    const editor = setup('Ver [el sitio](https://mimir.app) hoy\nfin');
    selectInNote(40);
    const [first] = renderedLines(editor);
    expect(first).toHaveTextContent(/^Ver el sitio hoy$/);
    expect(first?.querySelector('.link')).toHaveTextContent('el sitio');

    selectInNote(7);
    expect(renderedLines(editor)[0]).toHaveTextContent(/^Ver el sitio hoy$/);
  });
});

describe('NoteEditor writing focus', () => {
  it('opens a full-window focus view of the same note with the eye button', async () => {
    setup('Hola mundo');
    expect(screen.queryByRole('dialog', { name: 'Writing focus' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Writing focus' }));

    const focus = screen.getByRole('dialog', { name: 'Writing focus' });
    expect(focus).toHaveTextContent('Suite Operaciones');
    expect(screen.getByRole('button', { name: 'Exit focus' })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeInTheDocument();
    // The same editor keeps working: formatting from the floating bar reaches the stored value.
    selectInNote(5, 10);
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(stored()).toBe('Hola **mundo**');

    await userEvent.click(screen.getByRole('button', { name: 'Exit focus' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Writing focus' })).not.toBeInTheDocument());
    expect(noteText()).toBe('Hola **mundo**');
  });

  it('Esc exits focus mode without reaching the global shortcuts', async () => {
    const reached = vi.fn();
    const onKey = (event: KeyboardEvent) => reached(resolveShortcut(event));
    window.addEventListener('keydown', onKey);
    try {
      setup('Hola');
      await userEvent.click(screen.getByRole('button', { name: 'Writing focus' }));
      selectInNote(2);
      fireEvent.keyDown(noteTextbox(), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Writing focus' })).not.toBeInTheDocument());
      expect(reached).toHaveBeenCalledTimes(1);
      expect(reached).toHaveBeenCalledWith(null);
      expect(noteText()).toBe('Hola');
    } finally {
      window.removeEventListener('keydown', onKey);
    }
  });

  it('switches the theme from the focus view', async () => {
    setup('Hola');
    await userEvent.click(screen.getByRole('button', { name: 'Writing focus' }));
    const appearance = screen.getByRole('radiogroup', { name: 'Appearance' });
    await userEvent.click(within(appearance).getByRole('radio', { name: 'Light' }));
    expect(within(appearance).getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}')).toMatchObject({ theme: 'light' });

    await userEvent.click(within(appearance).getByRole('radio', { name: 'Dark' }));
    expect(JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}')).toMatchObject({ theme: 'dark' });
  });
});

describe('NoteEditor Ask Mimir selection', () => {
  it('reports the selected text and its offset in the note after a pointer selection', async () => {
    const onSelectText = vi.fn();
    const editor = setup('Hola **mundo** y más', { onSelectText });
    selectInNote(7, 12);
    fireEvent.mouseUp(editor);
    await waitFor(() => expect(onSelectText).toHaveBeenCalledWith({ start: 7, end: 12, text: 'mundo' }));
  });

  it('ignores a selection of only spaces', async () => {
    const onSelectText = vi.fn();
    const editor = setup('Hola   mundo', { onSelectText });
    selectInNote(4, 7);
    fireEvent.mouseUp(editor);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(onSelectText).not.toHaveBeenCalled();
  });
});

describe('NoteEditor autocorrect', () => {
  it('capitalizes a sentence and removes a space before punctuation as you type', async () => {
    setup('');
    await typeInNote('hola ,');
    await waitFor(() => expect(noteText()).toBe('Hola,'));
    expect(stored()).toBe('Hola,');
  });

  it('collapses a double space', async () => {
    setup('Hola');
    await typeInNote('  ');
    await waitFor(() => expect(noteText()).toBe('Hola '));
  });

  it('Ctrl+Z undoes only the autocorrection', async () => {
    const editor = setup('');
    await typeInNote('hola ');
    await waitFor(() => expect(noteText()).toBe('Hola '));

    fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
    expect(noteText()).toBe('hola ');
    expect(stored()).toBe('hola ');
  });

  it('is spellchecked in Spanish', () => {
    const editor = setup('');
    expect(editor).toHaveAttribute('lang', 'es');
    expect(editor).toHaveAttribute('spellcheck', 'true');
  });

  it('does nothing when turned off', async () => {
    setup('', { autocorrect: false });
    await typeInNote('hola  ,');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(noteText()).toBe('hola  ,');
  });
});
