# Frontend

React + Tailwind frontend for Time-Pass AI Hub.

## Implemented

- JWT token input for authenticated API requests.
- Active pass panel wired to `GET /api/passes/active`.
- Chat UI wired to `POST /api/chat` SSE stream.
- Real-time assistant typing via SSE `delta` events.

## Run

1. Install dependencies: `npm install`
2. Start dev server: `npm run dev`

Optional env var:

- `VITE_API_BASE_URL` (defaults to `http://localhost:4000`)
