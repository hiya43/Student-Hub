const mongoose = require('mongoose');
const crypto = require('crypto');
const { MarketplaceListing, Report, PurchaseRequest } = require('../models');
const { moderateRemoveListing } = require('../services/marketplaceModerationService');
const { cleanupUploadedFiles, MAX_MARKETPLACE_IMAGES } = require('../middleware/upload');
const { uploadBufferToGridFS, deleteGridFsFileById, getGridFSBucket, extractGridFsFileId } = require('../services/gridfsService');
const { notifyAdminsOfReport } = require('../services/notificationService');

async function uploadMarketplaceBuffersToGridFS(files = [], ownerId) {
  const uploaded = [];
  try {
    for (const file of files) {
      const filename = `listing-${ownerId}-${Date.now()}-${crypto.randomUUID()}.webp`;
      const res = await uploadBufferToGridFS({
        buffer: file.buffer,
        filename,
        contentType: file.mimetype || 'image/webp',
        metadata: {
          ownerId: ownerId.toString(),
          resourceType: 'marketplace',
        },
      });
      uploaded.push(res);
    }
    return uploaded;
  } catch (err) {
    // Rollback partial uploads
    for (const item of uploaded) {
      await deleteGridFsFileById(item.fileId);
    }
    throw err;
  }
}

exports.listListings = async (req, res) => {
  try {
    const {
      category,
      condition,
      status = 'available',
      search,
      minPrice,
      maxPrice,
      sort = 'latest',
      page = 1,
      limit = 24,
    } = req.query;

    const filter = { isDeleted: false };

    if (category && category !== 'All') {
      filter.category = category;
    }

    if (condition && condition !== 'All') {
      filter.condition = condition;
    }

    if (status && status.toLowerCase() !== 'all') {
      filter.status = status.toLowerCase();
    } else {
      filter.status = { $ne: 'removed' };
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};
      if (minPrice !== '' && minPrice !== undefined && !isNaN(Number(minPrice))) {
        filter.price.$gte = Number(minPrice);
      }
      if (maxPrice !== '' && maxPrice !== undefined && !isNaN(Number(maxPrice))) {
        filter.price.$lte = Number(maxPrice);
      }
      if (Object.keys(filter.price).length === 0) delete filter.price;
    }

    if (search && search.trim()) {
      const safeSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const s = new RegExp(safeSearch, 'i');
      filter.$or = [{ title: s }, { description: s }, { category: s }, { additionalInfo: s }];
    }

    let sortOptions = { createdAt: -1 };
    if (sort === 'price_asc') sortOptions = { price: 1, createdAt: -1 };
    if (sort === 'price_desc') sortOptions = { price: -1, createdAt: -1 };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 24));
    const skip = (pageNum - 1) * limitNum;

    const total = await MarketplaceListing.countDocuments(filter);
    const listings = await MarketplaceListing.find(filter)
      .populate('seller', 'name username department year avatarUrl bio')
      .populate('buyerApproved', 'name username')
      .sort(sortOptions)
      .skip(skip)
      .limit(limitNum);

    const requestingUserId = req.user ? req.user._id : null;
    const safeListings = listings.map((item) => item.toSafeObject(requestingUserId));

    return res.json({
      items: safeListings,
      pagination: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    console.error('[MarketplaceController.listListings] Error:', err);
    return res.status(500).json({ error: 'Failed to retrieve marketplace items.' });
  }
};

exports.getListingById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid listing ID.' });
    }

    const listing = await MarketplaceListing.findOne({ _id: req.params.id, isDeleted: false })
      .populate('seller', 'name username department year avatarUrl bio lastActive')
      .populate('buyerApproved', 'name username department year');

    if (!listing) {
      return res.status(404).json({ error: 'Marketplace listing not found.' });
    }

    const requestingUserId = req.user ? req.user._id : null;
    const safeItem = listing.toSafeObject(requestingUserId);

    if (requestingUserId) {
      const existingReq = await PurchaseRequest.findOne({
        listing: listing._id,
        buyer: requestingUserId,
        status: { $in: ['pending', 'approved', 'completed'] },
      });
      safeItem.myPurchaseRequest = existingReq || null;
    }

    return res.json({ item: safeItem });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve listing.' });
  }
};

