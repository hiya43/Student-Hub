const mongoose = require('mongoose');
const { MarketplaceListing, Report, PurchaseRequest } = require('../models');
const { moderateRemoveListing } = require('../services/marketplaceModerationService');
const { cleanupUploadedFiles } = require('../middleware/upload');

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

    // Include whether requesting buyer already has a purchase request for this listing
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
  try {
    const { title, description, category, condition, price, additionalInfo } = req.body;

    if (!title || !title.trim()) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(400).json({ error: 'Product title is required.' });
    }

    if (!description || !description.trim()) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(400).json({ error: 'Product description is required.' });
    }

    if (!category) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(400).json({ error: 'Category is required.' });
    }

    if (price === undefined || price === '' || isNaN(Number(price)) || Number(price) < 0) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(400).json({ error: 'A valid price in INR (0 or greater) is required.' });
    }

    let images = [];
    if (req.files && req.files.length > 0) {
      images = req.files.map((f) => `/uploads/${f.filename}`);
    } else if (req.body.images) {
      const provided = Array.isArray(req.body.images) ? req.body.images : [req.body.images];
      // Reject base64 data URIs
      if (provided.some((img) => typeof img === 'string' && img.trim().toLowerCase().startsWith('data:'))) {
        return res.status(400).json({ error: 'Base64 image strings are not allowed. Upload image files instead.' });
      }
      images = provided.filter((img) => typeof img === 'string' && img.startsWith('/uploads/'));
    }

    if (images.length === 0) {
      return res.status(400).json({ error: 'At least one product image is required.' });
    }
    if (images.length > 5) {
      if (req.files) cleanupUploadedFiles(images);
      return res.status(400).json({ error: 'Maximum 5 images are allowed per listing.' });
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
    if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
    console.error('[MarketplaceController.createListing] Error:', err);
    return res.status(500).json({ error: 'Failed to create marketplace listing.' });
  }
};

exports.updateListing = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(400).json({ error: 'Invalid listing ID.' });
    }

    const listing = await MarketplaceListing.findOne({ _id: req.params.id, isDeleted: false });
    if (!listing) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(404).json({ error: 'Listing not found.' });
    }

    if (listing.seller.toString() !== req.user._id.toString()) {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
      return res.status(403).json({ error: 'Not authorized to edit this listing.' });
    }

    if (listing.status === 'reserved' || listing.status === 'sold') {
      if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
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

    if (req.files && req.files.length > 0) {
      const oldImages = [...listing.images];
      listing.images = req.files.map((f) => `/uploads/${f.filename}`);
      cleanupUploadedFiles(oldImages);
    }

    await listing.save();
    await listing.populate('seller', 'name username department year avatarUrl bio');

    return res.json({
      message: 'Listing updated.',
      item: listing.toSafeObject(req.user._id),
    });
  } catch (err) {
    if (req.files) cleanupUploadedFiles(req.files.map((f) => `/uploads/${f.filename}`));
    return res.status(500).json({ error: 'Failed to update listing.' });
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

    // Sellers cannot delete a reserved or sold listing with active/historical transaction integrity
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
      await moderateRemoveListing({
        listingId: listing._id,
        moderator: req.user,
        reason,
        req,
      });
      return res.json({ message: 'Listing removed and associated transactions updated.' });
    }

    listing.isDeleted = true;
    listing.status = 'removed';
    await listing.save();

    // Reject any lingering pending requests for this deleted listing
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

    cleanupUploadedFiles(listing.images);

    return res.json({ message: 'Listing removed successfully.' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete listing.' });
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

    if (listing.seller.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    if (!['available', 'reserved', 'sold', 'removed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status transition.' });
    }

    // Prevent arbitrary status bypass if reserved by an active purchase request
    if (listing.status === 'reserved' && req.user.role !== 'admin') {
      const activeApproved = await PurchaseRequest.findOne({
        listing: listing._id,
        status: 'approved',
      });
      if (activeApproved) {
        return res.status(400).json({
          error: 'Listing is reserved for an active purchase request. Complete or cancel the purchase request instead.',
        });
      }
    }

    listing.status = status;
    if (status === 'available') {
      listing.buyerApproved = null;
    }

    await listing.save();

    return res.json({
      message: `Listing marked as ${status}.`,
      item: listing.toSafeObject(req.user._id),
    });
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
