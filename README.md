# Time-Pass AI Hub

Initial foundation for a SaaS platform that sells time-based access passes to premium LLMs.

## Iteration Scope (Current)

Current implementation includes the data layer and a hardened backend runtime slice:

- Backend TypeScript project setup.
- Prisma schema for PostgreSQL models: `User` and `Pass`.
- Mongoose schema for MongoDB model: `ChatSession` with message array.
- Environment contracts and DB config modules.
- JWT verification middleware (cookie or bearer token).
- Pass eligibility checks (ownership, status, expiry, token ceiling).
- `POST /api/chat` with Server-Sent Events, live provider routing, and mock fallback.
- Retry and timeout controls for provider streaming.
- Redis-backed prompt cache for repeated recent prompts.
- Redis token counter increment plus Postgres `tokensUsed` update with provider usage reconciliation.
- Structured logs for chat completion, failures, and client disconnects.
- Frontend React + Tailwind app with active pass panel and live SSE chat view.
- Frontend local session persistence for JWT token and checkout redirect button.
- Stripe checkout session endpoint and webhook scaffolding for pass activation.
- Frontend checkout return-state handling for `?checkout=success|cancel`.
- Landing model selection cards and free-token based 2-hour pass activation.
- Explicit `AI_MODE=mock|live` runtime switch for safe no-cost testing.

## Deferred to Next Iterations

- Stripe Checkout and webhooks.
- S3/R2 archival pipeline.

## Runtime Endpoints

- `GET /health`
- `POST /api/chat` (authenticated, SSE response)
- `GET /api/passes/active` (authenticated)
- `POST /api/passes/free-token` (authenticated)
- `POST /api/dev/login` (development helper)
- `POST /api/billing/checkout-session` (authenticated)
- `POST /api/stripe/webhook` (Stripe signed webhook)

SSE event types emitted by chat:

- `meta`
- `delta`
- `heartbeat`
- `done`
- `error`

## Backend Quick Start

1. Copy `backend/.env.example` to `backend/.env` and update values.
2. Start local infra with Docker: `docker compose up -d` (from repo root).
3. From backend folder, install dependencies.
4. Run Prisma validate/generate/migrate scripts.
5. Start backend with `npm run dev` from the backend folder.
6. Run tests with `npm test`.

## Chat Request Contract

`POST /api/chat` JSON body:

- `passId`: UUID string
- `message`: non-empty string
- `model`: optional model string (defaults to `gpt-4o-mini`)

Auth token lookup order:

- `Authorization: Bearer <token>`
- `accessToken` cookie

## AI Runtime Controls

Configured via backend environment variables:

- `AI_DEFAULT_MODEL`
- `AI_MODE`
- `AI_ENABLE_MOCK_FALLBACK`
- `AI_STREAM_TIMEOUT_MS`
- `AI_RETRY_MAX_ATTEMPTS`
- `AI_RETRY_BASE_DELAY_MS`
- `AI_CIRCUIT_BREAKER_FAILURE_THRESHOLD`
- `AI_CIRCUIT_BREAKER_COOLDOWN_MS`
- `AI_ENABLE_PROMPT_CACHE`
- `AI_PROMPT_CACHE_TTL_SECONDS`
- `FREE_PASS_TOKEN`

Token accounting behavior:

- Uses provider-reported usage when available.
- Falls back to tokenizer-based counting via `js-tiktoken` when usage metadata is missing.

Test coverage currently includes:

- Unit tests for token usage reconciliation.
- Unit tests for stream retry/timeout/circuit-breaker behavior.
- Route-level integration tests for `/api/chat` covering auth, SSE events, and no-charge-on-failure behavior.
- Route-level integration tests for `/api/billing/checkout-session` auth and success flow.
- Route-level integration tests for `/api/passes/free-token` auth and claim flow.
- Controller tests for Stripe webhook signature handling, dedupe, and pass activation path.

## Data Model Notes

### PostgreSQL (Prisma)

- `User`
  - UUID primary key.
  - Unique email.
  - Optional `passwordHash` for future local auth.
- `Pass`
  - Linked to `User` via `userId`.
  - Time window fields (`startTime`, `endTime`).
  - Token controls (`tokenLimit`, `tokensUsed`).
  - Lifecycle `status` enum (`PENDING`, `ACTIVE`, `EXPIRED`, `REVOKED`, `CONSUMED`).

### MongoDB (Mongoose)

- `ChatSession`
  - Keyed by `passId` and `userId`.
  - `messages` contains ordered role/content items.
  - Unique compound index on `(passId, userId)` to enforce one active warm chat document per pass.
