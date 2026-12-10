const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    default: () => 'VH-' + Date.now() + Math.random().toString(36).slice(2, 5)
  },
  make: { type: String, required: true },
  model: { type: String, required: true },
  year: { type: String, default: '' },
  color: { type: String, default: '' },
  plateNumber: { type: String, required: true },
  vehicleType: { type: String, default: 'Car' },
  isPrimary: { type: Boolean, default: false },
  addedAt: { type: String, default: () => new Date().toISOString() }
});

const userSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true,
    default: () => Date.now().toString()
  },
  fullName: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true },
  firebaseUid: { type: String, unique: true, sparse: true, default: undefined },
  firebasePhone: { type: String, unique: true, sparse: true, default: undefined },
  password: { type: String, required: true },
  role: { type: String, required: true, enum: ['DRIVER', 'MECHANIC', 'ADMIN'] },
  createdAt: { type: String, default: () => new Date().toISOString() },
  verificationStatus: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'APPROVED' },
  documents: {
    cnicFront: { type: String, default: null },
    cnicBack: { type: String, default: null },
    workshopPics: [{ type: String }],
    policeCert: { type: String, default: null },
    uploadedAt: { type: String, default: null }
  },
  faceVerified: { type: Boolean, default: false },
  livenessScore: { type: Number, default: null },
  faceVerifiedAt: { type: String, default: null },
  biometricMatchScore: { type: Number, default: null },
  biometricMatchStatus: { type: String, enum: ['MATCH', 'NO_MATCH'], default: null },
  biometricCheckedAt: { type: String, default: null },
  vehicles: [vehicleSchema],
  isAvailable: { type: Boolean, default: true },
  walletBalance: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  verifiedAt: { type: String, default: null },
  updatedAt: { type: String, default: null },
  deletedAt: { type: String, default: null },
}, {
  timestamps: true
});

userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret._id;
    delete ret.__v;
    delete ret.password;
    delete ret.firebaseUid;
    delete ret.firebasePhone;
    return ret;
  }
});

const User = mongoose.model('User', userSchema);
module.exports = User;