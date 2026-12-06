const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath, override: false });
}

if (process.env.DNS_SERVERS && process.env.DNS_SERVERS.trim()) {
  const servers = process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean);
  if (servers.length > 0) require('dns').setServers(servers);
}

const { connectDB, disconnectDB } = require('../config/db');
const { User, MarketplaceListing } = require('../models');
const {
  processAndValidateImage,
  uploadBufferToGridFS,
  getGridFSBucket,
} = require('../services/gridfsService');

const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));

async function migrateImages({ apply = false } = {}) {
  await connectDB();
  const bucket = getGridFSBucket();

  const report = {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    avatarsFound: 0,
    avatarsMigrated: 0,
    listingImagesFound: 0,
    listingImagesMigrated: 0,
    missingFiles: [],
    errors: [],
  };

  try {
    // 1. Scan User avatars
    const users = await User.find({ avatarUrl: { $regex: '^/uploads/' } });
    for (const user of users) {
      report.avatarsFound += 1;
      const fileName = path.basename(user.avatarUrl);
      const localPath = path.resolve(uploadDir, fileName);

      if (!localPath.startsWith(uploadDir) || !fs.existsSync(localPath)) {
        report.missingFiles.push({ model: 'User', id: user._id.toString(), path: user.avatarUrl });
        continue;
      }

      const rawBuffer = fs.readFileSync(localPath);
      const optimized = await processAndValidateImage(rawBuffer, 'avatar');

      if (!apply) {
        console.log(`[Dry-Run] Would migrate User avatar ${user.avatarUrl} -> GridFS (${optimized.size} bytes WebP)`);
        continue;
      }

      // Check for duplicate migration by originalLocalPath metadata
      const existing = await bucket.find({ 'metadata.migratedFrom': user.avatarUrl, 'metadata.ownerId': user._id.toString() }).limit(1).toArray();
      let newUrl;
      if (existing.length > 0) {
        newUrl = `/api/images/${existing[0]._id.toString()}`;
      } else {
        const uploaded = await uploadBufferToGridFS({
          buffer: optimized.buffer,
          filename: `avatar-${user._id}-${crypto.randomUUID()}.webp`,
          contentType: 'image/webp',
          metadata: {
            ownerId: user._id.toString(),
            resourceType: 'avatar',
            resourceId: user._id.toString(),
            migratedFrom: user.avatarUrl,
          },
        });
        newUrl = uploaded.url;
      }

      user.avatarUrl = newUrl;
      await user.save();
      report.avatarsMigrated += 1;
    }

    // 2. Scan MarketplaceListing images
    const listings = await MarketplaceListing.find({ images: { $elemMatch: { $regex: '^/uploads/' } } });
    for (const listing of listings) {
      const updatedImages = [...listing.images];
      let changed = false;

      for (let i = 0; i < updatedImages.length; i++) {
        const imgUrl = updatedImages[i];
        if (!imgUrl || !imgUrl.startsWith('/uploads/')) continue;

        report.listingImagesFound += 1;
        const fileName = path.basename(imgUrl);
        const localPath = path.resolve(uploadDir, fileName);

        if (!localPath.startsWith(uploadDir) || !fs.existsSync(localPath)) {
          report.missingFiles.push({ model: 'MarketplaceListing', id: listing._id.toString(), path: imgUrl });
          continue;
        }

        const rawBuffer = fs.readFileSync(localPath);
        const optimized = await processAndValidateImage(rawBuffer, 'marketplace');

        if (!apply) {
          console.log(`[Dry-Run] Would migrate Listing ${listing._id} image ${imgUrl} -> GridFS (${optimized.size} bytes WebP)`);
          continue;
        }

        const existing = await bucket.find({ 'metadata.migratedFrom': imgUrl, 'metadata.resourceId': listing._id.toString() }).limit(1).toArray();
        let newUrl;
        if (existing.length > 0) {
          newUrl = `/api/images/${existing[0]._id.toString()}`;
        } else {
          const uploaded = await uploadBufferToGridFS({
            buffer: optimized.buffer,
            filename: `listing-${listing.seller}-${crypto.randomUUID()}.webp`,
            contentType: 'image/webp',
            metadata: {
              ownerId: listing.seller.toString(),
              resourceType: 'marketplace',
              resourceId: listing._id.toString(),
              migratedFrom: imgUrl,
            },
          });
          newUrl = uploaded.url;
        }

        updatedImages[i] = newUrl;
        changed = true;
        report.listingImagesMigrated += 1;
      }

      if (apply && changed) {
        listing.images = updatedImages;
        await listing.save();
      }
    }

    console.log('\n=== Image Migration Summary ===');
    console.log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  migrateImages({ apply })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[MigrateImages] Failed:', err.message);
      process.exit(1);
    });
}

module.exports = { migrateImages };
