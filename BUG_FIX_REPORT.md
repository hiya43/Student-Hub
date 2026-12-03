# Bug Fix Report — Student Hub (Campus OS)

This document details every defect identified during the full-stack audit, its root cause, severity, affected files, implemented fix, regression test, and observed verification result.

---

## 1. Concurrent Purchase Approvals Returned HTTP 500 Instead of 409 Conflict
- **Severity**: Critical
- **Root Cause**: `approveRequest` (and sibling handlers in `purchaseController.js`) caught MongoDB `WriteConflict` (`TransientTransactionError`, code `112`) inside controller-level `try/catch` blocks and returned HTTP `500`, preventing `mongoose.connection.transaction` from retrying transient conflicts or returning `409 Conflict`.
- **Affected Files**: `server/controllers/purchaseController.js`
- **Implemented Fix**: Added `isTransientTransactionError(err)` to rethrow `TransientTransactionError` / code `112` inside all 5 transaction-wrapped handlers (`createRequest`, `approveRequest`, `rejectRequest`, `completeRequest`, `cancelRequest`), returning `409 Conflict` if retries exhaust. Added `mongoose.Types.ObjectId.isValid` checks across all `:id` parameters.
- **Regression Test**: `server/tests/api.test.js` — `should protect against concurrent buyer approvals and reject competing requests`
- **Verification Result**: **Tested and passed** (`[200, 409]`).

## 2. Marketplace Listing Privacy Leak in `toSafeObject()`
- **Severity**: High
- **Root Cause**: `MarketplaceListingSchema.methods.toSafeObject(requestingUserId)` computed `isSeller` and `isApprovedBuyer`, but unconditionally returned `additionalInfo` and `buyerApproved` to any public caller.
- **Affected Files**: `server/models/MarketplaceListing.js`, `server/controllers/purchaseController.js`
- **Implemented Fix**: Restricted `additionalInfo` and `buyerApproved` in `toSafeObject()` so only `isSeller || isApprovedBuyer` receive private fields; unrelated users receive `additionalInfo: ''` and `buyerApproved: null`.
- **Regression Test**: `server/tests/api.test.js` — `should make conversation read-only after seller marks transaction completed` (verifies public caller gets `additionalInfo: ''` and `buyerApproved: null`, while seller receives both).
- **Verification Result**: **Tested and passed**.

## 3. Silent Notification Failures & Non-Transactional Notification Dispatch
- **Severity**: High
- **Root Cause**: `notificationService.createNotification` caught all database errors and returned `null`, potentially hiding failed notifications during purchase state transitions.
- **Affected Files**: `server/services/notificationService.js`, `server/models/Notification.js`, `server/controllers/purchaseController.js`
- **Implemented Fix**: Added `throwOnError` support so transaction-bound notifications propagate errors and roll back the purchase transaction on failure. Added `dedupeKey` with a partial unique index (`partialFilterExpression: { dedupeKey: { $type: 'string' } }`) to prevent duplicate notifications on retries, plus `readAt`, `relatedResourceId`, and `relatedResourceType`.
- **Regression Test**: `server/tests/api.test.js` — `should enforce listing edit/delete protections, unauthorised approval denial, and notification badge synchronization`
- **Verification Result**: **Tested and passed**.

## 4. Unsafe Ollama Model Family Prefix Matching & Timeout/Error Handling
- **Severity**: High
- **Root Cause**: `checkOllamaHealth()` matched installed models using `m.split(':')[0] === model.split(':')[0]`, falsely reporting readiness when a different tag in the same model family was installed. Additionally, `generateChatResponse()` cleared its `AbortController` timer before parsing JSON and `sendMessage` silently created a replacement session for nonexistent `sessionId`s.
- **Affected Files**: `server/config/ollama.js`, `server/services/ollamaService.js`, `server/controllers/chatController.js`, `server/routes/chat.js`, `client/src/pages/Chat.jsx`
- **Implemented Fix**: Replaced prefix matching with `isExactModelMatch()` (exact match or implicit `:latest` only when no tag is configured). Moved timer cleanup to `finally`, added configurable `OLLAMA_TIMEOUT_MS` (default 90s) and matching 120s frontend timeout, validated JSON and non-empty content, and rejected nonexistent/unauthorized `sessionId`s with `404`.
- **Regression Test**: `server/tests/api.test.js` — `should enforce AI privacy filtering and session ownership` and `should handle Ollama offline gracefully, persist user message, and allow retry without duplicating user message`
- **Verification Result**: **Tested and passed** (plus live Ollama `qwen2.5:3b` generation verified in 10.2s).

