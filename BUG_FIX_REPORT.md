# Bug Fix Report — Student Hub (Campus OS)

This document details all defects identified and resolved across the initial audit and the final cloud-readiness upgrade.

---

## Initial Audit Fixes (Preserved)
1. **Concurrent Purchase Approvals (`409 Conflict`)**: Rethrows `TransientTransactionError` / `WriteConflict` (code `112`) inside `purchaseController.js` transactions.
2. **Marketplace Listing Privacy (`toSafeObject()`)**: Restricts `additionalInfo` and `buyerApproved` to the seller and approved buyer.
3. **Partial Unique Indexes**: Replaced `sparse: true` with `partialFilterExpression` on optional idempotency fields (`Message`, `ChatMessage`, `Notification`).
4. **Admin Moderation Transaction Consistency**: `moderateRemoveListing()` cancels active approved transactions, archives conversations as `readonly`, and logs `AuditLog` entries.
5. **Regex Escaping & ObjectId Validation**: Escaped search regexes and validated `:id` parameters.

---

## Final Cloud Upgrade & Bug Fixes

### 1. Removed Daily Active Users Graph
- **Issue**: `adminController.getAnalytics` computed `dailyActiveUsers` using each user's latest `lastActive` timestamp (historically inaccurate), and `AdminDashboard.jsx` rendered it with hardcoded dark chart colors.
- **Fix**: Removed `dailyActiveUsers` aggregation from `adminController.js` and removed the chart from `AdminDashboard.jsx`, rearranging the remaining 3 charts in a responsive grid and replacing hardcoded chart colors with CSS theme variables.

### 2. MongoDB Atlas Connectivity & Production Env Hardening
- **Issue**: Unconditional `dns.setServers(['8.8.8.8', '1.1.1.1'])` in `server/index.js`, `createAdmin.js`, and `seed.js`; `ensureEnvConfig()` generated an ephemeral `JWT_SECRET` on restart if missing in production.
- **Fix**: Removed unconditional DNS overrides (now optional via `DNS_SERVERS`), added bounded startup retries with exponential backoff and sanitized Atlas error classification in `server/config/db.js`, and enforced stable `JWT_SECRET` + `MONGODB_URI` validation in production in `server/utils/ensureEnv.js`.

### 3. Permanent Image Storage with MongoDB GridFS & Sharp Optimization
- **Issue**: Uploaded images were stored on local disk (`server/uploads/`), which is ephemeral on Render Free; `updateProfile` allowed arbitrary `avatarUrl` strings.
- **Fix**: Implemented `server/services/gridfsService.js` (`GridFSBucket` on `images` bucket), `multer.memoryStorage()`, Sharp decoding validation, EXIF stripping, WebP compression (max 1200×1200 marketplace, max 400×400 avatar), bounded concurrency (`MAX_IMAGE_CONCURRENCY=2`), Atlas M0 storage quota guard (`MAX_DB_STORAGE_MB=460`), secure streaming endpoint `GET /api/images/:fileId`, safe image replacement (upload new -> save DB -> delete old; rollback new on DB failure), and `server/scripts/migrateImagesToGridfs.js`.

### 4. Quiet, Deduplicated, Grouped Notifications & Preferences
- **Issue**: `toggleLike` generated trivial `'like'` notifications; comments were ungrouped; deleting a notification allowed historical `dedupeKey` events to be recreated; polling ran in hidden tabs without request cancellation; `createAnnouncement` bypassed deduplication.
- **Fix**: Removed `'like'` notifications; added `NotificationEvent` for durable event deduplication; added atomic unread grouping via partial unique index `{ recipient: 1, groupKey: 1 }` (`isRead: false`); added grouped admin report notifications; added `User.notificationPreferences` + Settings UI; added All/Unread filters, single delete, and clear-read actions; optimized polling (25s, visibility-paused, `AbortController`, cross-tab sync); verified `summary.pendingIncomingRequests` excludes deleted listings and stays independent of notification read status.

### 5. Marketplace State Machine & Transaction Consistency
- **Issue**: `PUT /api/marketplace/:id/status` allowed sellers to manually set `sold` or `reserved`; `deleteListing` was not wrapped in a transaction; `completeRequest` did not check `buyerApproved`.
- **Fix**: Enforced strict state machine in `updateStatus` (only `approveRequest`/`completeRequest` can transition to `reserved`/`sold`), wrapped `deleteListing` and `moderateRemoveListing` in `mongoose.connection.transaction` with post-commit GridFS cleanup, and verified `buyerApproved` in `completeRequest`.

### 6. Global Light / Dark Theme Switch
- **Fix**: Implemented `ThemeContext.jsx`, no-flash `index.html` script, accessible `ThemeToggle` in navbar/auth/settings, and full `[data-theme="dark"]` + `[data-theme="light"]` CSS variable coverage across all pages, modals, and charts.

### 7. Groq Cloud AI + Local Ollama Reliability & Cold-Start Resilience
- **Fix**: Created `server/services/aiService.js` supporting `AI_PROVIDER=groq` (`openai/gpt-oss-20b`) and `AI_PROVIDER=ollama` (`qwen2.5:3b`) with concurrency limiting, bounded context, HTTP `429` quota-exhaustion handling, explicit `ChatMessage.replyTo` pairing, atomic `legacyMigrated` flag, interrupted generation recovery, and atomic session deletion. Fixed `AuthContext.jsx` and `client.js` so Render Free cold starts retry safe `GET` requests without logging users out.
