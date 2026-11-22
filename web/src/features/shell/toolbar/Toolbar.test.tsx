import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Toolbar } from './Toolbar';

/** Vitest runs from `web/`, and jsdom's `import.meta.url` is not a file URL. */
const css = readFileSync(join(process.cwd(), 'src/features/shell/toolbar/Toolbar.module.css'), 'utf8');

/** The declarations of one CSS rule, for structural checks on the stylesheet. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  return match?.[1] ?? '';
}

describe('Toolbar', () => {
  it('lays out three columns with equal sides, so the center stays centered', () => {
    expect(rule('.toolbar')).toMatch(/display:\s*grid/);
    expect(rule('.toolbar')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  });

  it('puts the title, the center slot, and the actions in that order, one per column', () => {
    render(
      <Toolbar
        config={{ title: 'A very long project title that keeps going', subtitle: 'Edited just now · 12 tasks' }}
        viewSwitch={<div data-testid="switch" />}
        leading={<span data-testid="leading" />}
      />,
    );

    const columns = Array.from(screen.getByRole('banner').children).map((child) => child.getAttribute('data-toolbar-column'));
    expect(columns).toEqual(['start', 'center', 'end']);

    const [start, center] = Array.from(screen.getByRole('banner').children);
    expect(start).toContainElement(screen.getByRole('heading', { level: 1 }));
    expect(start).toContainElement(screen.getByTestId('leading'));
    expect(center).toContainElement(screen.getByTestId('switch'));
  });
});
