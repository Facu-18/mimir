import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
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
  it('hides bold markers on a line without the caret and shows them on the caret line', () => {
    const editor = setup('**negrita** al inicio\nsegunda línea');
    selectInNote(25);
    const [first] = renderedLines(editor);
    expect(first).toHaveTextContent(/^negrita al inicio$/);
    expect(first?.querySelector('.strong')).toHaveTextContent('negrita');

    selectInNote(3);
    expect(renderedLines(editor)[0]).toHaveTextContent(/^\*\*negrita\*\* al inicio$/);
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
