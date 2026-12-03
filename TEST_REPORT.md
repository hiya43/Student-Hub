# Test Report — Student Hub (Campus OS)

## Summary of Executed Checks

| Check | Command | Scope | Result |
|---|---|---|---|
| Backend Syntax & Lint | `npm --prefix server run lint` | All `.js` files in `server/` via `node --check` | **Passed** |
| Frontend Build & Lint | `npm --prefix client run lint` (`vite build`) | All React/Vite modules (`2255` modules transformed) | **Passed** |
| Backend Security & Integration Suite | `npm test` (`server/tests/api.test.js`) | 32 tests across 6 suites using isolated `MongoMemoryReplSet` | **Passed (32/32)** |
| Browser End-to-End Suite | `npm run test:e2e` (`tests/e2e.test.mjs`) | Playwright Chromium on Desktop (`1280x800`) and Mobile (`390x844`) | **Passed (1/1)** |
| Live Local Ollama Verification | Direct check against `http://127.0.0.1:11434` (`qwen2.5:3b`) | `/api/tags` exact model check + `/api/chat` live generation | **Passed (10.2s)** |
| Live MongoDB Atlas Check | `connectDB()` using `server/.env` | Read-only Atlas connectivity check | **Blocked by environment** (TLS alert 80 / network access) |

---

## Backend Integration Suite Breakdown (`npm test`)

1. **Authentication & Security Controls (7/7 passed)**
   - Student registration with privilege escalation (`role: 'admin'`) forced to `student`.
   - Institutional email domain restriction enforcement (`ALLOWED_EMAIL_DOMAINS`).
   - Invalid credentials rejection (`401`), valid login (`200`), admin-only route rejection for students (`403`).
   - Admin login & account suspension enforcement (`403 isSuspended: true`).
2. **Community Discussions & Anonymity (4/4 passed)**
   - Named and anonymous posts, strict backend author masking (`_id: null`, `Anonymous Student`), comments, replies, likes, bookmarks, helpful answers, reporting, and audited admin unmasking.
3. **Marketplace Uploads, Listings & Purchase Integrity (5/5 passed)**
   - Magic-byte image signature validation (spoofed PNG rejected `400`).
   - Authentic PNG upload & listing creation.
   - Self-purchase & duplicate active request prevention.
   - Concurrent approval race protection (`[200, 409]`) and competing request rejection.
   - Reservation release on cancellation and subsequent approval.
4. **Marketplace-Only Direct Messaging (6/6 passed)**
   - Legacy `/api/connect/users` returns `404`; arbitrary DMs blocked.
   - System transaction message created upon approval.
   - Third-party read/send blocked (`403`).
   - System message spoofing blocked and block/unblock enforced.
   - Separate conversations per purchase.
   - Read-only enforcement after completion + `toSafeObject()` privacy verification.
5. **Directory, Library Removal, Notifications, Ollama AI & Persistence (10/10 passed)**
   - Directory senior discovery without DMs.
   - `/api/library` returns `404`.
   - Duplicate registration (`409`), unauthenticated `/api/auth/me` (`401`), profile self-promotion blocked.
   - Reserved listing edit/delete blocked (`400`), unauthorised approval (`403`), notification badge sync & isolation, admin moderation of active listing.
   - Notification ownership & pagination.
   - AI privacy filtering, session ownership (`404`), exact model matching (`isExactModelMatch`).
   - Ollama offline handling (`503`), user prompt persistence, and retry without user message duplication.
   - `/api/health` DB readiness (`200`) and aggregation analytics (`200`).
   - Mongoose disconnect/reconnect persistence.

## Playwright End-to-End Browser Suite (`tests/e2e.test.mjs`)
- Verified `#0B0D12` dark mode body background.
- Verified simplified sidebar navigation (`Home`, `Directory`, `Marketplace`, `AI Assistant`, `Saved Posts`, `Notifications`, `Profile`, `Settings`) and absence of `Library`.
- Verified Home (`/app/home`) renders **Campus Feed** directly.
- Verified Desktop (`1280x800`) Seller + Mobile (`390x844`) Buyer + Desktop Admin workflows: listing creation with PNG upload, purchase request, red Marketplace pending-request badge (`1`) and Notification Bell badge (`1`), approval, transaction chat, completion/read-only lock, and Admin Portal user inspection with `0` console/page errors.
