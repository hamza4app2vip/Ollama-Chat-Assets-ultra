# Ollama Chat — واجهة محادثة عربية RTL مع Download Manager

## Overview

Full-stack Arabic RTL chat application for interacting with local Ollama LLM models. Features a real Download Manager for pulling models directly from the UI.

**This project is local-first.** Ollama is expected to run on `localhost:11434` on the user's local machine. Replit is used only as the development/editing environment. The final app is designed to be run locally.

## Architecture

```
artifacts/
  api-server/     — Express 5 backend (proxy + download manager)
  ollama-chat/    — React + Vite frontend (Arabic RTL UI)

lib/
  api-spec/       — OpenAPI contract source of truth
  api-client-react/ — Generated React Query hooks
  api-zod/        — Generated Zod validation schemas
  db/             — Drizzle ORM setup (PostgreSQL)
```

### Backend Services (artifacts/api-server/src/lib/)

- **commandParser.ts** — Parses `ollama run/pull <model>` commands with full validation
- **ollamaService.ts** — Fetches model list, streams pull progress from Ollama API
- **downloadManager.ts** — Manages download sessions (start, cancel, retry, SSE streaming)
- **sessionStore.ts** — JSON-based persistence on disk at `data/downloads.json`

### Frontend (artifacts/ollama-chat/src/)

- **pages/OllamaChat.tsx** — Main page: chat interface + download manager panel
- **lib/formatters.ts** — Byte formatting, speed, ETA, text rendering

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Frontend**: React 18 + Vite + Tailwind CSS v4
- **API codegen**: Orval (from OpenAPI spec)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/api-server run dev` — run API server
- `pnpm --filter @workspace/ollama-chat run dev` — run frontend

## Code Rules

- Never use `console.log` in server code — use `req.log` or singleton `logger`
- No fake progress, no mock data, no setInterval simulations
- All download state persisted to `data/downloads.json`
- No rebuild from scratch — extend existing code only
- TypeScript throughout — no `any` unless unavoidable
- Arabic UI text for all user-facing strings

## Error Handling

All error cases must be handled explicitly:
- Ollama offline → show "Ollama غير متصل" with offline indicator
- Invalid command → show Arabic error message inline
- Duplicate download → return 409 with Arabic message
- Stream interrupted → set status to `failed` with descriptive message
- Disk persistence failure → log error but don't crash

## Ollama Integration

- Base URL: `http://localhost:11434` (configurable via `OLLAMA_HOST` env var)
- Chat endpoint: `/api/chat` (called directly from frontend, not proxied)
- Pull endpoint: `/api/pull` (streamed via backend download manager)
- Tags endpoint: `/api/tags` (proxied via backend for model list)

## Download Session States

`pending` → `downloading` → `completed`
                         ↘ `failed` ↔ retry → `pending`
                         ↘ `cancelled` ↔ retry → `pending`

## Running Locally

1. Install Ollama: https://ollama.com
2. Start Ollama: `ollama serve`
3. Install deps: `pnpm install`
4. Start backend: `pnpm --filter @workspace/api-server run dev`
5. Start frontend: `pnpm --filter @workspace/ollama-chat run dev`
6. Open browser at the displayed URL
7. Test download: paste `ollama run gemma4:26b` in the download field
