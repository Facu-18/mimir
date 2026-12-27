# Note writing experience, keyboard shortcuts, and an in-app calendar

Objective: the note becomes the main, satisfying writing surface (layout ideas from the user's reference, light theme kept), global shortcuts (Esc toggles the sidebar), and a calendar view of tasks.
Branch: `feat/frontend`. Delivery: ask-on-risk. Runner: Vitest (`web/`: `pnpm test`).

## Specs

- S1. "en cuanto al estilo principal de la nota me encanta como tenemos el proyecto pero quiero mejorarlo te dejo un ejemplo de una app similar para tomar referencia mezclandolo con lo que ya tenemos". Theme decision (user): "mantenemos el tema claro" — existing tokens only, no new colors, no dark mode. Take from the reference (dark app screenshot: slim icon rail, formatting toolbar above the note — text style dropdown "Título", bold, italic, bulleted list, numbered list, quote —, the note as one large rounded card that dominates the screen, big bold first line, tasks panel on the right): the note as a large rounded card that dominates the screen; a formatting toolbar above it. Assumption (no storage change): formatting is Markdown inside the existing plain-text note (`# ` headings, `**bold**`, `*italic*`, `- ` / `1. ` lists, `> ` quote), inserted by the toolbar and its shortcuts, so the save contract and the AI pipeline stay unchanged. The image button is out of scope (no uploads in the MVP).
- S2. "quiero atajos ejemplo con el esc cerrar o abrir el menu lateral". Esc toggles the sidebar when nothing else consumes it (an open popover, menu, dialog or the Ask Mimir bubble closes first). Plus: Ctrl/⌘+B bold, Ctrl/⌘+I italic in the note, Ctrl/⌘+S save now and generate tasks, Alt+1/2/3/4 switch Note / Board / List / Calendar, and a shortcuts list reachable with `?` (Shift+/ outside text fields).
- S3. "un calendario propio de la app donde se vean las tareas". A Calendar view: month grid (weeks start Monday), tasks placed on their `dueDate` with time when set and status styling, previous / next / today navigation, scoped by project like Board and Tasks (`/calendar` all projects, `/projects/[projectId]/calendar`), reachable from the sidebar and the Note / Board / List switch.
- S4. "Que la nota sea lo principal en la pantalla que sea satisfactorio escribir en ella y un autocorrector no muy abusivo". The note is the dominant zone; comfortable typography and measure, smooth caret, subtle motion. A mild autocorrect: browser spellcheck in Spanish, capitalize the first letter of a sentence or line, collapse a double space, remove a space before `, . ; : ! ?`. Each correction is undoable with Ctrl/⌘+Z, and it can be turned off in Settings.

## Tasks

- [x] T1 S1+S4: note card layout, formatting toolbar (Markdown), mild autocorrect with undo, Settings toggle, Ctrl/⌘+B/I/S in the editor. Route: delegated writer (parallel with T2; disjoint surface `web/src/features/note/**`, settings toggle).
- [x] T2 S3: Calendar screen, routes, navigation entry, view switch, sidebar item. Route: delegated writer (parallel with T1; disjoint surface `web/src/features/calendar/**`, navigation, routes).
- [x] T3 S2: global shortcuts (Esc sidebar, Alt+1..4, `?` list). Route: inline after T1/T2 (touches the shared shell).

## Log

- L1 (2026-12-26, user): "bien en cuanto al estilo principal de la nota me encanta como tenemos el proyecto pero quiero mejorarlo te dejo un ejemplo de una app similar para tomar referencia mezclandolo con lo que ya tenemos [Image #1] ademas quiero atajos ejemplo con el esc cerrar o abrir el menu lateral y un calendario propio de la app donde se vean las tareas. Que la nota sea lo principal en la pantalla que sea satisfactorio escribir en ella y un autocorrector no muy abusivo"
- L2 (user): "mantenemos el tema claro"
- L3: T1 commit 5864031, T2 commit 92b5076, T3 inline (this commit). Checks: web typecheck OK, 291/291 tests. Browser check at 1440x900: note card + toolbar render; Esc closed the sidebar; ? opened the shortcuts list and Esc closed only the list; calendar showed tasks on their dates (fixed stray list bullets on chips). Not checked live: autocorrect and toolbar typing in a real browser.
