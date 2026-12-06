# Storage Verification — MongoDB GridFS & Image Optimization

## 1. Architecture
- **Provider:** MongoDB Native `GridFSBucket` (`bucketName: 'images'`, configurable via `GRIDFS_BUCKET`) reusing the single Mongoose connection in `server/services/gridfsService.js`.
- **No Local Production Disk:** `multer.memoryStorage()` holds bounded upload buffers (max 5 MB per file, max 3 marketplace images per listing, max 1 avatar per request). Local `server/uploads/` is never used for new uploads.
- **Optimization (`sharp`):**
  - Magic-byte signature check (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF....WEBP`) + actual Sharp image decoding (`limitInputPixels: 25_000_000`, `failOn: 'error'`).
  - Auto-orients via `.rotate()` and strips all EXIF/GPS metadata.
  - Resizes without upscaling (`withoutEnlargement: true`, `fit: 'inside'`): **1200×1200** max for marketplace listings, **400×400** max for avatars.
  - Converts to **WebP** (quality `75`), bounded to `MAX_IMAGE_CONCURRENCY=2` concurrent jobs to protect Render Free's 512 MB RAM.

## 2. Secure Delivery & Safe Replacement
- **Endpoint:** `GET /api/images/:fileId` (`server/controllers/imageController.js`, `server/routes/images.js`).
- Enforces `ObjectId` validation (`400`), missing file (`404`), resource visibility rules (deleted listing or suspended user images hidden from unrelated callers), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, and `Cache-Control: public, max-age=31536000, immutable`.
- **Safe Replacement Sequence (`authController.uploadAvatar`, `marketplaceController.updateListing`):**
  1. Validate & optimize replacement image.
  2. Check Atlas M0 storage quota (`MAX_DB_STORAGE_MB=460` of 512 MB limit).
  3. Upload new image to GridFS.
  4. Update MongoDB application document.
  5. Delete old GridFS file only AFTER DB update succeeds and only if no other active document references it.
  6. If DB update fails, delete the newly uploaded orphaned GridFS file and preserve the original image.

## 3. Migration Script
- `server/scripts/migrateImagesToGridfs.js` supports `--dry-run` (default) and `--apply`, migrating legacy `/uploads/...` references into GridFS without fabricating missing files.
