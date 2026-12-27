# Dates added to existing tasks, and an iOS-style Ask Mimir bubble

Objective: editing a note to add a date to a task that is already written updates that task; Ask Mimir becomes an iOS-style speech bubble with the Mimir logo.
Branch: `feat/frontend`. Delivery: ask-on-risk. Runners: Vitest (`backend/`: `pnpm test`; `web/`: `pnpm test`).

## Specs

- S1. "editar la nota añadiento el dia o fecha que tenias que hacer una tarea que ya estaba escrita no lo hace". Root cause (`backend/src/modules/ai/application/reconcile.ts:67`): when the model re-sends an existing task as `create` (now with a date) instead of `update`, the create matches the task's normalized title and is dropped, so the date is lost. Fix: a `create` that matches a task **linked to this note** — by normalized title, or because the task's stored `sourceExcerpt` and the create's `sourceExcerpt` contain one another after normalization (minimum 8 normalized characters) — becomes an update of that task through the same rules as `update`: only present, different fields; null never clears; applied directly to AI-owned tasks, otherwise a suggestion; at most one change per task per run. A create matching only an unlinked task of the project is still ignored. The analysis prompt also tells the model to send `update` with the task id when the note adds or changes a date, time, or detail of a task already listed.
- S2. "quiero que el ask a mimi al seleccionar una parte de la nota sea distinto como un globo de texto con estilo de ios y el logo de mimir". The Ask Mimir popover over selected text becomes an iOS Messages-style speech bubble: large continuous corner radius, a tail pointing at the selection, the Mimir logo mark (`logoMark` / `logoMark24` icon) as the sender avatar, spring entrance from the selection. Only existing tokens (no new colors; brand dark fill like the primary button is allowed). Behavior is unchanged: same inputs, submit, cancel, Escape, quote of the selection, loading and error states.

## Tasks

- [x] T1 S1: fold duplicate creates into updates in `reconcile`, prompt rule, tests, CLAUDE.md line. Route: delegated writer (parallel with T2, `backend/**`; long-session backstop). Commit 1d19a1a.
- [x] T2 S2: Ask Mimir speech bubble, tests. Route: delegated writer (parallel with T1, `web/src/features/note/AskMimir*`; long-session backstop). Commit: see L3.

## Log

- L1 (2026-12-26, user): "en que estado esta el proyecto? quiero avanzar para finalizarlo. Algunos errores que encontre es que editar la nota añadiento el dia o fecha que tenias que hacer una tarea que ya estaba escrita no lo hace ademas quiero que el ask a mimi al seleccionar una parte de la nota sea distinto como un globo de texto con estilo de ios y el logo de mimir"
- L2: Services were down at the start (Docker not running, API and web stopped, ngrok tunnel answered 404), so S1 was diagnosed from code, not reproduced live.
- L3: T1: backend typecheck OK, 162/162 (parent re-ran). T2: web typecheck OK, 205/205 (parent re-ran note tests). Light incoming-style bubble (--bg-surface, 20px radius, drop-shadow outline, masked ::before tail), round logoMark24 avatar, bouncy spring from the tail tip. Pending: live check of S1 against LM Studio and a visual check of the bubble, both blocked because Docker, the API and the ngrok tunnel are down.
