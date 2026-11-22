# ai-orchestrator

Objective: turn a saved note into structured tasks with Claude Haiku, behind a swappable provider interface, following the "automatic with safeguard" policy.
Branch: `feat/ai-orchestrator` (stacked on `feat/backend-foundation`) · Delivery strategy: `ask-on-risk` · Test runner: Vitest (`pnpm --dir backend test`, `test:integration`).

## Specs

- S1 (user decision, option 1): "Automático con resguardo (recomendado): la IA crea tareas nuevas y actualiza las suyas directamente, marcadas como IA. Si una tarea la editaste vos a mano, o el cambio sería desvincular o borrar, queda como sugerencia para que la aceptes o la rechaces. Respeta la regla de no pisar ediciones manuales."
- S2 (README §8): AI Orchestrator (builds context, calls a provider, validates output) and AI Providers (swappable adapters for Claude Haiku and Qwen). The MVP integrates one provider: Claude Haiku (`claude-haiku-5-5`) through the official `@anthropic-ai/sdk`.
- S3 (README §12.2): "No gastar tokens si nada cambió: comprobar revisión y hash."
- S4 (README §12.3, §12.4): "No inventar información: los atributos ausentes permanecen vacíos." and "No duplicar tareas: reconciliar los resultados con las tareas existentes."
- S5 (README §12.7): "No aplicar resultados obsoletos: verificar la revisión de la nota antes de guardar operaciones de IA."
- S6 (README §12.9): "No perder la información por fallos de IA: el guardado de notas y tareas manuales debe funcionar independientemente."
- S7 (README §6.4, §9): log tokens, latency, failures, and estimated cost for each run in `ai_analysis_runs`, and limit concurrency (one analysis at a time per note).
- S8 (README §12, relative dates): resolve relative dates from the note's edit time and the user's time zone, and keep the original phrase on the note–task link (`source_excerpt`).
- S9 (assumption): the MVP analyzes the whole note (mode `FULL`). Block diffing and periodic full reviews are post-MVP (README §11). The AI does not change task status. An analysis is triggered explicitly with `POST /api/notes/:id/analyze`, which the frontend calls after the 10 s debounce or on save.

## Tasks

- [x] T1 · S1 · inline · schema: `tasks.manually_edited_at` (set by manual PATCH) and a `task_suggestions` table · first commit on this branch
- [x] T2 · S2 S4 · inline · provider port, AI operations schema, Anthropic Haiku adapter, fake provider for tests · second commit on this branch
- [x] T3 · S1 S3 S4 S5 S6 S7 S8 · inline · analyze use case and endpoint: skip unchanged, apply with stale check, log runs · third commit on this branch
- [x] T4 · S1 · inline · suggestions API: list, accept, reject · fourth commit on this branch
- [ ] T5 · pending · contextual instruction on selected text (README §4.6), a later feature

## Log

- L1 (2026-11-22, user via Telegram): "vamos con orquestador de ia"
- L2 (2026-11-22, user via Telegram, answering the auto-apply vs confirm question): "1"
- L3: No Anthropic credentials on this machine (`ANTHROPIC_API_KEY` is unset and `ant` is not installed). Tests use a fake provider, and a live Haiku call waits until the user sets the key. Every task is inline because each unit depends on the previous one.
- L4 (T1 evidence): additive migration `ai_suggestions` (a nullable column and a new table, no data changed). A manual PATCH sets `manuallyEditedAt` only when it changes a content field (title, description, dueDate, dueTime, priority), so a Kanban status move does not lock the task against the AI. `pnpm test` 55/55; `pnpm test:integration` 20/20. Risk: none.
- L5 (T2 evidence): `AiProvider` port and `AnthropicProvider` (`@anthropic-ai/sdk` 1.12, `messages.create` with `output_config.format` from `zodOutputFormat`, `effort: medium` set explicitly). It errors on `refusal`, `max_tokens`, invalid JSON, and API errors. I switched from `parse()` because it threw on a truncated reply before `stop_reason` could be read (that test was RED first). Date and time sanitizers empty any invalid value instead of guessing. The prompt keeps a stable system message and resolves the reference date-time in the user's zone. `pnpm test` 68/68 (the adapter is tested through the real SDK with a stubbed `fetch`). Not yet tested against the live API, because there is no key.
- L6 (T3 evidence): `AnalyzeNote` + pure `reconcile()` + `PrismaAnalysisRepository` (one transaction with `SELECT ... FOR UPDATE` on the note) + `POST /api/notes/:id/analyze`. `pnpm typecheck` clean; `pnpm test` 83/83; `pnpm test:integration` 32/32. Two mutation checks are RED as expected: dropping the `manuallyEditedAt: null` guard fails "user edits during analysis", and dropping the revision check fails "discards when the note changes". A real-server smoke test with no API key gives 502 `AI_PROVIDER_ERROR`, the note is intact, and the run is `FAILED` with "Could not resolve authentication method". The shared `toDbDate`/`fromDbDate` now live in `shared/infrastructure/calendar-date.ts`, and the Tasks repository reuses them. Risk: item 4 (row lock, compare-and-set under concurrency) and item 5 (new dependency `@anthropic-ai/sdk`), so an independent verifier runs at the end of the feature.
- L7 (T4 evidence): suggestions module with list, accept, and reject. Resolving claims the PENDING row atomically, and UNLINK removes only the link. `pnpm typecheck` clean; `pnpm test` 88/88; `pnpm test:integration` 39/39. A mutation check that dropped the PENDING claim made the concurrent-decision test fail (RED). Risk: item 4 (concurrent claim), covered by the feature-end verifier.
- L8 (feature verify): an independent verifier ran probes against `mimir_test`. S2–S9 PASS: 60 manual-edit races, 122 note-row updates logged by a trigger with no stale apply, 60 suggestions × 4 concurrent decisions each resolved once, and a baseline differential showing that only `manuallyEditedAt` was added. S1 had one blocker, B1: an UNLINK accepted during the model call still let the AI update the task (`prisma-analysis-repository.ts`, the update guard did not require the link). Advisories: the in-flight guard is per process (fine for the MVP, matters with several instances), a manual task created mid-analysis with the same title can be duplicated, a throwing `apply` left the run PENDING, and `note.updatedAt` moves on analysis.
- L9 (B1 correction, one batch): the update now also requires `noteLinks: { some: { noteId } }`, and a task that is no longer linked is dropped instead of suggested. Regression test "leaves a task alone when the user unlinks it during the analysis" reproduces the verifier's B2 scenario: RED without the guard, GREEN with it. This test is the recheck limited to B1. I also took advisory 3: a failing `apply` now marks the run FAILED, with a test. `pnpm typecheck` clean; `pnpm test` 88/88; `pnpm test:integration` 41/41. Open advisories: 1, 2, and 4.
- Next: T5, the contextual instruction on selected text, or the Next.js frontend. A live Haiku check waits for `ANTHROPIC_API_KEY`.
