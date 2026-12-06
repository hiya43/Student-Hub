const mongoose = require('mongoose');
const sharp = require('sharp');
const { Readable } = require('stream');

const MAX_CONCURRENT_IMAGE_JOBS = Math.max(1, parseInt(process.env.MAX_IMAGE_CONCURRENCY, 10) || 2);
let activeJobs = 0;
const waitQueue = [];

function acquireImageSlot() {
  if (activeJobs < MAX_CONCURRENT_IMAGE_JOBS) {
    activeJobs += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeJobs += 1;
      resolve();
    });
  });
}

function releaseImageSlot() {
  activeJobs = Math.max(0, activeJobs - 1);
  if (waitQueue.length > 0 && activeJobs < MAX_CONCURRENT_IMAGE_JOBS) {
    const next = waitQueue.shift();
    if (next) next();
  }
}

function getBucketName() {
  return (process.env.GRIDFS_BUCKET || 'images').trim() || 'images';
}

function getGridFSBucket() {
  if (!mongoose.connection || mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('Database connection is not ready for GridFS operations.');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: getBucketName(),
  });
}

/**
 * Magic-byte signature check on a Buffer for JPEG, PNG, and WebP.
 */
function hasValidImageBufferSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true;
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }

  return false;
}

/**
 * Validates actual image decoding, strips EXIF/location metadata, preserves aspect ratio,
 * prevents upscaling, and compresses to WebP with bounded concurrency.
 */
async function processAndValidateImage(inputBuffer, preset = 'marketplace') {
  if (!hasValidImageBufferSignature(inputBuffer)) {
    const err = new Error(
      'Uploaded file failed image signature verification. Please upload a valid JPEG, PNG, or WebP file.'
    );
    err.statusCode = 400;
    throw err;
  }

  const maxDim = preset === 'avatar' ? 400 : 1200;
  const quality = preset === 'avatar' ? 75 : 75;

  await acquireImageSlot();
  try {
    const image = sharp(inputBuffer, {
      limitInputPixels: 25_000_000, // Prevent decompression bomb / memory exhaustion
      failOn: 'error',
    });

    const meta = await image.metadata();
    if (!meta || !meta.width || !meta.height || meta.width > 10000 || meta.height > 10000) {
      const err = new Error('Invalid image dimensions or corrupted image file.');
      err.statusCode = 400;
      throw err;
    }

    if (!['jpeg', 'png', 'webp'].includes(meta.format)) {
      const err = new Error('Invalid image format. Only JPEG, PNG, and WebP images are permitted.');
      err.statusCode = 400;
      throw err;
    }

    // .rotate() auto-orients pixels before stripping EXIF metadata (no .withMetadata() call)
    const outputBuffer = await image
      .rotate()
      .resize({
        width: maxDim,
        height: maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 4 })
      .toBuffer();

    return {
      buffer: outputBuffer,
      contentType: 'image/webp',
      size: outputBuffer.length,
    };
  } catch (err) {
    if (err.statusCode) throw err;
    const wrapped = new Error('Invalid or corrupted image file could not be processed.');
    wrapped.statusCode = 400;
    throw wrapped;
  } finally {
    releaseImageSlot();
  }
}

/**
 * Checks MongoDB storage usage against conservative M0 free-tier threshold (460 MB of 512 MB).
 */
async function assertStorageQuotaAvailable(incomingBytes = 0) {
  if (!mongoose.connection || mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('Database connection is not ready.');
  }

  const parsedMaxMb = parseFloat(process.env.MAX_DB_STORAGE_MB);
  const defaultMb = 460;
  const maxDbMb =
    process.env.NODE_ENV === 'test' && !Number.isNaN(parsedMaxMb) && parsedMaxMb > 0
      ? parsedMaxMb
      : Math.max(10, parsedMaxMb || defaultMb);
  const maxBytes = maxDbMb * 1024 * 1024;

  try {
    const stats = await mongoose.connection.db.stats();
    const logicalBytes = Number(stats.dataSize || 0) + Number(stats.indexSize || 0);
    if (logicalBytes + incomingBytes > maxBytes) {
      const err = new Error(
        'Database storage quota is nearly full. Additional image uploads are temporarily restricted to preserve existing records.'
      );
      err.statusCode = 507;
      err.code = 'STORAGE_QUOTA_EXCEEDED';
      throw err;
    }
  } catch (err) {
    if (err.code === 'STORAGE_QUOTA_EXCEEDED') throw err;
    // Do not block uploads if stats() command is unsupported on a test shim
    console.warn('[GridFS] Storage stats check skipped:', err.message);
  }
}

async function uploadBufferToGridFS({ buffer, filename, contentType = 'image/webp', metadata = {} }) {
  await assertStorageQuotaAvailable(buffer.length);
  const bucket = getGridFSBucket();

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(filename, {
      contentType,
      metadata: {
        ...metadata,
        contentType,
        size: buffer.length,
        uploadedAt: new Date(),
      },
    });

    const readable = Readable.from(buffer);
    uploadStream.on('error', (err) => reject(err));
    uploadStream.on('finish', () => {
      const fileId = uploadStream.id.toString();
      resolve({
        fileId,
        url: `/api/images/${fileId}`,
        size: buffer.length,
        contentType,
      });
    });

    readable.pipe(uploadStream);
  });
}

function extractGridFsFileId(urlOrId) {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();
  if (mongoose.Types.ObjectId.isValid(trimmed) && /^[a-fA-F0-9]{24}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(/\/api\/images\/([a-fA-F0-9]{24})(?:[/?#]|$)/);
  return match ? match[1] : null;
}

async function deleteGridFsFileById(fileId) {
  if (!fileId || !mongoose.Types.ObjectId.isValid(fileId)) return false;
  try {
    const bucket = getGridFSBucket();
    await bucket.delete(new mongoose.Types.ObjectId(fileId));
    return true;
  } catch (err) {
    // Ignore missing file errors
    if (err && /FileNotFound/i.test(err.message)) return false;
    console.warn(`[GridFS] Failed to delete file ${fileId}:`, err.message);
    return false;
  }
}

/**
 * Safely deletes GridFS images only if no active User or MarketplaceListing still references them.
 */
async function cleanupGridFsUrls(urls = []) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const { User, MarketplaceListing } = require('../models');

  for (const url of urls) {
    const fileId = extractGridFsFileId(url);
    if (!fileId) continue;
    const canonicalUrl = `/api/images/${fileId}`;

    try {
      const [listingRef, userRef] = await Promise.all([
        MarketplaceListing.exists({ images: canonicalUrl, isDeleted: false }),
        User.exists({ avatarUrl: canonicalUrl }),
      ]);
      if (!listingRef && !userRef) {
        await deleteGridFsFileById(fileId);
      }
    } catch (err) {
      console.warn('[GridFS] Reference check failed during cleanup:', err.message);
    }
  }
}

module.exports = {
  getBucketName,
  getGridFSBucket,
  hasValidImageBufferSignature,
  processAndValidateImage,
  assertStorageQuotaAvailable,
  uploadBufferToGridFS,
  extractGridFsFileId,
  deleteGridFsFileById,
  cleanupGridFsUrls,
};
