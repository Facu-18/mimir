import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { NoteEditor } from './NoteEditor';

function Harness({ initial, autocorrect = true }: { initial: string; autocorrect?: boolean }) {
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
        onSelectText={() => undefined}
        popover={null}
        autocorrect={autocorrect}
      />
    </MotionConfig>
  );
}

function setup(initial: string, options: { autocorrect?: boolean } = {}) {
  render(<Harness initial={initial} {...options} />);
  return screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement;
}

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

  it('Bold wraps the selection in ** markers', async () => {
    const editor = setup('Hola mundo');
    editor.setSelectionRange(5, 10);
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    expect(editor.value).toBe('Hola **mundo**');
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([7, 12]);
  });

  it('Italic inserts markers at the caret', async () => {
    const editor = setup('Hola ');
    editor.setSelectionRange(5, 5);
    await userEvent.click(screen.getByRole('button', { name: 'Italic' }));
    expect(editor.value).toBe('Hola **');
    expect(editor.selectionStart).toBe(6);
  });

  it('Bulleted list toggles the line prefix on and off', async () => {
    const editor = setup('Comprar pan');
    editor.setSelectionRange(3, 3);
    await userEvent.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(editor.value).toBe('- Comprar pan');
    await userEvent.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(editor.value).toBe('Comprar pan');
  });

  it('Numbered list and Quote set their prefixes', async () => {
    const editor = setup('Uno');
    editor.setSelectionRange(0, 0);
    await userEvent.click(screen.getByRole('button', { name: 'Numbered list' }));
    expect(editor.value).toBe('1. Uno');
    await userEvent.click(screen.getByRole('button', { name: 'Quote' }));
    expect(editor.value).toBe('> Uno');
  });

  it('Text style sets the current line to a title with "# "', async () => {
    const editor = setup('Plan\nResto');
    editor.setSelectionRange(2, 2);
    fireEvent.mouseUp(editor);
    await userEvent.click(screen.getByRole('button', { name: 'Text style' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Title' }));
    expect(editor.value).toBe('# Plan\nResto');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Text style' })).toHaveTextContent('Title'));
  });
});

describe('NoteEditor shortcuts', () => {
  it('Ctrl+B and Meta+B bold, Ctrl+I italic', () => {
    const editor = setup('uno dos');
    editor.setSelectionRange(0, 3);
    fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
    expect(editor.value).toBe('**uno** dos');

    editor.setSelectionRange(8, 11);
    fireEvent.keyDown(editor, { key: 'i', ctrlKey: true });
    expect(editor.value).toBe('**uno** *dos*');

    editor.setSelectionRange(0, 0);
    fireEvent.keyDown(editor, { key: 'B', metaKey: true });
    expect(editor.value).toBe('******uno** *dos*');
  });
});

describe('NoteEditor autocorrect', () => {
  it('capitalizes a sentence and removes a space before punctuation as you type', async () => {
    const editor = setup('');
    await userEvent.type(editor, 'hola ,');
    await waitFor(() => expect(editor.value).toBe('Hola,'));
  });

  it('collapses a double space', async () => {
    const editor = setup('Hola');
    await userEvent.type(editor, '  ');
    await waitFor(() => expect(editor.value).toBe('Hola '));
  });

  it('is spellchecked in Spanish', () => {
    const editor = setup('');
    expect(editor).toHaveAttribute('lang', 'es');
    expect(editor).toHaveAttribute('spellcheck', 'true');
  });

  it('does nothing when turned off', async () => {
    const editor = setup('', { autocorrect: false });
    await userEvent.type(editor, 'hola  ,');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(editor.value).toBe('hola  ,');
  });
});
