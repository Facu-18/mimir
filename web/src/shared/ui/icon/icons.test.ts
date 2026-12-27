import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type IconName, iconSize, icons } from './icons';

const PUBLIC_DIR = join(__dirname, '../../../../public');

/** The icons screen 04 (`53:683`) added to the registry. */
const SCREEN_04_ICONS: [IconName, string, number][] = [
  ['flag16', '/figma/icon-flag-16.svg', 16],
  ['calendar16', '/figma/icon-calendar-16.svg', 16],
  ['clock16', '/figma/icon-clock-16.svg', 16],
  ['folder16', '/figma/icon-folder-16.svg', 16],
  ['chevronDown12', '/figma/icon-chevron-down-12.svg', 12],
  ['chevronRight11', '/figma/icon-chevron-right-11.svg', 11],
  ['ai12', '/figma/icon-ai-12.svg', 12],
  ['ai14', '/figma/icon-ai-14.svg', 14],
  ['user14', '/figma/icon-user-14.svg', 14],
  ['trash16', '/figma/icon-trash-16.svg', 16],
  ['ringProgress20', '/figma/status-ring-progress-20.svg', 20],
];

describe('icons registry', () => {
  it.each(SCREEN_04_ICONS)('resolves %s to %s at its native %ipx size', (name, src, size) => {
    const file = join(PUBLIC_DIR, src);

    expect(icons[name].src).toBe(src);
    expect(existsSync(file)).toBe(true);
    expect(iconSize(name)).toEqual({ width: size, height: size });

    const root = readFileSync(file, 'utf8').match(/<svg[^>]*>/)?.[0] ?? '';
    expect(root).toContain(` width="${size}"`);
    expect(root).toContain(` height="${size}"`);
  });
});