## 5. Unbounded ChatSession Document Growth & Lost Prompts on Ollama Failure
- **Severity**: Medium-High
- **Root Cause**: `ChatSession` stored all messages in an embedded array and only saved the user's message after Ollama responded, losing the prompt on failure and risking 16MB document limits.
- **Affected Files**: `server/models/ChatMessage.js`, `server/models/index.js`, `server/controllers/chatController.js`, `client/src/pages/Chat.jsx`
- **Implemented Fix**: Created a dedicated `ChatMessage` collection with `status` (`pending` | `completed` | `failed`), `clientRequestId` partial unique index, and non-destructive lazy migration for legacy embedded messages. User messages now persist immediately before generation; failed generations persist with `status: 'failed'` and support retry via `POST /api/chat/sessions/:sessionId/messages/:messageId/retry` without duplicating user messages.
- **Regression Test**: `server/tests/api.test.js` — `should handle Ollama offline gracefully, persist user message, and allow retry without duplicating user message`
- **Verification Result**: **Tested and passed**.

## 6. Compound Unique Index Failures on Optional Idempotency Fields
- **Severity**: High (discovered during audit testing)
- **Root Cause**: Using `{ unique: true, sparse: true }` on compound indexes (`{ conversation: 1, clientMessageId: 1 }` and `{ session: 1, clientRequestId: 1 }`) caused MongoDB `E11000` duplicate key errors when optional fields were omitted (`null`).
- **Affected Files**: `server/models/Message.js`, `server/models/ChatMessage.js`, `server/models/Notification.js`
- **Implemented Fix**: Replaced `sparse: true` with `partialFilterExpression: { <field>: { $type: 'string' } }`.
- **Regression Test**: Full `server/tests/api.test.js` suite (32 tests).
- **Verification Result**: **Tested and passed**.

## 7. Admin Moderation Left Active Transactions Open When Removing Listings
- **Severity**: Medium-High
- **Root Cause**: `adminController.updateReport` (`removeContent: true` for `marketplace`) updated `MarketplaceListing` directly without cancelling active `approved` purchase requests or locking associated `Conversation`s as `readonly`.
- **Affected Files**: `server/services/marketplaceModerationService.js`, `server/controllers/adminController.js`, `server/controllers/marketplaceController.js`
- **Implemented Fix**: Extracted `moderateRemoveListing()` to atomically mark the listing removed, reject pending requests, cancel active approved requests, archive conversations as `readonly`, notify affected parties, and write an `AuditLog` entry.
- **Regression Test**: `server/tests/api.test.js` — `should enforce listing edit/delete protections, unauthorised approval denial, and notification badge synchronization`
- **Verification Result**: **Tested and passed**.

## 8. Unescaped Regex Search & Missing ObjectId Validation
- **Severity**: Medium
- **Root Cause**: `postController.listPosts` passed raw user search strings into `new RegExp(...)` and several `:id` endpoints lacked `mongoose.Types.ObjectId.isValid` checks.
- **Affected Files**: `server/controllers/postController.js`, `server/controllers/marketplaceController.js`, `server/controllers/directoryController.js`, `server/controllers/adminController.js`, `server/controllers/chatController.js`, `server/controllers/notificationController.js`
- **Implemented Fix**: Escaped regex metacharacters before constructing `RegExp` and added ObjectId validation returning `400` for malformed IDs.
- **Verification Result**: **Tested and passed**.

## 9. UI/UX, Navigation, Home Feed & Library Removal
- **Severity**: Medium
- **Root Cause**: Legacy pastel-yellow neubrutalist theme, separate `Library` module, separate `Home` dashboard vs `Feed`, and cluttered sidebar links (`My Listings`, `Purchase Requests`, `Market Chats`).
- **Affected Files**: `client/src/styles/global.css`, `client/src/components/Navbar.jsx`, `client/src/components/AppShell.jsx`, `client/src/App.jsx`, `client/src/pages/Feed.jsx`, `client/src/pages/Marketplace.jsx`, `client/src/pages/AdminDashboard.jsx`, and all student pages.
- **Implemented Fix**: Implemented cohesive dark theme (`#0B0D12` / `#11141B` / `#161922` / `#7C3AED`), refactored Home (`/app/home`) directly to the Campus Feed (`Feed.jsx`), simplified sidebar to the 8 primary items + role-gated Admin Dashboard with pending-request red badge on Marketplace, consolidated Marketplace tabs, and removed Library routes/controllers/models/UI while preserving existing DB collections.
- **Regression Test**: `tests/e2e.test.mjs` (Playwright desktop & mobile).
- **Verification Result**: **Tested and passed**.