exports.createListing = async (req, res) => {
  let uploadedFiles = [];
  try {
    const { title, description, category, condition, price, additionalInfo } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Product title is required.' });
    }

    if (!description || !description.trim()) {
      return res.status(400).json({ error: 'Product description is required.' });
    }

    if (!category) {
      return res.status(400).json({ error: 'Category is required.' });
    }

    if (price === undefined || price === '' || isNaN(Number(price)) || Number(price) < 0) {
      return res.status(400).json({ error: 'A valid price in INR (0 or greater) is required.' });
    }

    let images = [];
    if (req.files && req.files.length > 0) {
      if (req.files.length > MAX_MARKETPLACE_IMAGES) {
        return res.status(400).json({ error: `Maximum ${MAX_MARKETPLACE_IMAGES} images are allowed per listing.` });
      }
      uploadedFiles = await uploadMarketplaceBuffersToGridFS(req.files, req.user._id);
      images = uploadedFiles.map((f) => f.url);
    } else if (req.body.images) {
      const provided = Array.isArray(req.body.images) ? req.body.images : [req.body.images];
      if (provided.some((img) => typeof img === 'string' && img.trim().toLowerCase().startsWith('data:'))) {
        return res.status(400).json({ error: 'Base64 image strings are not allowed. Upload image files instead.' });
      }
      // Verify any supplied GridFS image URL belongs to the current user
      const bucket = getGridFSBucket();
      for (const img of provided) {
        const fileId = extractGridFsFileId(img);
        if (!fileId) {
          return res.status(400).json({ error: 'External or arbitrary image URLs are not allowed. Upload image files instead.' });
        }
        const docs = await bucket.find({ _id: new mongoose.Types.ObjectId(fileId) }).limit(1).toArray();
        if (!docs.length || String(docs[0].metadata?.ownerId) !== req.user._id.toString()) {
          return res.status(403).json({ error: 'You cannot attach another user\'s uploaded image.' });
        }
        images.push(`/api/images/${fileId}`);
      }
    }

    if (images.length === 0) {
      return res.status(400).json({ error: 'At least one product image is required.' });
    }
    if (images.length > MAX_MARKETPLACE_IMAGES) {
      for (const f of uploadedFiles) await deleteGridFsFileById(f.fileId);
      return res.status(400).json({ error: `Maximum ${MAX_MARKETPLACE_IMAGES} images are allowed per listing.` });
    }

    const listing = await MarketplaceListing.create({
      seller: req.user._id,
      title: title.trim(),
      description: description.trim(),
      category,
      condition: condition || 'Gently Used',
      price: Number(price),
      images,
      additionalInfo: (additionalInfo || '').trim(),
      status: 'available',
    });

    await listing.populate('seller', 'name username department year avatarUrl bio');

    return res.status(201).json({
      message: 'Listing published successfully.',
      item: listing.toSafeObject(req.user._id),
    });
  } catch (err) {
    for (const f of uploadedFiles) {
      await deleteGridFsFileById(f.fileId);
    }
    if (err.code === 'STORAGE_QUOTA_EXCEEDED') {
      return res.status(507).json({ error: err.message });
    }
    console.error('[MarketplaceController.createListing] Error:', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to create marketplace listing.' });
  }
};

