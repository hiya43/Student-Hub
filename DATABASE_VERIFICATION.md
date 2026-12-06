# Database Verification — Student Hub (Campus OS)

## 1. Connection & Readiness
- **Connection Module**: `server/config/db.js`
  - Loads `MONGODB_URI` from environment variables (Render env vars take precedence over `server/.env`).
  - Uses bounded startup retries (3 attempts with exponential backoff), `maxPoolSize: 10`, `minPoolSize: 1`, `serverSelectionTimeoutMS: 10000`, `socketTimeoutMS: 45000`.
  - Never falls back to `MongoMemoryServer`, SQLite, or JSON storage in runtime (`NODE_ENV !== 'test'`).
  - Removed unconditional `dns.setServers(['8.8.8.8', '1.1.1.1'])`; optional `DNS_SERVERS` supported for local dev only.
  - Sanitizes error logs (credentials/URIs are redacted) and classifies Atlas TLS/IP Access List vs DNS SRV vs Auth errors.
- **Readiness Endpoint**: `GET /api/health` in `server/app.js`
  - Returns HTTP `200` (`status: 'ok'`, `database: 'connected'`, `storage: 'gridfs'`, `aiProvider`) when ready, and HTTP `503` (`status: 'degraded'`, `database: 'disconnected'`) when unavailable.

## 2. Transactions, GridFS & Indexes
- **Transactions**: `purchaseController.js`, `marketplaceController.deleteListing`, `adminController.updateReport`, and `chatController.deleteSession` use `mongoose.connection.transaction` with `transactionAsyncLocalStorage: true`.
- **GridFS**: `images` bucket (`images.files`, `images.chunks`) reuses the single Mongoose connection; Atlas M0 512 MB limit is guarded at `460 MB` (`MAX_DB_STORAGE_MB=460`).
- **Key Indexes**:
  - `User`: unique `email`, `username`.
  - `PurchaseRequest`: unique partial `{ listing: 1, buyer: 1 }` (`status in ['pending', 'approved']`).
  - `Conversation`: unique `purchaseRequest`.
  - `NotificationEvent`: unique `eventKey` (durable deduplication).
  - `Notification`: unique partial `dedupeKey` and unique partial `{ recipient: 1, groupKey: 1 }` (`isRead: false`).
  - `ChatMessage`: `replyTo` index and unique partial `{ session: 1, clientRequestId: 1 }`.

## 3. Live Atlas Diagnostic Observed (2026-12-03)
- **DNS SRV Resolution (`cluster0.xwnh5xx.mongodb.net`)**: **PASSED** (`OK (3 records)` via default system DNS without overrides).
- **Direct Atlas Connection**: **BLOCKED BY ATLAS IP ACCESS LIST / CLUSTER STATE** — Atlas shards (`ac-2091frp-shard-00-00..02.xwnh5xx.mongodb.net:27017`) returned `SSL alert number 80` (`tlsv1 alert internal error`), which occurs when the current public IP is not whitelisted in MongoDB Atlas **Network Access** or the cluster is paused. Local `server/.env` was preserved untouched.
