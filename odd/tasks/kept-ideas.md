# Kept ideas: the AI keeps non-committal thoughts as ideas, shown in the note's tasks panel

Objective: the "Kept as idea" card and the "N tasks · M ideas" meta of the v3 Figma (`91:1540`, node `92:1154` card, `93:1110` meta), backed by a new ideas concept in the backend.
Branch: `feat/frontend`. Delivery: ask-on-risk. Runners: backend `pnpm test` + `pnpm test:integration` (needs `pnpm db:up`); web `pnpm test`.

## Specs

- S1. "avencemos con el kept as idea y el contador de ideas". Design: card on `--panel`, `--radius-card`, 💡 emoji + "KEPT AS IDEA" overline, the idea quoted (“Probar una vista más compacta del panel.”), and "Convert to task ›". Note meta: "3 tasks · 1 idea".
- S2 (assumption, parent default): the analysis returns ideas for thoughts with no commitment ("Idea: …", "quizás", "podríamos probar", "estaría bueno"), never both a task and an idea for the same text. New AI operation `{ "type": "idea", "text": string, "sourceExcerpt": string }` (verbatim note text). A full analysis stores new ideas as `KEPT`; an instruction (Ask Mimir) never creates ideas.
- S3 (assumption): no duplicates. An idea is dropped when its normalized text equals, or its `sourceExcerpt` contains / is contained in (≥ 8 normalized chars), an existing idea of the note in ANY status (so converted or dismissed ideas never come back) or the excerpt of a task linked to the note.
- S4 (assumption): `POST /api/ideas/:id/convert` creates a task (title = idea text, `source: MANUAL`, project = note's project, no date) linked to the note with the idea's `sourceExcerpt`, and marks the idea `CONVERTED` with `taskId`; `POST /api/ideas/:id/dismiss` marks it `DISMISSED`. Both claim the row only while `KEPT` (transactional `updateMany ... status: 'KEPT'`), else 409 `IDEA_RESOLVED`. Another user's idea is 404.
- S5: `GET /api/notes/:noteId/ideas?status=` (default `KEPT`) → `{ data: Idea[] }`, `Idea = { id, noteId, text, sourceExcerpt, status: 'KEPT'|'CONVERTED'|'DISMISSED', taskId: string|null, createdAt, updatedAt }`. Convert → `{ idea: Idea, task: Task }` (Task = existing task response). Dismiss → `Idea`.
- S6: Deleting note text never deletes ideas; saving notes works when the AI fails (unchanged invariants).
- S7 (web): one "Kept as idea" card per KEPT idea under the task cards; "Convert to task" calls convert, then refreshes the note's tasks and ideas; a small × "Dismiss idea" calls dismiss. The note meta shows "N tasks · M ideas" (singular "1 idea"; omit the ideas part at 0). After an analysis (Generate tasks / autosave analysis), ideas refresh.

## Tasks

- [x] T1 S2–S6: backend (Prisma `Idea` model + migration, AI schema/prompt, reconcile, apply in the analysis transaction, ideas module with list/convert/dismiss, tests). Route: delegated writer (parallel with T2; `backend/**`). Commit fcf7de1.
- [x] T2 S1, S5, S7: web (types, `ideasApi`, query keys, card, meta, tests with stubbed fetch). Route: delegated writer (parallel with T1; `web/**`). Commit 5c97851.
- [x] T3: seam check, live check against LM Studio, docs, independent verifier (Risk item 1: migration). Route: inline + verifier.

## Log

- L1 (2026-12-27, user): "bien el diseño nuevo me gusta mejoremos las barras laterales de scroll en lo posible porque esta como muy pegado. Y saquemos el subrayado que tiene toda la nota … y otro ajuste el modal de crear un nuevo proyecto se ve cortado arriba el resto perfecto. Una vez que hagamos eso avencemos con el kept as idea y el contador de ideas"
- L2: visual fixes committed in 033a51e. S2–S4 are parent defaults (no product question asked); the user can change them.
- L3: parent mapped IDEA_RESOLVED to 409. Live LM Studio check: 2 dated tasks + 1 kept idea, re-analyze skipped, convert created the task, second convert 409. Backend 197/197, integration 73/73, web 341/341. Independent verifier: PASS on migration and S1–S7, no blockers; advisories: no concurrent-convert race test, dismiss does not refetch.