exports.updateListing = async (req, res) => {
  let uploadedReplacementFiles = [];
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid listing ID.' });
    }

    const listing = await MarketplaceListing.findOne({ _id: req.params.id, isDeleted: false });
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }

    if (listing.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Not authorized to edit this listing.' });
    }

    if (listing.status !== 'available') {
      return res.status(400).json({
        error: `Cannot edit listing while it is ${listing.status}. Cancel or complete the active transaction first.`,
      });
    }

    const { title, description, category, condition, price, additionalInfo } = req.body;

    if (title !== undefined && title.trim()) listing.title = title.trim();
    if (description !== undefined && description.trim()) listing.description = description.trim();
    if (category !== undefined) listing.category = category;
    if (condition !== undefined) listing.condition = condition;
    if (price !== undefined && !isNaN(Number(price)) && Number(price) >= 0) listing.price = Number(price);
    if (additionalInfo !== undefined) listing.additionalInfo = additionalInfo.trim();

    const oldImages = [...listing.images];
    if (req.files && req.files.length > 0) {
      if (req.files.length > MAX_MARKETPLACE_IMAGES) {
        return res.status(400).json({ error: `Maximum ${MAX_MARKETPLACE_IMAGES} images are allowed per listing.` });
      }
      // Step 1 & 2: Upload new images to GridFS before modifying DB
      uploadedReplacementFiles = await uploadMarketplaceBuffersToGridFS(req.files, req.user._id);
      listing.images = uploadedReplacementFiles.map((f) => f.url);
    }

    // Step 3 & 4: Confirm DB update succeeds before deleting old images
    await listing.save();

    if (uploadedReplacementFiles.length > 0) {
      await cleanupUploadedFiles(oldImages);
    }

    await listing.populate('seller', 'name username department year avatarUrl bio');

    return res.json({
      message: 'Listing updated.',
      item: listing.toSafeObject(req.user._id),
    });
  } catch (err) {
    // DB update failed -> remove newly uploaded orphaned files and preserve old images
    for (const f of uploadedReplacementFiles) {
      await deleteGridFsFileById(f.fileId);
    }
    if (err.code === 'STORAGE_QUOTA_EXCEEDED') {
      return res.status(507).json({ error: err.message });
    }
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to update listing.' });
  }
};

exports.deleteListing = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid listing ID.' });
    }

    const listing = await MarketplaceListing.findOne({ _id: req.params.id, isDeleted: false });
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }

    const isOwner = listing.seller.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to delete this listing.' });
    }

    if (isOwner && !isAdmin && listing.status === 'reserved') {
      return res.status(400).json({
        error: 'Cannot delete a reserved listing with an active accepted transaction. Cancel the transaction first.',
      });
    }

    if (isOwner && !isAdmin && listing.status === 'sold') {
      return res.status(400).json({
        error: 'Sold listings cannot be deleted to preserve transaction history.',
      });
    }

    if (isAdmin && !isOwner) {
      const reason = req.body?.reason || 'Removed via Marketplace Moderation';
      let imagesToCleanup = [];
      await mongoose.connection.transaction(async () => {
        const result = await moderateRemoveListing({
          listingId: listing._id,
          moderator: req.user,
          reason,
          req,
        });
        if (result) imagesToCleanup = result.imagesToCleanup || [];
      });
      if (imagesToCleanup.length > 0) {
        await cleanupUploadedFiles(imagesToCleanup);
      }
      return res.json({ message: 'Listing removed and associated transactions updated.' });
    }

    const imagesToCleanup = [...(listing.images || [])];
    await mongoose.connection.transaction(async () => {
      const fresh = await MarketplaceListing.findOneAndUpdate(
        { _id: listing._id, isDeleted: false, status: 'available' },
        { $set: { isDeleted: true, status: 'removed' } },
        { new: true }
      );
      if (!fresh) {
        const err = new Error('Listing state changed concurrently. Refresh and try again.');
        err.statusCode = 409;
        throw err;
      }

      await PurchaseRequest.updateMany(
        { listing: listing._id, status: 'pending' },
        {
          $set: { status: 'rejected' },
          $push: {
            statusHistory: {
              status: 'rejected',
              changedAt: new Date(),
              changedBy: req.user._id,
              note: 'Listing was removed by seller',
            },
          },
        }
      );
    });

    // Clean up GridFS images only after transaction commits
    await cleanupUploadedFiles(imagesToCleanup);

    return res.json({ message: 'Listing removed successfully.' });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to delete listing.' });
  }
};

