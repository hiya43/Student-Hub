const mongoose = require('mongoose');

const PurchaseRequestSchema = new mongoose.Schema(
  {
    listing: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MarketplaceListing',
      required: true,
      index: true,
    },
    buyer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    message: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled', 'completed'],
      default: 'pending',
      index: true,
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        changedAt: { type: Date, default: Date.now },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        note: { type: String, default: '' },
      },
    ],
    sellerContactShared: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

PurchaseRequestSchema.index({ listing: 1, buyer: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['pending', 'approved'] } } });
PurchaseRequestSchema.index({ seller: 1, status: 1 });

module.exports = mongoose.model('PurchaseRequest', PurchaseRequestSchema);
