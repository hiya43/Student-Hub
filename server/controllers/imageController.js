const mongoose = require('mongoose');
const { getGridFSBucket } = require('../services/gridfsService');
const { MarketplaceListing, User } = require('../models');

exports.getImage = async (req, res) => {
  try {
    const { fileId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(fileId) || !/^[a-fA-F0-9]{24}$/.test(fileId)) {
      return res.status(400).json({ error: 'Invalid image ID.' });
    }

    const objectId = new mongoose.Types.ObjectId(fileId);
    const bucket = getGridFSBucket();
    const files = await bucket.find({ _id: objectId }).limit(1).toArray();

    if (!files || files.length === 0) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const file = files[0];
    const meta = file.metadata || {};
    const resourceType = meta.resourceType || '';
    const canonicalUrl = `/api/images/${fileId}`;
    const requesterId = req.user?._id?.toString() || null;
    const isAdmin = req.user?.role === 'admin';
    const isOwner = Boolean(requesterId && meta.ownerId && String(meta.ownerId) === requesterId);

    // Enforce visibility & prevent arbitrary file retrieval
    if (resourceType === 'marketplace') {
      if (!isOwner && !isAdmin) {
        const activeListing = await MarketplaceListing.findOne({
          images: canonicalUrl,
          isDeleted: false,
          status: { $ne: 'removed' },
        }).select('_id');
        if (!activeListing) {
          return res.status(404).json({ error: 'Image not found.' });
        }
      }
    } else if (resourceType === 'avatar') {
      if (!isOwner && !isAdmin) {
        const activeUser = await User.findOne({
          avatarUrl: canonicalUrl,
          suspended: false,
        }).select('_id');
        if (!activeUser) {
          return res.status(404).json({ error: 'Image not found.' });
        }
      }
    } else if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const contentType = file.contentType || meta.contentType || 'image/webp';
    res.setHeader('Content-Type', contentType);
    if (typeof file.length === 'number') {
      res.setHeader('Content-Length', String(file.length));
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    const downloadStream = bucket.openDownloadStream(objectId);
    downloadStream.on('error', (err) => {
      console.error('[ImageController.getImage] Stream error:', err.message);
      if (!res.headersSent) {
        res.status(404).json({ error: 'Image stream unavailable.' });
      } else {
        res.end();
      }
    });

    return downloadStream.pipe(res);
  } catch (err) {
    console.error('[ImageController.getImage] Error:', err.message);
    return res.status(500).json({ error: 'Failed to retrieve image.' });
  }
};
