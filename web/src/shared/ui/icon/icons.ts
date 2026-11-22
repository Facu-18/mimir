/**
 * Every icon downloaded from Figma (screen 01 `13:120` and components `11:12`, `11:28`) into
 * `public/figma/`, with its root SVG size. The name says which Figma layer it comes from;
 * the size suffix tells apart the same glyph drawn at another size.
 */
export const icons = {
  home: { src: '/figma/icon-home.svg', size: 20 },
  folder: { src: '/figma/icon-folder.svg', size: 20 },
  folderSecondary: { src: '/figma/icon-folder-secondary.svg', size: 20 },
  board: { src: '/figma/icon-board.svg', size: 20 },
  board16: { src: '/figma/icon-board-16.svg', size: 16 },
  tasks: { src: '/figma/icon-tasks.svg', size: 20 },
  tasks16: { src: '/figma/icon-tasks-16.svg', size: 16 },
  note16: { src: '/figma/icon-note-16.svg', size: 16 },
  search: { src: '/figma/icon-search.svg', size: 20 },
  sidebar: { src: '/figma/icon-sidebar.svg', size: 20 },
  plus16: { src: '/figma/icon-plus-16.svg', size: 16 },
  plus17: { src: '/figma/icon-plus-17.svg', size: 17 },
  plus18: { src: '/figma/icon-plus-18.svg', size: 18 },
  plus20: { src: '/figma/icon-plus-20.svg', size: 20 },
  plusInverse: { src: '/figma/icon-plus-inverse.svg', size: 20 },
  more18: { src: '/figma/icon-more-18.svg', size: 18 },
  more20: { src: '/figma/icon-more-20.svg', size: 20 },
  ai11: { src: '/figma/icon-ai-11.svg', size: 11 },
  ai13: { src: '/figma/icon-ai-13.svg', size: 13 },
  aiButton: { src: '/figma/icon-ai-button.svg', size: 20 },
  calendar: { src: '/figma/icon-calendar.svg', size: 12 },
  checkTodo: { src: '/figma/icon-check-todo.svg', size: [18, 20] },
  checkProgress: { src: '/figma/icon-check-progress.svg', size: [18, 20] },
  chevronDown: { src: '/figma/icon-chevron-down.svg', size: 14 },
  chevronRight: { src: '/figma/icon-chevron-right.svg', size: 12 },
  bold: { src: '/figma/icon-bold.svg', size: 17 },
  italic: { src: '/figma/icon-italic.svg', size: 17 },
  underline: { src: '/figma/icon-underline.svg', size: 17 },
  list: { src: '/figma/icon-list.svg', size: 17 },
  dotSeparator: { src: '/figma/dot-separator.svg', size: 3 },
  dotUnsynced: { src: '/figma/dot-unsynced.svg', size: 6 },
  trafficLights: { src: '/figma/traffic-lights.svg', size: [52, 12] },
} as const satisfies Record<string, { src: string; size: number | readonly [number, number] }>;

export type IconName = keyof typeof icons;

export function iconSize(name: IconName): { width: number; height: number } {
  const { size } = icons[name];
  return typeof size === 'number' ? { width: size, height: size } : { width: size[0], height: size[1] };
}
