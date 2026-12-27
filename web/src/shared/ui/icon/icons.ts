/**
 * Every icon downloaded from Figma (screens 01–06 and components `11:12`, `11:28`) into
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
  /** Drawn to match `list` (not from Figma): the note toolbar's numbered list and quote. */
  listNumbered: { src: '/figma/icon-list-numbered.svg', size: 17 },
  quote: { src: '/figma/icon-quote.svg', size: 17 },
  dotSeparator: { src: '/figma/dot-separator.svg', size: 3 },
  dotUnsynced: { src: '/figma/dot-unsynced.svg', size: 6 },
  list16: { src: '/figma/icon-list-16.svg', size: 16 },
  more17: { src: '/figma/icon-more-17.svg', size: 17 },
  statusDotTodo: { src: '/figma/status-dot-todo.svg', size: 8 },
  statusDotProgress: { src: '/figma/status-dot-progress.svg', size: 8 },
  statusDotDone: { src: '/figma/status-dot-done.svg', size: 8 },
  logoMark: { src: '/figma/logo-mark.svg', size: [26, 25.803] },
  logoMark24: { src: '/figma/logo-mark-24.svg', size: [24, 23.8182] },
  arrowUp: { src: '/figma/icon-arrow-up.svg', size: 13 },
  checkDone: { src: '/figma/icon-check-done.svg', size: [18, 20] },
  note13: { src: '/figma/icon-note-13.svg', size: 13 },
  tasks13: { src: '/figma/icon-tasks-13.svg', size: 13 },
  star18: { src: '/figma/icon-star-18.svg', size: 18 },
  starFilled18: { src: '/figma/icon-star-filled-18.svg', size: 18 },
  settings23: { src: '/figma/icon-settings-23.svg', size: 23 },
  bell23: { src: '/figma/icon-bell-23.svg', size: 23 },
  user23: { src: '/figma/icon-user-23.svg', size: 23 },
  cloud17: { src: '/figma/icon-cloud-17.svg', size: 17 },
  cpu17: { src: '/figma/icon-cpu-17.svg', size: 17 },
  chevronDownPopup: { src: '/figma/icon-chevron-down-popup.svg', size: 14 },
  flag16: { src: '/figma/icon-flag-16.svg', size: 16 },
  calendar16: { src: '/figma/icon-calendar-16.svg', size: 16 },
  /** The sidebar Calendar row: the 16px calendar glyph redrawn on the 20px sidebar grid. */
  calendar20: { src: '/figma/icon-calendar-20.svg', size: 20 },
  clock16: { src: '/figma/icon-clock-16.svg', size: 16 },
  folder16: { src: '/figma/icon-folder-16.svg', size: 16 },
  chevronDown12: { src: '/figma/icon-chevron-down-12.svg', size: 12 },
  chevronRight11: { src: '/figma/icon-chevron-right-11.svg', size: 11 },
  ai12: { src: '/figma/icon-ai-12.svg', size: 12 },
  ai14: { src: '/figma/icon-ai-14.svg', size: 14 },
  user14: { src: '/figma/icon-user-14.svg', size: 14 },
  trash16: { src: '/figma/icon-trash-16.svg', size: 16 },
  /** The task inspector's 20px in-progress ring (`53:1015`). */
  ringProgress20: { src: '/figma/status-ring-progress-20.svg', size: 20 },
} as const satisfies Record<string, { src: string; size: number | readonly [number, number] }>;

export type IconName = keyof typeof icons;

export function iconSize(name: IconName): { width: number; height: number } {
  const { size } = icons[name];
  return typeof size === 'number' ? { width: size, height: size } : { width: size[0], height: size[1] };
}
