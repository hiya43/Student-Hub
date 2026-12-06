# API Route Inventory

## `/api/health`
- `GET /api/health` — Returns HTTP `200` (`status: 'ok'`, `database: 'connected'`, `storage: 'gridfs'`, `aiProvider`) when MongoDB is ready, or HTTP `503` when disconnected.

## `/api/images`
- `GET /api/images/:fileId` — Streams optimized WebP image from MongoDB GridFS (`images` bucket) with `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: immutable`, and resource visibility enforcement.

## `/api/auth`
- `POST /api/auth/register` — Register student account (never admin)
- `POST /api/auth/login` — Student/general login
- `POST /api/auth/admin-login` — Admin-only login
- `POST /api/auth/logout` — Clear auth cookie
- `GET /api/auth/me` — Current authenticated user
- `PUT /api/auth/me` — Update profile fields, notification preferences, or password
- `POST /api/auth/me/avatar` — Upload profile picture to GridFS (JPEG/PNG/WebP validated, compressed to max 400×400 WebP, safe replacement)

## `/api/posts`
- `GET /api/posts` — List discussions (filter by tag, search, sort)
- `GET /api/posts/saved` — Bookmarked discussions
- `GET /api/posts/:id` — Discussion details & comments
- `POST /api/posts` — Create discussion (named or anonymous)
- `PUT /api/posts/:id` — Edit own discussion
- `DELETE /api/posts/:id` — Soft-delete own discussion (or admin moderation)
- `POST /api/posts/:id/like` — Toggle like
- `POST /api/posts/:id/bookmark` — Toggle bookmark
- `POST /api/posts/:id/resolve` — Toggle resolved status (author only)
- `POST /api/posts/:id/comments` — Add comment or reply (grouped notifications)
- `PUT /api/posts/:id/comments/:commentId` — Edit own comment
- `DELETE /api/posts/:id/comments/:commentId` — Delete own comment (or admin)
- `POST /api/posts/:id/comments/:commentId/helpful` — Mark helpful answer (post author only)
- `POST /api/posts/:id/report` — Report discussion
- `POST /api/posts/:id/comments/:commentId/report` — Report comment

## `/api/marketplace`
- `GET /api/marketplace` — Browse listings with search, category, condition, status, price, sort
- `GET /api/marketplace/my-listings` — Seller's listings enriched with request counts
- `GET /api/marketplace/seller-requests` — Incoming purchase requests
- `GET /api/marketplace/buyer-requests` — Outgoing purchase requests
- `GET /api/marketplace/:id` — Listing details
- `POST /api/marketplace` — Create listing with 1–3 validated WebP GridFS images
- `PUT /api/marketplace/:id` — Update available listing (safe GridFS image replacement)
- `DELETE /api/marketplace/:id` — Atomically delete available listing (or admin moderated removal) & clean up GridFS images post-commit
- `PUT /api/marketplace/:id/status` — Enforce listing state machine (sellers cannot bypass purchase workflow)
- `POST /api/marketplace/:id/report` — Report listing
- `POST /api/marketplace/requests` — Submit purchase request
- `PUT /api/marketplace/requests/:id/approve` — Accept request atomically & create transaction chat
- `PUT /api/marketplace/requests/:id/reject` — Reject pending request
- `PUT /api/marketplace/requests/:id/complete` — Mark accepted transaction completed (sold + read-only chat)
- `PUT /api/marketplace/requests/:id/cancel` — Cancel pending/accepted request & release reservation

## `/api/messages`
- `GET /api/messages/conversations` — List accepted/historical transaction conversations with unread counts
- `GET /api/messages/conversations/:id` — Get messages & mark unread messages + message notifications read
- `POST /api/messages/conversations/:id/block` — Block/unblock conversation
- `POST /api/messages/send` — Send message in active accepted transaction
- `POST /api/messages/report` — Report specific message

## `/api/notifications`
- `GET /api/notifications` — Paginated notifications (`?filter=all|unread`) + aggregate badge summary
- `GET /api/notifications/summary` — Unread counts & authoritative `pendingIncomingRequests`
- `PUT /api/notifications/preferences` — Update `discussionComments`, `marketplaceMessages`, `announcements`
- `PUT /api/notifications/read-all` — Mark all notifications read with `readAt`
- `PUT /api/notifications/:id/read` — Mark single notification read with `readAt`
- `DELETE /api/notifications/read` — Clear all read notifications
- `DELETE /api/notifications/:id` — Delete individual notification

## `/api/directory`
- `GET /api/directory/students` — Search/filter public student & senior profiles
- `GET /api/directory/students/:id` — Public student profile
- `POST /api/directory/students/:id/report` — Report student profile

## `/api/chat`
- `GET /api/chat/status` — Active AI provider (`groq` or `ollama`) & model health
- `GET /api/chat/sessions` — List user's AI chat sessions
- `POST /api/chat/sessions` — Create AI chat session
- `GET /api/chat/sessions/:id` — Load AI chat session (with interrupted generation recovery)
- `DELETE /api/chat/sessions/:id` — Atomically delete AI chat session & messages
- `POST /api/chat/message` — Send prompt to active AI provider with safe public campus retrieval
- `POST /api/chat/sessions/:sessionId/messages/:messageId/retry` — Retry failed generation without duplicating prompt

## `/api/admin`
- `GET /api/admin/stats` — Real MongoDB platform statistics
- `GET /api/admin/analytics` — Time-series & category aggregations (without `dailyActiveUsers`)
- `GET /api/admin/analytics/csv` — CSV export of aggregate analytics
- `GET /api/admin/users` — Search & filter users
- `PUT /api/admin/users/:id/suspend` — Suspend or restore student account
- `POST /api/admin/users/:id/warn` — Issue formal warning
- `GET /api/admin/reports` — Moderation report queue
- `PUT /api/admin/reports/:id` — Resolve report & optionally remove content
- `POST /api/admin/unmask-author` — Audited reveal of anonymous post author
- `GET /api/admin/community` — List community posts for moderation
- `GET /api/admin/marketplace` — List marketplace items with transaction metadata
- `POST /api/admin/announcements` — Broadcast announcement notification (respecting user preferences)
- `GET /api/admin/audit-logs` — Persistent administrative audit trail
- `GET /api/admin/system-health` — MongoDB, AI provider, and Node.js diagnostics
