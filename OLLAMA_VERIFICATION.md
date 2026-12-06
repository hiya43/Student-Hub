# Ollama Verification — Student Hub (Campus OS)

> **Historical Verification Report:** This report documents the pre-upgrade local Ollama verification. For the current dual-provider architecture (Groq Cloud in production + Ollama for local development), see [AI_VERIFICATION.md](AI_VERIFICATION.md).

## 1. Configuration Preserved
- `OLLAMA_BASE_URL`: `http://localhost:11434` (from `server/.env`)
- `OLLAMA_MODEL`: `qwen2.5:3b` (from `server/.env`)
- `OLLAMA_TIMEOUT_MS`: Configurable timeout (default `90000` ms) in `server/config/ollama.js`; frontend Axios timeout set to `120000` ms in `client/src/pages/Chat.jsx`.

## 2. Repaired Architecture
- **Exact Model Matching (`isExactModelMatch`)**: Removed unsafe prefix matching (`split(':')[0]`). `qwen2.5:1.5b-instruct` no longer falsely matches `qwen2.5:3b`. Only exact tag match (or implicit `:latest` when no tag is specified) is accepted.
- **Scalable Persistence (`ChatMessage`)**: User messages are persisted to `ChatMessage` before calling Ollama. Assistant messages are created as `pending` and updated to `completed` or `failed`.
- **Safe Retry & Idempotency**: `POST /api/chat/sessions/:sessionId/messages/:messageId/retry` retries failed generations without duplicating the user's message; `clientRequestId` prevents duplicate submissions.
- **Session Validation**: Nonexistent or unauthorized `sessionId` returns `404` instead of silently creating a replacement session.
- **Campus Context Privacy**: `retrieveCampusContext()` queries only non-deleted `Post` (masking anonymous authors) and `available` `MarketplaceListing` public fields, framing retrieved data inside untrusted reference delimiters. Library retrieval was removed.

## 3. Observed Test Results
- **Live Local Ollama `/api/tags` Check**: **Passed**
  - `status`: `"ready"`
  - `online`: `true`
  - `models`: `["qwen2.5:3b", "qwen2.5:1.5b-instruct"]`
  - `targetModelAvailable`: `true` (`exactModelAvailable: true`)
- **Live Local Ollama `/api/chat` Generation Check**: **Passed**
  - Prompt: `"In one short sentence, what is Big-O of binary search?"`
  - Latency: `10226 ms`
  - Reply: `"The Big-O of binary search is O(log n)."`
- **Automated Regression Tests (`server/tests/api.test.js`)**: **Passed**
  - Exact model matching (`qwen2.5:1.5b-instruct` vs `qwen2.5:3b` -> `false`).
  - Nonexistent `sessionId` rejection (`404`).
  - Cross-user session isolation (`404`).
  - Ollama offline handling (`503`), user message persistence, and retry without user message duplication.
