# Notification Verification — Student Hub (Campus OS)

## 1. Meaningful Notification Policy
- **Generated for:**
  - Marketplace: new purchase request, request accepted, request rejected, transaction cancelled, transaction completed, new unread marketplace message.
  - Discussions: comment on user's discussion, direct reply to user's comment (preserving anonymous author privacy).
  - Moderation & Announcements: content removed/restricted, report resolved (`upheld`/`dismissed`), new reports to admins, official announcements.
- **Permanently Removed:**
  - Trivial `'like'` notifications removed from `postController.toggleLike` and blocked in `notificationService.createNotification`.
  - No notifications for bookmarks, profile views/updates, login/logout, polling, or self-interactions.

## 2. Durable Deduplication & Grouping
- **Durable Event Deduplication (`NotificationEvent`):** `eventKey` unique index ensures a historical event is never recreated or re-counted even if the user deletes the `Notification` document.
- **Atomic Unread Grouping:** Partial unique index `{ recipient: 1, groupKey: 1 }` (`partialFilterExpression: { isRead: false, groupKey: { $type: 'string' } }`) consolidates unread purchase requests per listing, unread messages per conversation, unread comments per discussion, unread replies per comment, and admin reports per reported resource.
- **Independent Marketplace Badge:** `summary.pendingIncomingRequests` is aggregated directly from active `PurchaseRequest` (`status: 'pending'`) joined with non-deleted `available` `MarketplaceListing`s — independent of notification read status.

## 3. User Controls & Polling Optimization
- **Preferences:** `User.notificationPreferences` (`discussionComments`, `marketplaceMessages`, `announcements`) configurable in Settings (`PUT /api/notifications/preferences`). Essential transaction and moderation alerts stay enabled.
- **UI & API:** All/Unread filters, mark single/all read, delete single (`DELETE /api/notifications/:id`), clear read (`DELETE /api/notifications/read`), 25s visibility-paused polling with `AbortController`, and cross-tab `storage` sync.
- **Legacy Cleanup:** `server/scripts/cleanupDuplicateNotifications.js` (`--dry-run` / `--apply`).
