const multer = require('multer');
const path = require('path');
const fs = require('fs');
const {
  hasValidImageBufferSignature,
  processAndValidateImage,
  cleanupGridFsUrls,
} = require('../services/gridfsService');

const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));

const MAX_IMAGE_SIZE_BYTES = (parseInt(process.env.MAX_IMAGE_SIZE_MB, 10) || 5) * 1024 * 1024;
const MAX_MARKETPLACE_IMAGES = Math.min(5, Math.max(1, parseInt(process.env.MAX_MARKETPLACE_IMAGES, 10) || 3));

const imageFilter = (req, file, cb) => {
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
  const ext = path.extname(path.basename(file.originalname || '')).toLowerCase();

  if (allowedMimeTypes.includes(file.mimetype) && allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    const err = new Error('Invalid image format. Only JPEG, PNG, and WebP images are permitted.');
    err.statusCode = 400;
    cb(err);
  }
};

// Bounded memory storage — images are validated, resized/compressed with Sharp, and streamed to MongoDB GridFS
const memoryStorage = multer.memoryStorage();

const uploadMarketplaceImages = multer({
  storage: memoryStorage,
  fileFilter: imageFilter,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: MAX_MARKETPLACE_IMAGES,
  },
});

const uploadAvatarImage = multer({
  storage: memoryStorage,
  fileFilter: imageFilter,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
});

/**
 * Validates magic-byte signatures and decodes/optimizes uploaded images into WebP buffers.
 */
function createImageValidationMiddleware(preset = 'marketplace') {
  return async (req, res, next) => {
    const files = req.files && req.files.length > 0 ? req.files : req.file ? [req.file] : [];
    if (files.length === 0) return next();

    try {
      const processed = [];
      for (const file of files) {
        if (!hasValidImageBufferSignature(file.buffer)) {
          return res.status(400).json({
            error:
              'Uploaded file failed image signature verification. Please upload a valid JPEG, PNG, or WebP file.',
          });
        }
        const optimized = await processAndValidateImage(file.buffer, preset);
        processed.push({
          ...file,
          buffer: optimized.buffer,
          size: optimized.size,
          mimetype: optimized.contentType,
          optimized: true,
        });
      }

      if (req.file) {
        req.file = processed[0];
      } else {
        req.files = processed;
      }
      return next();
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        error: err.message || 'Uploaded file could not be verified as a valid image.',
      });
    }
  };
}

const validateUploadedImageSignatures = createImageValidationMiddleware('marketplace');
const validateUploadedAvatarSignature = createImageValidationMiddleware('avatar');

/**
 * Safely deletes GridFS or legacy local uploaded files.
 */
async function cleanupUploadedFiles(fileUrls = []) {
  const gridFsUrls = [];
  for (const url of fileUrls) {
    if (!url || typeof url !== 'string') continue;
    if (url.startsWith('/api/images/')) {
      gridFsUrls.push(url);
      continue;
    }
    if (url.startsWith('/uploads/')) {
      const baseName = path.basename(url);
      if (!baseName || baseName.startsWith('sample-')) continue;
      const targetPath = path.resolve(uploadDir, baseName);
      if (targetPath.startsWith(uploadDir) && fs.existsSync(targetPath)) {
        try {
          fs.unlinkSync(targetPath);
        } catch {}
      }
    }
  }
  if (gridFsUrls.length > 0) {
    await cleanupGridFsUrls(gridFsUrls);
  }
}

module.exports = {
  uploadMarketplaceImages,
  uploadAvatarImage,
  validateUploadedImageSignatures,
  validateUploadedAvatarSignature,
  cleanupUploadedFiles,
  hasValidImageBufferSignature,
  MAX_MARKETPLACE_IMAGES,
  uploadDir,
};
