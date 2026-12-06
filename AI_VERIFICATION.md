# AI Verification — Groq Cloud & Local Ollama

## 1. Dual-Provider Architecture (`server/services/aiService.js`)
- **Production (`AI_PROVIDER=groq`):** Uses Groq Free Cloud Inference (`https://api.groq.com/openai/v1/chat/completions`) with configurable `GROQ_MODEL` (default `openai/gpt-oss-20b`) and server-only `GROQ_API_KEY`.
- **Local Development (`AI_PROVIDER=ollama`):** Preserves local Ollama (`OLLAMA_BASE_URL=http://localhost:11434`, `OLLAMA_MODEL=qwen2.5:3b`) with exact model tag matching (`isExactModelMatch`).

## 2. Free-Tier Optimization & Reliability
- **Bounded Context & Concurrency:** Caps conversation history to the last 8 completed messages, bounds prompt/context size, sets `max_completion_tokens: 1024`, and enforces `AI_MAX_CONCURRENCY=5` plus per-user `aiLimiter`.
- **Quota Exhaustion Handling:** HTTP `429` from Groq is never retried infinitely and never falls back to paid inference; returns HTTP `429` with `"The AI assistant has temporarily reached its free usage limit. Please try again later."` while keeping the rest of the website operational.
- **Chat Reliability (`ChatMessage` + `chatController.js`):**
  - Explicit `replyTo` reference links each assistant message to its exact user prompt.
  - User prompt persists before generation; failed/interrupted generations persist as `status: 'failed'` and recover automatically on startup/session load.
  - Atomic `legacyMigrated` flag prevents duplicate legacy message migration under concurrency.
  - Atomic transaction deletes both `ChatSession` and `ChatMessage` records.
  - `retrieveCampusContext()` excludes private marketplace chats and masks anonymous authors, framing retrieved text as untrusted reference data.
