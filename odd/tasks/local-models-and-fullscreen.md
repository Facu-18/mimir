# Local models (LM Studio) and a full-browser web app

Objective: run every live AI check against LM Studio on another machine, and make the web app fill the browser with no macOS window chrome.
Branch: `feat/frontend` (stacked). Delivery: ask-on-risk. Runners: Vitest (`backend/`: `pnpm test`, `pnpm test:integration`; `web/`: `pnpm test`).

## Specs

- S1. "todas las pruebas se van a hacer con modelos locales corriendo el lmstudio en otra pc". Add an LM Studio adapter behind the existing `AiProvider` port (OpenAI-compatible `POST {base}/chat/completions` with a JSON-schema `response_format` built from `aiOperationsSchema`). Select it with `AI_PROVIDER` (`lmstudio` | `anthropic`, default `lmstudio`); the base URL comes from `LMSTUDIO_BASE_URL` (default `http://localhost:1234/v1`) so it can point at the other PC. The Anthropic adapter stays. Local runs cost 0 by default. Provider failures, timeouts, truncation (`finish_reason: length`) and non-JSON replies become `AiProviderError` (502 `AI_PROVIDER_ERROR`), exactly like the Anthropic adapter. Tests never reach the network.
- S2. "todo el software esta planteado para mac pero no por eso en el navegador se tiene que ver el semaforo". No traffic lights anywhere in the web app.
- S3. "ademas de que tiene una pantalla dentro de otra seria todo el navegador la pantalla". No desktop wallpaper and no floating window: the app fills the whole browser viewport. Settings stops being a floating window and becomes a page inside the app.

## Tasks

- [x] T1 S1: LM Studio provider, env selection, tests, CLAUDE.md backend docs. Route: delegated writer (parallel with T2, disjoint surfaces: `backend/**`). Commit: see L3.
- [x] T2 S2-S3: full-viewport shell, no traffic lights, Settings inside the app shell, Settings "Qwen · local" card maps to provider `lmstudio`, CLAUDE.md web docs. Route: inline (parent, parallel with T1: `web/**`). Commit: see L3.

## Log

- L1 (2026-11-23, user): "bien algunos ajustes primero todas las pruebas se van a hacer con modelos locales corriendo el lmstudio en otra pc, y fixes visuales en el figma todo el software esta planteado para mac pero no por eso en el navegador se tiene que ver el semaforo ademas de que tiene una pantalla dentro de otra seria todo el navegador la pantalla"
- L2: Interpretation: the visual fixes apply to the web build of the Figma design; the Figma file itself is left as is. The LM Studio host IP and model id are not known yet; they come from env (`LMSTUDIO_BASE_URL`, `AI_MODEL`).
- L3: T1 (delegated writer): backend typecheck OK, `pnpm test` 149/149 (parent re-ran: 149/149), build OK; env tests live in `backend/test/http/env.test.ts` because the unit project does not collect `src/config/*.test.ts` outside the writer's surface. T2 (inline): RED 2 failing Settings tests, then GREEN; web 24 files / 181 tests pass (`pnpm test`), build OK, typecheck OK after regenerating `.next/types`. Live: `/settings` at 1440x900 fills the viewport with no traffic lights, and "Qwen · local" shows "In use" from `/api/ai/info` (`lmstudio`, `qwen/qwen3-8b`). Not checked: a real LM Studio call (host IP and model id not provided yet). Settings link added to the sidebar footer, since Settings is no longer reachable as a separate window.
- L4 (2026-11-23, user): "bien la ia corre en mi maquina personal modelo qwen2.5-7b-instruct-1m en lm studio y estoy haciendo tunel con ngrok https://overambitious-forsakenly-joann.ngrok-free.dev"
- L5: Backend dev restarted with `LMSTUDIO_BASE_URL=<tunnel>/v1 AI_MODEL=qwen2.5-7b-instruct-1m` (env in the command, since `.env` writes are denied). Live check: analysis applied in ~5-7 s, but "el jueves" resolved to a wrong date (2026-11-28, then 2026-11-30; reference Monday 2026-11-23). Fix: both prompts now carry a 14-day `<calendar>`; a direct LM Studio experiment showed English-only weekday lines still fail and `Thursday / jueves = 2026-11-26` lines succeed. RED 3 tests, GREEN 152/152, typecheck OK. Live re-check: mañana 10 → 2026-11-24 10:00, jueves → 2026-11-26, viernes 18 → 2026-11-27 18:00, "Comprar café" → no date. Test projects deleted. Not checked live: the contextual instruction endpoint.
