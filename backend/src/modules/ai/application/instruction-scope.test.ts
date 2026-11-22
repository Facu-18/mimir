import { describe, expect, it } from 'vitest';
import type { ContextTask } from '../domain/analysis.js';
import { excerptOverlaps, selectInstructionScope } from './instruction-scope.js';

describe('excerptOverlaps', () => {
  it('matches when one text contains the other, ignoring case, accents, and punctuation', () => {
    expect(excerptOverlaps('el jueves debo ajustar el frontend', 'El jueves debo ajustar el frontend para el negocio de Darío.')).toBe(true);
    expect(excerptOverlaps('ajustar el frontend para el negocio de Dario', 'negocio de darío')).toBe(true);
  });

  it('matches when most words of the shorter text appear in the longer one', () => {
    expect(excerptOverlaps('ajustar frontend negocio Darío', 'debo ajustar el frontend del negocio de Darío')).toBe(true);
  });

  it('does not match unrelated text or a shared stopword', () => {
    expect(excerptOverlaps('terminar la verificación mobile', 'ajustar el frontend para Darío')).toBe(false);
    expect(excerptOverlaps('de', '')).toBe(false);
  });
});

describe('selectInstructionScope', () => {
  const base = {
    description: null,
    dueDate: null,
    dueTime: null,
    priority: null,
    status: 'PENDING',
    source: 'AI' as const,
    manuallyEditedAt: null,
  };
  const tasks: ContextTask[] = [
    { ...base, id: 'qr', title: 'Implementar viaje express con QR', sourceExcerpt: 'Mañana tengo que implementar la nueva feature del viaje express con QR' },
    { ...base, id: 'dario', title: 'Ajustar frontend de Darío', sourceExcerpt: 'El jueves debo ajustar el frontend para el negocio de Darío' },
    { ...base, id: 'mobile', title: 'Verificar mobile vs web', sourceExcerpt: 'terminar la verificación de la versión mobile contra la web' },
  ];

  it('selects only the tasks of the selected fragment', () => {
    const scope = selectInstructionScope(tasks, 'el jueves debo ajustar el frontend para el negocio de Darío');

    expect(scope.map((t) => t.id)).toEqual(['dario']);
  });

  it('is empty when the fragment has no task yet', () => {
    expect(selectInstructionScope(tasks, 'comprar cajas para la mudanza')).toEqual([]);
  });
});
