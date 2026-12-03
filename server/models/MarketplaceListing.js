const mongoose = require('mongoose');

const MarketplaceListingSchema = new mongoose.Schema(
  {
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [150, 'Title cannot exceed 150 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: [
        'Calculators',
        'Lab coats',
        'Engineering equipment',
        'Books',
        'Electronics',
        'Stationery',
        'Other',
      ],
      index: true,
    },
    condition: {
      type: String,
      required: [true, 'Condition is required'],
      enum: ['Brand New', 'Like New', 'Gently Used', 'Heavily Used'],
      default: 'Gently Used',
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: [0, 'Price must be 0 or more'],
      index: true,
    },
    images: {
      type: [String],
      required: [true, 'At least one image is required'],
      validate: [
        (val) => Array.isArray(val) && val.length >= 1 && val.length <= 5,
        'Listings must have between 1 and 5 images',
      ],
    },
    additionalInfo: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Additional info cannot exceed 1000 characters'],
    },
    status: {
      type: String,
      enum: ['available', 'reserved', 'sold', 'removed'],
      default: 'available',
      index: true,
    },
    buyerApproved: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

MarketplaceListingSchema.index({ createdAt: -1 });
MarketplaceListingSchema.index({ status: 1, category: 1, createdAt: -1 });

MarketplaceListingSchema.methods.toSafeObject = function (requestingUserId) {
  const isSeller =
    requestingUserId &&
    this.seller &&
    (this.seller._id ? this.seller._id.toString() : this.seller.toString()) ===
      requestingUserId.toString();

  const isApprovedBuyer =
    requestingUserId &&
    this.buyerApproved &&
    (this.buyerApproved._id
      ? this.buyerApproved._id.toString()
      : this.buyerApproved.toString()) === requestingUserId.toString();

  const canViewPrivate = Boolean(isSeller || isApprovedBuyer);

  return {
    id: this._id,
    _id: this._id,
    seller: this.seller,
    title: this.title,
    description: this.description,
    category: this.category,
    condition: this.condition,
    price: this.price,
    images: this.images,
    additionalInfo: canViewPrivate ? this.additionalInfo : '',
    status: this.status,
    buyerApproved: canViewPrivate ? this.buyerApproved : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
    isOwner: Boolean(isSeller),
    isApprovedBuyer: Boolean(isApprovedBuyer),
  };
};

module.exports = mongoose.model('MarketplaceListing', MarketplaceListingSchema);