exports.updateStatus = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid listing ID.' });
    }
    const { status } = req.body;
    const listing = await MarketplaceListing.findOne({ _id: req.params.id, isDeleted: false });

    if (!listing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }

    const isSeller = listing.seller.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    if (!isSeller && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    if (!['available', 'reserved', 'sold', 'removed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status transition.' });
    }

    // Strict backend state machine: sellers cannot bypass the purchase workflow
    if (!isAdmin) {
      if (status === 'reserved' || status === 'sold') {
        return res.status(400).json({
          error: 'Listings can only become reserved or sold through the purchase request workflow.',
        });
      }
      if (listing.status === 'reserved' || listing.status === 'sold' || listing.status === 'removed') {
        return res.status(400).json({
          error: `Cannot manually change status from ${listing.status} to ${status}.`,
        });
      }
      if (status === 'removed') {
        await mongoose.connection.transaction(async () => {
          listing.status = 'removed';
          listing.isDeleted = true;
          await listing.save();
          await PurchaseRequest.updateMany(
            { listing: listing._id, status: 'pending' },
            {
              $set: { status: 'rejected' },
              $push: {
                statusHistory: {
                  status: 'rejected',
                  changedAt: new Date(),
                  changedBy: req.user._id,
                  note: 'Listing removed by seller',
                },
              },
            }
          );
        });
        await cleanupUploadedFiles(listing.images);
        return res.json({ message: 'Listing marked as removed.', item: listing.toSafeObject(req.user._id) });
      }
      return res.json({ message: `Listing status is ${listing.status}.`, item: listing.toSafeObject(req.user._id) });
    }

    // Admin moderation removal
    if (status === 'removed') {
      let imagesToCleanup = [];
      await mongoose.connection.transaction(async () => {
        const result = await moderateRemoveListing({
          listingId: listing._id,
          moderator: req.user,
          reason: req.body.reason || 'Removed by administrator',
          req,
        });
        if (result) imagesToCleanup = result.imagesToCleanup || [];
      });
      await cleanupUploadedFiles(imagesToCleanup);
      const updated = await MarketplaceListing.findById(listing._id);
      return res.json({ message: 'Listing removed.', item: updated.toSafeObject(req.user._id) });
    }

    return res.status(400).json({ error: 'Unsupported status transition.' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update listing status.' });
  }
};

exports.reportListing = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid listing ID.' });
    }
    const { reason, explanation } = req.body;
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Report reason is required.' });
    }

    const listing = await MarketplaceListing.findOne({ _id: req.params.id, isDeleted: false });
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found.' });
    }

    const report = await Report.create({
      reporter: req.user._id,
      contentType: 'marketplace',
      contentId: listing._id,
      reason: reason.trim(),
      explanation: (explanation || '').trim(),
      status: 'pending',
    });

    await notifyAdminsOfReport({
      report,
      reporter: req.user,
      resourceLabel: `listing "${listing.title}"`,
    });

    return res.status(201).json({ message: 'Listing reported.', reportId: report._id });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to report listing.' });
  }
};

exports.getMyListings = async (req, res) => {
  try {
    const listings = await MarketplaceListing.find({ seller: req.user._id, isDeleted: false })
      .populate('buyerApproved', 'name username department year')
      .sort({ createdAt: -1 });

    const listingIds = listings.map((l) => l._id);
    const requests = await PurchaseRequest.find({ listing: { $in: listingIds } })
      .populate('buyer', 'name username department year avatarUrl bio')
      .sort({ createdAt: -1 });

    const requestsByListing = new Map();
    for (const r of requests) {
      const lid = r.listing.toString();
      if (!requestsByListing.has(lid)) requestsByListing.set(lid, []);
      requestsByListing.get(lid).push(r.toObject());
    }

    const safeListings = listings.map((item) => {
      const obj = item.toSafeObject(req.user._id);
      const itemReqs = requestsByListing.get(item._id.toString()) || [];
      obj.requests = itemReqs;
      obj.pendingRequestCount = itemReqs.filter((r) => r.status === 'pending').length;
      obj.totalRequestCount = itemReqs.length;
      return obj;
    });

    return res.json({ items: safeListings });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to retrieve your listings.' });
  }
};
