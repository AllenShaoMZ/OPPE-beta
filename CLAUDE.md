# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start dev server at http://localhost:3000
npm run build        # Production build
npx tsc --noEmit     # Type check (run before every commit)
npm run lint         # ESLint

# Database
npx prisma migrate dev --name <description>   # Create + apply migration after schema change
npx prisma generate                           # Regenerate Prisma Client after schema change
npx prisma db push                            # Sync schema without migration (first-run only)

# E2E tests (dev server must be running)
npx playwright test tests/                    # Run all tests
npx playwright test tests/foo.spec.ts         # Single test file

# Environment setup (run at session start)
# Cross-platform (Windows / macOS / Linux) — recommended:
npm run init

# Platform-specific alternatives:
bash init.sh        # macOS / Linux / WSL
.\init.ps1          # Windows PowerShell
```

## Architecture

**Full-stack Next.js 14 App Router (TypeScript).** No separate backend. All API logic lives under `app/api/`.

### Key data flow

1. User creates a project → `POST /api/projects`
2. User submits description → Planner page calls `POST /api/projects/[id]/plan`
   - Calls Anthropic API (non-streaming, 4096 tokens, 60s AbortSignal timeout)
   - Writes `Feature` rows to DB; sets `project.status = 'planned'`
3. User confirms → `POST /api/projects/[id]/build` sets `status = 'building'`
4. Frontend subscribes to `GET /api/projects/[id]/stream` (SSE)
   - Server iterates features, simulates Builder + QA, pushes typed `SSEMessage` events via `lib/sse.ts`
   - On completion: generates `ToolSchema` via Anthropic, writes to DB, sets `status = 'completed'`
5. Tool is accessible at `/tools/[projectId]` — renders a dynamic form from `ToolSchema`

### SSE pattern

All real-time progress uses `ReadableStream` returned as `text/event-stream`. Every event is formatted by `lib/sse.ts:sseEvent()`. Message types are defined in `types/index.ts` as a discriminated union `SSEMessage`.

### Auth

NextAuth.js v5 with Credentials provider (email + bcrypt). Session strategy is **JWT** (not database). `middleware.ts` guards `/dashboard`, `/projects`, `/tools` at the Edge using `getToken()` — avoids importing bcryptjs in Edge Runtime.

API routes call `auth()` from `lib/auth.ts` for server-side session checks. `session.user.id` is a string; parse with `parseInt()` before DB queries.

### Database

Prisma + SQLite (dev). Schema in `prisma/schema.prisma`. Key models:

- `Project` — owns `features`, `buildLogs`, one `toolSchema`
- `Feature` — per-project feature items; `steps` stored as JSON string
- `ToolSchema` — AI-generated form definition (stored as JSON string in `schema` field)
- `ToolRecord` — user-submitted records for a tool

**Never mutate DB schema without running `prisma migrate dev`.** `ToolRecord` does not have a cascade delete from `Project` — watch for orphan records when deleting projects.

### Agent pipeline files

| File | Role |
|---|---|
| `feature_list.json` | Master task list for OPPE's own development (passes: false = not yet built) |
| `sprint_contract.json` | Acceptance criteria for the current feature under development |
| `progress.txt` | Handoff notes between Builder/QA sessions |
| `prompts/` | System prompts for Planner / Builder / QA agents |
| `scripts/run-planner.ts` | CLI to generate new feature batches via Anthropic API |

### Key conventions

- `lib/anthropic.ts` reads `ANTHROPIC_AUTH_TOKEN` (fallback `ANTHROPIC_API_KEY`) and optionally `ANTHROPIC_BASE_URL` for proxy support
- Components in `app/[route]/components/` are route-local; `components/` is shared across routes
- `components/ui/` is shadcn/ui generated — do not hand-edit
- All new API routes must validate input with `zod`; never use raw `req.json()` values directly
- Database operations go through `lib/prisma.ts` singleton — never instantiate `PrismaClient` elsewhere
