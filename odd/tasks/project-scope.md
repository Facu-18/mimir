# Project scope for Board and Tasks, and a project list in the sidebar

Objective: Board and Tasks show one project at a time (with an "All projects" option), and the sidebar lists projects and marks the one you are in.
Branch: `feat/frontend`. Delivery: ask-on-risk. Runner: Vitest (`web/`: `pnpm test`).

## Specs

- S1. "me gustaria que el talbero y tareas haya un selector en que proyecto estoy parado siempre se listan todas". Board and Tasks get a project selector in the toolbar. Routes: `/projects/[projectId]/board` and `/projects/[projectId]/tasks` show only that project's tasks; `/board` and `/tasks` stay as the "All projects" option. Choosing in the selector navigates between them and keeps the current view. New tasks created from a scoped view default to that project. The view switch keeps the project: Note → Board → List of the same project.
- S2. "en el menu izquierdo que proyects abra un listado con los proyectos pueda seleccionar". The sidebar "Projects" row expands a list of the active projects (a chevron collapses and expands it; opening the gallery expands it). Picking a project opens that project in the current view (board → its board, list → its tasks, otherwise its note).
- S3. "y me diga tambien en el menu izquierod en cual estoy". The project in the URL is highlighted in that sidebar list, and Board / Tasks in the sidebar stay highlighted on their project-scoped routes.

## Tasks

- [x] T1 S1-S3: routes and navigation helpers, project selector (PopupButton moved to `shared/ui`), scoped Board and Tasks screens, sidebar project list, tests, CLAUDE.md. Route: inline (one behavior across shell, board and tasks; no parallel units). Commit: see L3.

## Log

- L1 (2026-11-23, user): "buenisimo funciona bastante bien me gustaria que el talbero y tareas haya un selector en que proyecto estoy parado  siempre se listan todas en el menu izquierdo que proyects abra un listado con los proyectos pueda seleccionar y me diga tambien en el menu izquierod en cual estoy"
- L2: Assumption: keep "All projects" as one option of the selector, since the cross-project Board/List already exist; the sidebar Board/Tasks links open the current project's view.
- L3: Inline, test-first: navigation (RED 6 → GREEN), ViewSwitchNav (RED 1 → GREEN), Sidebar list (RED → GREEN, existing favorites tests scoped with `within`), ProjectScopePicker (RED: missing module → GREEN), scoped Board/Tasks (RED 4 → GREEN), scoped board subtitle (RED 1 → GREEN; live check showed "All projects · 4 tasks" on a picked project). Web: 26 files / 200 tests pass, typecheck OK, build OK (new routes `/projects/[projectId]/board` and `/tasks`). Live at 1440x900: the selector lists "All projects" + 5 projects, picking "Transfer Black" opens `/projects/<id>/board` with only its 4 tasks, and the sidebar list highlights Transfer Black. Archived or missing project ids show "Project not found".
