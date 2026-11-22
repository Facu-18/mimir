# backend-foundation

Objective: start the Mimir backend (TypeScript + Express + Prisma + PostgreSQL in Docker) with clean architecture, controllers, DTOs, and per-module structure.
Branch: `feat/backend-foundation` · Delivery strategy: `ask-on-risk` · Test runner: Vitest (`pnpm --dir backend test`).

## Specs

- S1: "backend typescript, con express, prisma , pgsql" — Node + TypeScript + Express 5 + Prisma 7 + PostgreSQL.
- S2: "podes levantar una bd en docker" — `docker-compose.yml` runs PostgreSQL locally (dev DB plus a test DB).
- S3: "arquitecura limpia controllers, dto, y division por modulos" — each module under `src/modules/<name>/` split into `domain` (entities, repository ports), `application` (use cases), `infrastructure` (Prisma adapters), and `http` (controllers, routes, Zod DTOs). The composition root wires adapters to ports.
- S4: Prisma schema covers the README §9 draft tables: `users`, `projects`, `notes`, `note_revisions`, `tasks`, `note_task_links`, `ai_analysis_runs`.
- S5: The Projects module ships first, end to end: create, list, get, update, and delete.
- S6 (assumption, auth is an open decision in README §13): until auth is decided, requests run as one seeded local user, resolved by a single middleware that real auth replaces later.

## Tasks

- [x] T1 · S1 S2 S3 S4 · inline · foundation: tooling, Docker DB, Prisma schema + migration, Express app, error handling, health check · `14a1f35`
- [x] T2 · S3 S5 S6 · inline · Projects module CRUD with unit and HTTP tests · see the commit after `14a1f35`
- [ ] T3 · S3 · pending · Notes module: save a note and its revisions (revision + content hash)
- [ ] T4 · S3 · pending · Tasks module: manual CRUD and status changes (Pending / In progress / Completed)

## Log

- L1 (2026-11-22, user): "perfecto aca esta el diseño que vamos a seguir https://www.figma.com/design/9qpc8ypjTvEoHTm86kt1nS/mimir?node-id=8-130&m=dev&t=XQUyt8d2rtEg69ky-1 para web empecemos con el backend typescript, con express, prisma , pgsql podes levantar una bd en docker, arquitecura limpia controllers, dto, y division por modulos empecemos"
- L3 (T1 evidence): `pnpm typecheck` clean; `pnpm test` 5/5; `pnpm test:integration` 2/2; built `node dist/main.js` answered `/health` → `{"status":"ok","database":"up"}`. Writing `.env*` is denied by permission settings, so config has local defaults instead.
- L4 (T2 evidence): `pnpm test` 19/19; `pnpm test:integration` 6/6 (including the cascade to notes and tasks); a real-server smoke test ran create → list → patch → delete (204) → get (404). The tests were written next to the code and passed on the first run, so no RED was observed.
- L5 (review): `gentle-ai review assess` rated `14a1f35` high (process_boundary: the test global setup spawns `prisma migrate deploy`). The preflight STATUS asks for an `intended_untracked_selection` JSON whose exact v1 format is undocumented, so the review is pending and not guessed.
- Next: T3 Notes module.
- L2: The Figma design is for the web frontend and is not needed for T1–T4. Route is inline for every task: there are no parallel independent units yet.
