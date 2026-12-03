# Database Verification — Student Hub (Campus OS)

## 1. Connection & Readiness
- **Connection Module**: `server/config/db.js`
  - Loads `MONGODB_URI` from `server/.env` (preserved untouched).
  - Reuses a single Mongoose connection pool (`maxPoolSize: 10`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 45000`).
  - Never falls back silently to an in-memory database in runtime (`NODE_ENV !== 'test'`).
  - Attaches `connected`, `disconnected`, `reconnected`, and `error` listeners without logging credentials or connection strings.
- **Readiness Endpoint**: `GET /api/health` in `server/app.js`
  - Returns HTTP `200` (`{ status: 'ok', database: 'connected' }`) when `mongoose.connection.readyState === 1`, and HTTP `503` (`{ status: 'degraded', database: 'disconnected' }`) otherwise.
- **DNS Workaround**: Preserved `require('dns').setServers(['8.8.8.8', '1.1.1.1'])` in `server/index.js`, `server/scripts/createAdmin.js`, and `server/scripts/seed.js`.

## 2. Transactions & Atomicity
- `server/controllers/purchaseController.js` uses `mongoose.connection.transaction` with `mongoose.set('transactionAsyncLocalStorage', true)` (Mongoose `8.8.2`).
- `TransientTransactionError` / `WriteConflict` (code `112`) errors are rethrown inside handlers so Mongoose retries automatically, returning `409 Conflict` if retries exhaust.
- Notifications inside purchase workflows run with `throwOnError: true` inside the active transaction so notification write failures roll back the entire purchase mutation.

## 3. Schema & Index Audit
- `User`: unique indexes on `email` and `username`.
- `Like`: unique compound index `{ user: 1, post: 1 }`.
- `Bookmark`: unique compound index `{ user: 1, post: 1 }`.
- `PurchaseRequest`: unique partial index `{ listing: 1, buyer: 1 }` with `partialFilterExpression: { status: { $in: ['pending', 'approved'] } }`.
- `Conversation`: unique index on `purchaseRequest`.
- `Message`: unique partial index `{ conversation: 1, clientMessageId: 1 }` with `partialFilterExpression: { clientMessageId: { $type: 'string' } }`.
- `ChatMessage`: dedicated collection with `{ session: 1, createdAt: 1 }` and unique partial index `{ session: 1, clientRequestId: 1 }` (`partialFilterExpression: { clientRequestId: { $type: 'string' } }`).
- `Notification`: `{ recipient: 1, createdAt: -1 }`, `{ recipient: 1, isRead: 1, type: 1 }`, and unique partial index `{ dedupeKey: 1 }` (`partialFilterExpression: { dedupeKey: { $type: 'string' } }`).

## 4. Persistence & Atlas Verification Status
- **Isolated Replica-Set Integration Suite (`MongoMemoryReplSet`)**: **Passed (32/32 tests)** including concurrent transaction conflicts, index enforcement, and Mongoose disconnect/reconnect persistence.
- **Live MongoDB Atlas Read-Only Check (2026-12-03)**: **Blocked by environment** — connecting to the configured Atlas cluster from this environment returned `SSL alert number 80` (`tlsv1 alert internal error`), typically caused by Atlas IP Access List restrictions or network TLS filtering. Local `server/.env` was preserved untouched.
