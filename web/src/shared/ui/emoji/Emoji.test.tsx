import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Emoji, emojiImage } from './Emoji';

const VS16 = '️';
const SUN = '☀';
const SPIRAL_CALENDAR = '\u{1F5D3}';

describe('emojiImage', () => {
  it.each([
    ['sun with VS16', SUN + VS16, '/figma/emoji-sun.png'],
    ['sun without VS16', SUN, '/figma/emoji-sun.png'],
    ['spiral calendar with VS16', SPIRAL_CALENDAR + VS16, '/figma/emoji-spiral-calendar.png'],
    ['spiral calendar without VS16', SPIRAL_CALENDAR, '/figma/emoji-spiral-calendar.png'],
    ['calendar', '\u{1F4C5}', '/figma/emoji-calendar.png'],
    ['mailbox', '\u{1F4ED}', '/figma/emoji-mailbox.png'],
  ])('maps the %s to its Figma PNG', (_label, emoji, src) => {
    expect(emojiImage(emoji)).toBe(src);
  });

  it('keeps matching the existing project emoji with VS16', () => {
    expect(emojiImage('\u{1F39F}' + VS16)).toBe('/figma/emoji-ticket.png');
  });

  it('returns undefined for an emoji without an image', () => {
    expect(emojiImage('\u{1F984}')).toBeUndefined();
  });
});

describe('Emoji', () => {
  it('renders a group header emoji that carries VS16 as its image', () => {
    const { container } = render(<Emoji emoji={SUN + VS16} size={22} />);
    const img = container.querySelector('img');

    expect(img).toHaveAttribute('src', '/figma/emoji-sun.png');
    expect(img).toHaveAttribute('width', '22');
  });

  it('falls back to the emoji as text when no image matches', () => {
    const { container } = render(<Emoji emoji={'\u{1F984}'} size={22} />);

    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('\u{1F984}');
  });
});
