# frontend

Objective: build the Mimir web frontend (Next.js) from the Figma "Mimir v2" design, with animations throughout and a native macOS feel, running in the browser.
Branch: `feat/frontend` (stacked on `feat/ai-orchestrator`) · Delivery strategy: `ask-on-risk` · Test runner: Vitest + Testing Library (`pnpm --dir web test`); backend tests run as before.

## Specs

- S1 (user, verbatim): "arranca con el frontend tenes acceso al figma y al mcp lee los estilos. El frontend es la clave del software animaciones para todos que se sienta nativa de mac pero que en realidad corre en el navegador vamos con el front"
- S2 (design source): Figma file `9qpc8ypjTvEoHTm86kt1nS`, page "Mimir v2" (8:130). Screens: 01 Note editor `13:120`, 02 Ask Mimir `51:278`, 03 Board `52:479`, 04 List + detail `53:683`, 05 Projects `58:1025`, 06 Settings · Mimir AI `61:1292`. Components: Sidebar `12:59`, NavItem `11:12`, Button `11:28`, IconButton `11:29`, StatusBadge `11:43`, Chip `11:55`, ProjectItem `12:58`, TaskRow `50:459`, BoardCard `52:478`, ProjectCard `58:984`, emoji images `55:913`–`55:935`. Figma MCP session id: `ac3154f4-deaa-4244-92b7-19a390a0a3d1`.
- S3 (brand, from user feedback memory): use only the Figma tokens. Ink `#2A292D`, stone `#9D9A94`/`#BDBAB4`/`#CFCCC6`/`#E2DFD9`/`#ECEAE6`/`#F6F5F2`, white, and `text/secondary` `#6B6872`. Status tints only for status; amber `primitive/status/progress` `#B8915A` only on the in-progress circle; no brown or amber on dates. Headings in SF Pro Rounded and body in SF Pro. Ask before adding any color.
- S4 (native macOS feel): a window inside a warm desktop wallpaper, traffic lights in the sidebar, a translucent "liquid glass" sidebar (backdrop blur), a unified 52px toolbar, a segmented view switch, the elevated "Paper" note sheet, and the Ask Mimir glass popover (radius 22, owl mark). Apple emoji are the Figma PNG images, not system emoji.
- S5 (animations "para todos"): every state change animates with macOS-like springs: view switch pill, sidebar selection, list insert/remove, task check-off, popover open/close, board drag-and-drop, inspector panel, toasts. Respect `prefers-reduced-motion`.
- S6 (data): the frontend talks to the existing API (`/api/projects`, `/api/projects/:id/notes`, `/api/notes/:id/content`, `/analyze`, `/instruct`, `/api/projects/:id/tasks`, `/api/tasks/:id`, `/api/notes/:id/suggestions`, `/api/suggestions/:id/accept|reject`). It saves with `baseRevision` and analyzes 10 s after the last edit or on "Generate tasks" (README §5). Never invent data the API does not have.
- S7 (assumption, fonts): SF Pro cannot be bundled (Apple's license), so the stack is `"SF Pro Text", "SF Pro", -apple-system, BlinkMacSystemFont, …` and `ui-rounded, "SF Pro Rounded", …`. It renders real SF Pro on macOS and falls back elsewhere. Flag this to the user.
- S8 (assumption, backend gaps in the design): project emoji, favorite, and archived flags, plus a note title, are in the approved design but not in the API. They are added as small additive backend fields (T1). The activity log, "kept as idea", and settings persistence are not in the API; they render only when the data exists and are tracked as pending.

## Tasks

- [x] T1 · S6 S8 · delegated (context backstop) · backend: project `emoji`, `isFavorite`, `archivedAt` and note `title` (additive migration + DTOs + tests)
- [x] T2 · S2 S3 S4 S5 S7 · delegated (context backstop) · web foundation: Next.js app in `web/`, tokens, fonts, Figma assets, API client, macOS window shell (wallpaper, window, glass sidebar, toolbar, segmented switch), routing, motion system
- [ ] T3 · S2–S6 · delegated (parallel) · screen 01 Note editor + inspector tasks, autosave + analyze
- [ ] T4 · S2–S6 · delegated (parallel) · screen 02 Ask Mimir popover (instruct) + suggestions
- [ ] T5 · S2–S6 · delegated (parallel) · screen 03 Board with drag-and-drop
- [ ] T6 · S2–S6 · delegated (parallel) · screen 04 List + task detail inspector
- [ ] T7 · S2–S6 · delegated (parallel) · screen 05 Projects gallery + new project
- [x] T8 · S2–S5 · delegated (parallel) · screen 06 Settings window (UI; persistence pending)

## Log

- L1 (2026-11-22, user): "arranca con el frontend tenes acceso al figma y al mcp lee los estilos. El frontend es la clave del software animaciones para todos que se sienta nativa de mac pero que en realidad corre en el navegador vamos con el front"
- L2: Read the variables and the design context of 01 (13:120), plus screenshots of all six screens (scratchpad `figma/`). SF Pro is not installed on this Windows machine. Routes are delegated because the parent context is past the long-session backstop; T3–T8 run as parallel writers once T2 lands, because they are independent screens on disjoint files.
- L3 (T1 evidence, writer + parent spot check): additive migration `project_note_design_fields` (projects `emoji`, `is_favorite` default false, `archived_at`; notes `title`). `PATCH /api/projects/:id {emoji,isFavorite,archived}`, `GET /api/projects?archived=`, and `PATCH /api/notes/:id {title}`. RED: 18 new HTTP tests failed before the code. GREEN: `pnpm test` 122/122 (re-run by the parent), `pnpm test:integration` 58/58, typecheck clean. Risk: item 1 (additive columns, no data changed) and item 3 (response fields added), covered by the feature-end verifier. T2 stopped on a usage limit midway and is being resumed.
- L4 (T2 evidence, writer + parent spot check): Next.js 16 app in `web/` with CSS Modules + `tokens.css` (all Figma variables), 37 Figma assets in `public/figma/`, `motion` spring presets, a typed API client + React Query hooks, and the macOS shell (glass sidebar, traffic lights, unified toolbar, `layoutId` view-switch pill, collapsible sidebar). `pnpm typecheck` clean, `pnpm test` 22/22 (re-run by the parent), `pnpm build` OK, and a live Playwright check against 01. Remaining diffs: Segoe UI fallback on Windows (S7), the wallpaper and shadow look a little lighter, and the hover style is assumed (none in Figma). Three effect values became tokens (`--elevation-window`, `--elevation-button-primary`, `--highlight-button-primary`); no new colors. Dev DB seeded with the 4 design projects.
- L5 (T8 evidence): Settings window `7f81ea0`. Tests 14/14 (re-run by the parent); the writer ran typecheck, the full suite (89), and the build. Persistence goes to localStorage (pending a backend endpoint), the model status reads "Not checked" (no fake "Connected"), and the suggestion default is "Apply, ask on my edits", matching the backend policy. Pending for the parent after wave 1: a route group so `/settings` renders without `AppShell` (the window floats on the bare desktop, as designed).
