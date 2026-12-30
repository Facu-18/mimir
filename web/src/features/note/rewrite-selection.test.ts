import { describe, expect, it } from 'vitest';
import { locateRewrite } from './rewrite-selection';

describe('locateRewrite', () => {
  const doc = 'Lista. El jueves debo limpiar la pc. Fin.';

  it('uses the original offset when the selected text is still there', () => {
    expect(locateRewrite(doc, 7, 'El jueves debo limpiar la pc')).toBe(7);
  });

  it('follows the text when it moved, as long as it appears once', () => {
    expect(locateRewrite(`Hoy. ${doc}`, 7, 'El jueves debo limpiar la pc')).toBe(12);
  });

  it('gives up when the text is gone or appears more than once, so nothing wrong is replaced', () => {
    expect(locateRewrite(doc, 7, 'El viernes')).toBeNull();
    expect(locateRewrite('la pc y la pc', 0, 'la pc x')).toBeNull();
    expect(locateRewrite('jueves y jueves', 30, 'jueves')).toBeNull();
  });
});
