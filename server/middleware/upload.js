const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Storage engine with safe UUID filenames preventing path traversal
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const cleanExt = path.extname(path.basename(file.originalname)).toLowerCase();
    const uuid = crypto.randomUUID();
    cb(null, `${Date.now()}-${uuid}${cleanExt}`);
  },
});

const imageFilter = (req, file, cb) => {
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedMimeTypes.includes(file.mimetype) && allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid image format. Only JPEG, PNG, and WebP images are permitted.'));
  }
};

const uploadMarketplaceImages = multer({
  storage,
  fileFilter: imageFilter,
  limits: {
    fileSize: (parseInt(process.env.MAX_IMAGE_SIZE_MB, 10) || 5) * 1024 * 1024,
    files: 5,
  },
});

const uploadAvatarImage = multer({
  storage,
  fileFilter: imageFilter,
  limits: {
    fileSize: (parseInt(process.env.MAX_IMAGE_SIZE_MB, 10) || 5) * 1024 * 1024,
    files: 1,
  },
});

/**
 * Magic-byte signature check for JPEG, PNG, and WebP.
 * Prevents spoofed extensions or malicious binaries disguised as images.
 */
function hasValidImageSignature(filePath) {
  try {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(uploadDir)) return false;

    const fd = fs.openSync(resolved, 'r');
    const buffer = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buffer, 0, 12, 0);
    fs.closeSync(fd);

    if (bytesRead < 4) return false;

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return true;
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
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
      bytesRead >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return true;
    }

    return false;
  } catch (err) {
    return false;
  }
}

/**
 * Express middleware to verify magic bytes on all uploaded marketplace images.
 * Deletes all uploaded files in the request if any single file fails signature verification.
 */
function validateUploadedImageSignatures(req, res, next) {
  const files = req.files && req.files.length > 0 ? req.files : req.file ? [req.file] : [];
  if (files.length === 0) return next();

  for (const file of files) {
    if (!hasValidImageSignature(file.path)) {
      cleanupUploadedFiles(files.map((f) => `/uploads/${f.filename}`));
      return res.status(400).json({
        error: 'Uploaded file failed image signature verification. Please upload a valid JPEG, PNG, or WebP file.',
      });
    }
  }
  next();
}

/**
 * Safely deletes uploaded files from UPLOAD_DIR, preventing path traversal.
 */
function cleanupUploadedFiles(fileUrls = []) {
  for (const url of fileUrls) {
    if (!url || typeof url !== 'string') continue;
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

module.exports = {
  uploadMarketplaceImages,
  uploadAvatarImage,
  validateUploadedImageSignatures,
  cleanupUploadedFiles,
  hasValidImageSignature,
  uploadDir,
};
