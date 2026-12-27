# Formatted note (live preview) and a Spotify-like structure on the light theme

Objective: the note shows its Markdown already formatted while staying plain Markdown underneath; the app adopts Spotify's structure (separate rounded panels, pill buttons, stronger type, hover cards) with our light palette.
Branch: `feat/frontend`. Delivery: ask-on-risk. Runner: Vitest (`web/`: `pnpm test`).

## Specs

- S1. "necesito verlo ya formateado en la nota". The note editor shows formatting live (Obsidian-style live preview): headings large and bold, bold/italic rendered, list bullets and numbers, quotes styled; Markdown markers are hidden except on the line(s) holding the caret or selection. The stored note stays the same Markdown text (save contract, AI pipeline, excerpts and positional offsets unchanged). Built on CodeMirror 6 (`@codemirror/*`, `@lezer/*`, already installed by the parent). Everything the current textarea editor does keeps working: toolbar and Ctrl/⌘+B/I/S, mild autocorrect with undo and its Settings toggle, Spanish spellcheck, autosave, task-excerpt highlighting, and the Ask Mimir bubble anchored to the selected text with the same `selection` / `selectionStart` it sends today.
- S2. "hay algo que no me cierra en el estilo me gustaria asemejarlo en una mezcla de lo actual que tenemos junto con algo como spotify https://open.spotify.com/user/landing". User choice: "1" = "Claro con la estructura de Spotify: el menú lateral, la nota y las tareas como paneles redondeados separados sobre un fondo, botones en forma de píldora, tipografía más fuerte y tarjetas que reaccionan al pasar el mouse. Todo con nuestra paleta, sin colores nuevos." No new colors; new token `--panel-gap` (8px) added by the parent.

## Tasks

- [x] T1 S1: CodeMirror live-preview editor replacing the textarea, parity with every current editor behavior. Route: delegated writer (parallel with T2; surface `web/src/features/note/**`).
- [x] T2 S2: Spotify-like structure across shell, shared UI and the non-note screens. Route: delegated writer (parallel with T1; surface shell, shared ui, board/tasks/calendar/projects/settings CSS).
- [x] T3: seam check, browser check, docs. Route: inline.

## Log

- L1 (2026-12-26, user): "necesito verlo ya formateado en la nota. Ademas hay algo que no me cierra en el estilo me gustaria asemejarlo en una mezcla de lo actual que tenemos junto con algo como spotify https://open.spotify.com/user/landing"
- L2 (user): "1" (light theme with Spotify structure, no new colors). Parent decision stated to the user before the answer: CodeMirror 6 live preview over TipTap, so the text stays Markdown with exact offsets for the AI and Ask Mimir.
- L3: parent installed `@codemirror/state view commands language lang-markdown`, `@lezer/markdown highlight` and added `--panel-gap: 8px` to tokens.css.
- L4: Seam check after both writers: typecheck OK, 303/303, build OK (T1 writer). Parent fixes from the browser check: markers hidden on every line while the editor is unfocused (test proven RED by disabling the fix), Enter on a line with only a quote/list marker leaves it (RED observed first). Browser (1440x900, real typing): formatting renders, autocorrect turned "hola mundo  probando , listo. otra" into "Hola mundo probando, listo. Otra", a mouse selection opened Ask Mimir anchored on the text; Board, Projects and Tasks show the panel structure. Temporary project "Formatting check" deleted.
