# Mimir v3 redesign from Figma (dark and light)

Objective: implement the user's Figma "Mimir v3" redesign (file `9qpc8ypjTvEoHTm86kt1nS`, page node `91:1315`) in the web app, in both themes, keeping every existing behavior.
Branch: `feat/frontend`. Delivery: ask-on-risk. Runner: Vitest (`web/`: `pnpm test`). Figma session id: `7ee430ec-4be3-44d7-a01d-8548c5badc23`.

## Specs

- S1. "https://www.figma.com/design/9qpc8ypjTvEoHTm86kt1nS/mimir?node-id=91-1315&p=f&t=D5AI5bfg9PlzmVMo-0 te adjunto el figma para el re diseño". Frames (dark / light): 01 Note editor `91:1540` / `94:1084`; 02 Ask Mimir `91:1668` / `94:1180`; 03 Board `92:1383` / `94:1281`; 04 Tasks list + detail `92:1704` / `94:1424`; 05 Projects `92:1937` / `94:1542`; 06 Settings `92:2124` / `94:1623`; 07 Writing focus `93:1183` / `94:1688`. Sidebar symbols: home `91:1326`, board `91:1368`, tasks `91:1410`, folder `91:1452`, settings `91:1494`. Checks: open `91:1536`, done `91:1537`.
- S2. Theme: Figma variables `base panel tile active line ink soft dim white` with a dark and a light mode, and an Appearance control (Dark / Light) in the sidebar. Done by the parent as the foundation (`tokens.css` v3 palette mapped onto the existing semantic tokens, `theme` preference `system|dark|light`, `ThemeSync`, no-flash boot script).
- S3. Keep everything that exists and is not in the design: the Calendar view (fourth segment of the view switch and a sidebar row), keyboard shortcuts, project scope picker, live Markdown note, autocorrect, Ask Mimir behavior.
- S4. Assumption, pending a user decision: the "Kept as idea" card and the "1 idea" count need a new AI concept (ideas) in the backend; they are not built in this feature.

## Tasks

- [x] T0 S2: v3 palette, theme preference, sync and boot script. Inline. Commit 1545a7f.
- [x] T1 S1+S3: shell (sidebar from the symbols, Appearance control, toolbar, view switch, primary button), Board, Tasks list + detail, Projects, Settings, Calendar aligned. Route: delegated writer (parallel with T2; disjoint surfaces). Commit e505244.
- [x] T2 S1+S3: Note editor screen (format bar, note sheet, tasks panel cards), Ask Mimir, Writing focus mode. Route: delegated writer (parallel with T1; `web/src/features/note/**`). Commit 4ea806a.
- [x] T3: seam check, browser check of both themes, docs. Route: inline. In e505244.

## Log

- L1 (2026-12-27, user): "https://www.figma.com/design/9qpc8ypjTvEoHTm86kt1nS/mimir?node-id=91-1315&p=f&t=D5AI5bfg9PlzmVMo-0 te adjunto el figma para el re diseño y corre el backend de nuevo el tunel esta activo"
- L2: backend and web restarted (backend pointed at the LM Studio tunnel). Foundation T0 committed: 306/306 tests.
- L3: seam check 332/332. Parent merged the two Dark/Light switches into shared/ui/appearance-control, derived --primitive-status-done-soft from --base (no new color), dropped the repeated "All projects" board subtitle, and fixed a Calendar hydration mismatch (useHydrated). Browser: all screens in both themes; focus mode fills the window and Esc exits without toggling the sidebar.
