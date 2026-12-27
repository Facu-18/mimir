import { describe, expect, it } from 'vitest';
import { type TextEdit, applyTextEdit, insertLink, lineStyleAt, setTextStyle, toggleBlock, toggleInline } from './markdown-format';

/** Applies an edit and marks the resulting selection with [ and ]. */
function show(value: string, edit: TextEdit): string {
  const { text, selectionStart, selectionEnd } = applyTextEdit(value, edit);
  return `${text.slice(0, selectionStart)}[${text.slice(selectionStart, selectionEnd)}]${text.slice(selectionEnd)}`;
}

describe('toggleInline', () => {
  it('wraps the selection in bold markers and keeps it selected', () => {
    expect(show('Hola mundo', toggleInline('Hola mundo', 5, 10, 'bold'))).toBe('Hola **[mundo]**');
  });

  it('inserts a pair of markers at the caret and puts the caret between them', () => {
    expect(show('Hola ', toggleInline('Hola ', 5, 5, 'italic'))).toBe('Hola *[]*');
  });

  it('unwraps a selection that is already bold', () => {
    expect(show('Hola **mundo**', toggleInline('Hola **mundo**', 7, 12, 'bold'))).toBe('Hola [mundo]');
  });

  it('does not take bold markers for italic ones', () => {
    expect(show('**mundo**', toggleInline('**mundo**', 2, 7, 'italic'))).toBe('***[mundo]***');
  });

  it('unwraps italic inside bold+italic', () => {
    expect(show('***mundo***', toggleInline('***mundo***', 3, 8, 'italic'))).toBe('**[mundo]**');
  });
});

describe('toggleInline underline', () => {
  it('wraps the selection in <u> tags and keeps it selected', () => {
    expect(show('Hola mundo', toggleInline('Hola mundo', 5, 10, 'underline'))).toBe('Hola <u>[mundo]</u>');
  });

  it('inserts an empty pair at the caret and puts the caret between the tags', () => {
    expect(show('Hola ', toggleInline('Hola ', 5, 5, 'underline'))).toBe('Hola <u>[]</u>');
  });

  it('unwraps a selection that is already underlined', () => {
    expect(show('Hola <u>mundo</u>', toggleInline('Hola <u>mundo</u>', 8, 13, 'underline'))).toBe('Hola [mundo]');
  });

  it('unwraps when the selection includes the tags', () => {
    expect(show('Hola <u>mundo</u>', toggleInline('Hola <u>mundo</u>', 5, 17, 'underline'))).toBe('Hola [mundo]');
  });
});

describe('insertLink', () => {
  it('wraps the selection as a Markdown link and puts the caret inside the parentheses', () => {
    expect(show('Ver el sitio', insertLink('Ver el sitio', 7, 12))).toBe('Ver el [sitio](https://[])');
  });

  it('inserts an empty link at the caret', () => {
    expect(show('Ver ', insertLink('Ver ', 4, 4))).toBe('Ver [](https://[])');
  });
});

describe('toggleBlock', () => {
  it('adds a bullet to the current line', () => {
    expect(show('Uno\nDos', toggleBlock('Uno\nDos', 5, 5, 'bullet'))).toBe('Uno\n- D[]os');
  });

  it('removes the bullet when every selected line has one', () => {
    expect(show('- Uno\n- Dos', toggleBlock('- Uno\n- Dos', 0, 11, 'bullet'))).toBe('[Uno\nDos]');
  });

  it('numbers each selected line in order, replacing another list marker', () => {
    expect(show('- Uno\nDos', toggleBlock('- Uno\nDos', 0, 9, 'numbered'))).toBe('[1. Uno\n2. Dos]');
  });

  it('quotes the current line', () => {
    expect(show('Cita', toggleBlock('Cita', 0, 0, 'quote'))).toBe('> []Cita');
  });
});

describe('setTextStyle', () => {
  it('turns the current line into a title', () => {
    expect(show('Plan\nResto', setTextStyle('Plan\nResto', 2, 2, 'title'))).toBe('# Pl[]an\nResto');
  });

  it('switches a title to a heading', () => {
    expect(show('# Plan', setTextStyle('# Plan', 4, 4, 'heading'))).toBe('## Pl[]an');
  });

  it('turns a heading back into body text', () => {
    expect(show('## Plan', setTextStyle('## Plan', 7, 7, 'body'))).toBe('Plan[]');
  });
});

describe('lineStyleAt', () => {
  it('reads the style of the line under the caret', () => {
    const value = '# Título\n## Sección\nTexto';
    expect(lineStyleAt(value, 3)).toBe('title');
    expect(lineStyleAt(value, 12)).toBe('heading');
    expect(lineStyleAt(value, value.length)).toBe('body');
  });
});
