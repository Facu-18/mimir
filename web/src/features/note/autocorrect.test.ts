import { describe, expect, it } from 'vitest';
import { type Correction, applyCorrection, autocorrect } from './autocorrect';

/** Runs the autocorrect as if the last character of `typed` had just been typed at the end. */
function correct(typed: string): string | null {
  const correction = autocorrect(typed, typed.length);
  return correction ? applyCorrection(typed, correction).text : null;
}

describe('autocorrect', () => {
  describe('capitalizes the first letter of a sentence', () => {
    it('at the start of the note', () => {
      expect(correct('hola ')).toBe('Hola ');
    });

    it('when the first word ends with punctuation', () => {
      expect(correct('hola,')).toBe('Hola,');
    });

    it('at the start of a line', () => {
      expect(correct('Primera línea\nsegunda ')).toBe('Primera línea\nSegunda ');
    });

    it('after a period, exclamation or question mark and a space', () => {
      expect(correct('Listo. mañana ')).toBe('Listo. Mañana ');
      expect(correct('Bien! ahora ')).toBe('Bien! Ahora ');
      expect(correct('¿Vienes? claro ')).toBe('¿Vienes? Claro ');
    });

    it('after a list marker, quote or heading prefix: the first word, not the marker', () => {
      expect(correct('- comprar ')).toBe('- Comprar ');
      expect(correct('1. llamar ')).toBe('1. Llamar ');
      expect(correct('> cita ')).toBe('> Cita ');
      expect(correct('# título ')).toBe('# Título ');
    });

    it('handles accented first letters', () => {
      expect(correct('ámbar ')).toBe('Ámbar ');
    });
  });

  describe('leaves alone', () => {
    it('a word in the middle of a sentence', () => {
      expect(correct('Hola mundo ')).toBeNull();
    });

    it('a word that is already capitalized', () => {
      expect(correct('Hola ')).toBeNull();
    });

    it('URL-ish tokens', () => {
      expect(correct('www.mimir.app ')).toBeNull();
      expect(correct('https://mimir.app ')).toBeNull();
      expect(correct('ana@mimir.app ')).toBeNull();
    });

    it('a word after an abbreviation or URL ending with a period', () => {
      expect(correct('Ver p.ej. esto ')).toBeNull();
      expect(correct('Abrí mimir.app. luego ')).toBeNull();
    });

    it('a word after an ellipsis', () => {
      expect(correct('Bueno... quizás ')).toBeNull();
    });

    it('a word that does not start with a letter', () => {
      expect(correct('3pm ')).toBeNull();
    });

    it('the middle of a word when a letter is typed', () => {
      expect(correct('hol')).toBeNull();
    });
  });

  describe('collapses a double space', () => {
    it('between words', () => {
      expect(correct('Hola  ')).toBe('Hola ');
    });

    it('but keeps spaces that indent a line', () => {
      expect(correct('Hola\n  ')).toBeNull();
      expect(correct('  ')).toBeNull();
    });
  });

  describe('removes a space before punctuation', () => {
    it.each([',', '.', ';', ':', '!', '?'])('before "%s"', (mark) => {
      expect(correct(`Hola ${mark}`)).toBe(`Hola${mark}`);
    });

    it('but not at the start of a line', () => {
      expect(correct('Hola\n .')).toBeNull();
    });
  });

  it('returns at most one small replacement, with the caret moved by its length change', () => {
    const correction = autocorrect('Hola ,', 6) as Correction;
    expect(correction).toEqual({ start: 4, end: 6, text: ',' });
    expect(applyCorrection('Hola , y', correction)).toEqual({ text: 'Hola, y', caret: 5 });
  });

  it('only looks at the character just before the caret', () => {
    expect(autocorrect('hola mundo', 4)).toBeNull();
    expect(autocorrect('hola mundo', 5)).toEqual({ start: 0, end: 1, text: 'H' });
  });
});
