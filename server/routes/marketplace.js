const express = require('express');
const marketplaceController = require('../controllers/marketplaceController');
const purchaseController = require('../controllers/purchaseController');
const { authenticate, optionalAuth } = require('../middleware/auth');
const {
  uploadMarketplaceImages,
  validateUploadedImageSignatures,
  MAX_MARKETPLACE_IMAGES,
} = require('../middleware/upload');

const router = express.Router();

// Browse & own listings
router.get('/', optionalAuth, marketplaceController.listListings);
router.get('/my-listings', authenticate, marketplaceController.getMyListings);
router.get('/seller-requests', authenticate, purchaseController.getSellerRequests);
router.get('/buyer-requests', authenticate, purchaseController.getBuyerRequests);
router.get('/:id', optionalAuth, marketplaceController.getListingById);

// Listing management with magic-byte validated image upload
router.post(
  '/',
  authenticate,
  uploadMarketplaceImages.array('images', MAX_MARKETPLACE_IMAGES),
  validateUploadedImageSignatures,
  marketplaceController.createListing
);
router.put(
  '/:id',
  authenticate,
  uploadMarketplaceImages.array('images', MAX_MARKETPLACE_IMAGES),
  validateUploadedImageSignatures,
  marketplaceController.updateListing
);
router.delete('/:id', authenticate, marketplaceController.deleteListing);
router.put('/:id/status', authenticate, marketplaceController.updateStatus);
router.post('/:id/report', authenticate, marketplaceController.reportListing);

// Purchase request workflow
router.post('/requests', authenticate, purchaseController.createRequest);
router.put('/requests/:id/approve', authenticate, purchaseController.approveRequest);
router.put('/requests/:id/reject', authenticate, purchaseController.rejectRequest);
router.put('/requests/:id/complete', authenticate, purchaseController.completeRequest);
router.put('/requests/:id/cancel', authenticate, purchaseController.cancelRequest);

module.exports = router;
