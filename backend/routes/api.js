/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RoadRescue AI — All API Routes (Mongoose MongoDB Atlas Implementation)
 *
 *  Sections:
 *   1.  Shared Helpers    (addNotification, adminOnly)
 *   2.  Auth             → /api/auth
 *   3.  Requests         → /api/requests
 *   4.  Feedback         → /api/feedback
 *   5.  Chat             → /api/chat
 *   6.  Notifications    → /api/notifications
 *   7.  Profile          → /api/profile
 *   8.  Earnings         → /api/earnings
 *   9.  Admin            → /api/admin
 *   10. Support          → /api/support
 *   11. Payments         → /api/payments
 * ═══════════════════════════════════════════════════════════════════════════════
 */

const express = require('express');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const fs      = require('fs');
const path    = require('path');
const crypto  = require('crypto');
const multer  = require('multer');

const {
  protect,
  adminOnly,
  approvedMechanicOnly,
  JWT_SECRET,
} = require('../middleware/authMiddleware');
const { verifyFirebasePhoneIdToken } = require('../services/firebaseAdmin');

// ── Import Models ───────────────────────────────────────────────────────────
const User = require('../models/User');
const Request = require('../models/Request');
const Feedback = require('../models/Feedback');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const SupportTicket = require('../models/SupportTicket');

const uploadDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const documentExtensions = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};
const documentStorage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDir),
  filename: (req, file, callback) => {
    const userId = String(req.user.id).replace(/[^A-Za-z0-9_-]/g, '_');
    const extension = documentExtensions[file.mimetype];
    callback(
      null,
      `${userId}-${file.fieldname}-${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`,
    );
  },
});
const documentUpload = multer({
  storage: documentStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const imageField = ['cnicFront', 'cnicBack', 'workshopPics'].includes(file.fieldname);
    const acceptedType = imageField
      ? ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
      : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.mimetype);
    if (!acceptedType) {
      const error = new Error('Documents must be JPG, PNG, WebP images; police certificates may also be PDF.');
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});
const documentUploadFields = documentUpload.fields([
  { name: 'cnicFront', maxCount: 1 },
  { name: 'cnicBack', maxCount: 1 },
  { name: 'workshopPics', maxCount: 5 },
  { name: 'policeCert', maxCount: 1 },
]);
const parseDocumentUpload = (req, res, next) => {
  documentUploadFields(req, res, (error) => {
    if (!error) return next();
    const isMulterError = error instanceof multer.MulterError;
    if (!isMulterError && error.status !== 400) return next(error);
    const status = isMulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({
      message: isMulterError && error.code === 'LIMIT_FILE_SIZE'
        ? 'Each document must be 10 MB or smaller.'
        : error.message || 'Invalid document upload.',
    });
  });
};

// ─────────────────────────────────────────────────────────────────────────────
//  SECTION 1 — Shared Helpers
// ─────────────────────────────────────────────────────────────────────────────
const addNotification = async (userId, title, body, type = 'info') => {
  try {
    const notif = new Notification({
      userId,
      title,
      body,
      type
    });
    await notif.save();
  } catch (err) {
    console.error('Failed to save notification:', err?.name || 'UnknownError', err?.code || 'unknown');
  }
};

const normalizePhone = (value) => {
  const phone = String(value || '').trim().replace(/[\s()-]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(phone)) return phone;
  if (/^00[1-9]\d{7,14}$/.test(phone)) return `+${phone.slice(2)}`;
  if (/^03\d{9}$/.test(phone)) return `+92${phone.slice(1)}`;
  if (/^3\d{9}$/.test(phone)) return `+92${phone}`;
  if (/^92\d{10}$/.test(phone)) return `+${phone}`;
  return null;
};

const getPhoneLookupValues = (phoneNumber) => {
  const values = [phoneNumber];
  if (phoneNumber.startsWith('+92') && phoneNumber.length === 13) {
    values.push(`0${phoneNumber.slice(3)}`, phoneNumber.slice(1), phoneNumber.slice(3));
  }
  return [...new Set(values)];
};

const isRequestParticipant = (request, user) => (
  user.role === 'ADMIN'
  || request.driverId === user.id
  || (user.role === 'MECHANIC' && request.mechanicId === user.id)
);

const isStringWithin = (value, minLength, maxLength) => (
  typeof value === 'string'
  && value.trim().length >= minLength
  && value.trim().length <= maxLength
);

const isValidResourceId = (value) => (
  typeof value === 'string'
  && value.length >= 1
  && value.length <= 128
  && /^[A-Za-z0-9_-]+$/.test(value)
);

const validatePathId = (parameter) => (req, res, next) => {
  if (!isValidResourceId(req.params[parameter])) {
    return res.status(400).json({ message: `Invalid ${parameter}.` });
  }
  return next();
};

const parsePagination = (query) => {
  if (query.page === undefined && query.limit === undefined) return null;
  const page = query.page === undefined ? '1' : query.page;
  const limit = query.limit === undefined ? '50' : query.limit;
  if (
    typeof page !== 'string'
    || !/^[1-9]\d{0,5}$/.test(page)
    || typeof limit !== 'string'
    || !/^[1-9]\d{0,2}$/.test(limit)
    || Number(limit) > 100
  ) {
    return { error: 'page must be a positive integer and limit must be between 1 and 100.' };
  }
  const pageNumber = Number(page);
  const pageSize = Number(limit);
  return {
    page: pageNumber,
    limit: pageSize,
    skip: (pageNumber - 1) * pageSize,
  };
};

const logApiError = (error) => {
  console.error('API operation failed:', error?.name || 'UnknownError', error?.code || 'unknown');
};

const sanitizeUser = (user) => {
  const userJson = user.toJSON();
  delete userJson.password;
  delete userJson.firebaseUid;
  delete userJson.firebasePhone;
  return userJson;
};

const makeBackendSession = (user) => {
  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '30d' },
  );
  return { token, user: sanitizeUser(user) };
};

const sendFirebaseAuthError = (res, error, fallbackMessage) => {
  if (error.statusCode) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  if (error.code === 11000) {
    return res.status(409).json({ message: 'An account is already linked to this email or phone number.' });
  }
  console.error(fallbackMessage, error.code || error.name || 'UnknownError');
  return res.status(500).json({ message: fallbackMessage });
};

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 2 — AUTH ROUTES   /api/auth
// ═════════════════════════════════════════════════════════════════════════════
const authRouter = express.Router();

// Legacy registration is disabled so new accounts cannot bypass Firebase phone verification.
authRouter.post('/register', (_req, res) => {
  res.status(410).json({ message: 'Phone-verified signup is required.' });
});

// POST /api/auth/firebase-register
authRouter.post('/firebase-register', async (req, res) => {
  try {
    const { idToken, fullName, email, password, role } = req.body || {};
    if (
      !isStringWithin(fullName, 1, 120)
      || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      || typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password, 'utf8') > 72
      || typeof role !== 'string'
    ) {
      return res.status(400).json({ message: 'Valid name, email, password, and role are required.' });
    }

    const normalizedRole = String(role).trim().toUpperCase();
    if (!['DRIVER', 'MECHANIC'].includes(normalizedRole)) {
      return res.status(400).json({ message: 'Only Driver and Mechanic accounts can sign up.' });
    }

    const verifiedPhone = await verifyFirebasePhoneIdToken(idToken);
    const normalizedEmail = email.trim().toLowerCase();
    const emailUser = await User.findOne({ email: normalizedEmail });
    const phoneValues = getPhoneLookupValues(verifiedPhone.phoneNumber);
    const phoneUser = await User.findOne({
      $or: [
        { firebasePhone: verifiedPhone.phoneNumber },
        { phone: { $in: phoneValues } },
      ],
    });
    const uidUser = await User.findOne({ firebaseUid: verifiedPhone.uid });

    let user;
    if (emailUser) {
      if (
        emailUser.isActive === false
        || emailUser.role !== normalizedRole
        || normalizePhone(emailUser.phone) !== verifiedPhone.phoneNumber
        || (emailUser.firebaseUid && emailUser.firebaseUid !== verifiedPhone.uid)
        || (uidUser && uidUser.id !== emailUser.id)
        || !(await bcrypt.compare(password, emailUser.password))
      ) {
        return res.status(409).json({ message: 'An account already exists for these signup details.' });
      }
      if (phoneUser && phoneUser.id !== emailUser.id) {
        return res.status(409).json({ message: 'This phone number is already linked to another account.' });
      }
      user = emailUser;
      user.firebaseUid = verifiedPhone.uid;
      user.firebasePhone = verifiedPhone.phoneNumber;
      user.phone = verifiedPhone.phoneNumber;
      await user.save();
    } else {
      if (phoneUser || uidUser) {
        return res.status(409).json({ message: 'An account is already linked to this email or phone number.' });
      }

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);
      user = new User({
        fullName: fullName.trim(),
        phone: verifiedPhone.phoneNumber,
        email: normalizedEmail,
        password: hashedPassword,
        role: normalizedRole,
        firebaseUid: verifiedPhone.uid,
        firebasePhone: verifiedPhone.phoneNumber,
        verificationStatus: normalizedRole === 'MECHANIC' ? 'PENDING' : 'APPROVED',
        documents: {
          cnicFront: null,
          cnicBack: null,
          workshopPics: [],
          policeCert: null,
          uploadedAt: null,
        },
        vehicles: [],
      });
      await user.save();
    }

    const session = makeBackendSession(user);
    return res.status(emailUser ? 200 : 201).json({
      message: emailUser ? 'Phone verified and account linked.' : 'Phone verified and account created.',
      ...session,
    });
  } catch (err) {
    return sendFirebaseAuthError(res, err, 'Unable to complete phone-verified signup.');
  }
});

// POST /api/auth/login
authRouter.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (
      typeof email !== 'string' || !email.trim() || email.length > 254
      || typeof password !== 'string' || !password
    )
      return res.status(400).json({ message: 'Email and password are required' });

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    if (user.isActive === false)
      return res.status(403).json({ message: 'This account is inactive. Contact support.' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Invalid credentials' });

    const session = makeBackendSession(user);
    res.json({ message: 'Login successful', ...session });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error during login' });
  }
});

// POST /api/auth/upload-docs
authRouter.post('/upload-docs', protect, (req, res, next) => {
  if (req.user.role !== 'MECHANIC') {
    return res.status(403).json({ message: 'Only mechanics can upload verification documents' });
  }
  return next();
}, parseDocumentUpload, async (req, res) => {
  const uploadedFiles = Object.values(req.files || {}).flat();
  const removeUploadedFiles = async () => {
    await Promise.all(uploadedFiles.map(async (file) => {
      try {
        await fs.promises.unlink(file.path);
      } catch (error) {
        if (error.code !== 'ENOENT') logApiError(error);
      }
    }));
  };

  try {
    const files = req.files || {};
    if (
      !files.cnicFront?.[0]
      || !files.cnicBack?.[0]
      || files.workshopPics?.length !== 5
      || !files.policeCert?.[0]
    ) {
      await removeUploadedFiles();
      return res.status(400).json({
        message: 'Upload a CNIC front and back, five workshop photos, and a police certificate.',
      });
    }

    const user = await User.findOne({ id: req.user.id });
    if (!user) {
      await removeUploadedFiles();
      return res.status(404).json({ message: 'User not found' });
    }

    const previousDocuments = user.documents || {};
    const previousFiles = [
      previousDocuments.cnicFront,
      previousDocuments.cnicBack,
      ...(previousDocuments.workshopPics || []),
      previousDocuments.policeCert,
    ].filter((filename) => (
      typeof filename === 'string'
      && /^[A-Za-z0-9_-]+-(cnicFront|cnicBack|workshopPics|policeCert)-\d+-[a-f0-9]{16}\.(jpg|png|webp|pdf)$/.test(filename)
    ));

    user.documents = {
      cnicFront: files.cnicFront[0].filename,
      cnicBack: files.cnicBack[0].filename,
      workshopPics: files.workshopPics.map((file) => file.filename),
      policeCert: files.policeCert[0].filename,
      uploadedAt: new Date().toISOString(),
    };
    user.verificationStatus = 'PENDING';
    await user.save();
    await Promise.all(previousFiles.map(async (filename) => {
      try {
        await fs.promises.unlink(path.join(uploadDir, filename));
      } catch (error) {
        if (error.code !== 'ENOENT') logApiError(error);
      }
    }));

    return res.json({
      message: 'Verification documents uploaded successfully. Awaiting admin review.',
      documents: user.documents,
      user: sanitizeUser(user),
    });
  } catch (error) {
    await removeUploadedFiles();
    logApiError(error);
    return res.status(500).json({ message: 'Error uploading verification documents' });
  }
});

// GET /api/auth/me
authRouter.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Legacy email OTP is disabled. Phone verification is completed by Firebase on Web.
authRouter.post('/forgot-password', (_req, res) => {
  res.status(410).json({ message: 'Phone-verified password recovery is required.' });
});

// POST /api/auth/firebase-recover-password
authRouter.post('/firebase-recover-password', async (req, res) => {
  try {
    const { idToken, newPassword } = req.body || {};
    if (
      typeof newPassword !== 'string'
      || newPassword.length < 6
      || Buffer.byteLength(newPassword, 'utf8') > 72
    ) {
      return res.status(400).json({ message: 'A new password of at least 6 characters is required.' });
    }

    const verifiedPhone = await verifyFirebasePhoneIdToken(idToken);
    const phoneValues = getPhoneLookupValues(verifiedPhone.phoneNumber);
    const [uidUser, phoneUser] = await Promise.all([
      User.findOne({ firebaseUid: verifiedPhone.uid }),
      User.findOne({
        $or: [
          { firebasePhone: verifiedPhone.phoneNumber },
          { phone: { $in: phoneValues } },
        ],
      }),
    ]);
    const user = phoneUser;

    if (
      user
      && ['DRIVER', 'MECHANIC'].includes(user.role)
      && user.isActive !== false
      && normalizePhone(user.phone) === verifiedPhone.phoneNumber
      && (!user.firebaseUid || user.firebaseUid === verifiedPhone.uid)
      && (!uidUser || uidUser.id === user.id)
    ) {
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(newPassword, salt);
      await user.save();
    }

    return res.json({
      message: 'If the verification details are eligible, password recovery has been processed.',
    });
  } catch (err) {
    return sendFirebaseAuthError(res, err, 'Unable to complete phone-based password recovery.');
  }
});

// PATCH /api/auth/change-password   (requires auth)
authRouter.patch('/change-password', protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (
      typeof currentPassword !== 'string'
      || typeof newPassword !== 'string'
      || Buffer.byteLength(newPassword, 'utf8') > 72
    ) return res.status(400).json({ message: 'Valid currentPassword and newPassword are required.' });
    if (newPassword.length < 6) return res.status(400).json({ message: 'New password must be at least 6 characters' });

    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Current password is incorrect' });

    const salt    = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    await user.save();

    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error changing password' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 3 — REQUEST ROUTES   /api/requests
// ═════════════════════════════════════════════════════════════════════════════
const requestRouter = express.Router();

// PATCH /api/requests/:id/location
requestRouter.patch('/:id/location', protect, validatePathId('id'), async (req, res) => {
  try {
    if (req.user.role !== 'MECHANIC') {
      return res.status(403).json({ message: 'Only the assigned mechanic can share a request location.' });
    }

    const { latitude, longitude } = req.body || {};
    if (
      typeof latitude !== 'number'
      || !Number.isFinite(latitude)
      || latitude < -90
      || latitude > 90
      || typeof longitude !== 'number'
      || !Number.isFinite(longitude)
      || longitude < -180
      || longitude > 180
    ) {
      return res.status(400).json({ message: 'Valid latitude and longitude coordinates are required.' });
    }

    const updatedAt = new Date();
    const request = await Request.findOneAndUpdate(
      {
        id: req.params.id,
        mechanicId: req.user.id,
        status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
      },
      { $set: { mechanicLocation: { latitude, longitude, updatedAt } } },
      { new: true, runValidators: true },
    );
    if (!request) {
      const existing = await Request.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ message: 'Request not found.' });
      if (existing.mechanicId !== req.user.id) {
        return res.status(403).json({ message: 'Only the assigned mechanic can share this request location.' });
      }
      return res.status(409).json({ message: 'Location sharing is available only for accepted or in-progress requests.' });
    }

    const io = req.app.get('io');
    if (io) {
      const payload = {
        requestId: request.id,
        mechanicId: req.user.id,
        mechanicLocation: request.mechanicLocation,
      };
      io.to(`request_${request.id}`).emit('mechanic:location', payload);
      io.to(`user_${request.driverId}`).emit('mechanic:location', payload);
    }
    return res.json({ request });
  } catch (error) {
    logApiError(error);
    return res.status(500).json({ message: 'Server error updating mechanic location.' });
  }
});

// POST /api/requests
requestRouter.post('/', protect, async (req, res) => {
  try {
    if (req.user.role !== 'DRIVER')
      return res.status(403).json({ message: 'Only drivers can create requests' });

    const { serviceType, location, vehicleDetails, notes } = req.body || {};
    if (
      !isStringWithin(serviceType, 1, 100)
      || !location
      || typeof location !== 'object'
      || Array.isArray(location)
      || (vehicleDetails !== undefined && typeof vehicleDetails !== 'string'
        && (typeof vehicleDetails !== 'object' || Array.isArray(vehicleDetails)))
      || (notes !== undefined && !isStringWithin(notes, 0, 1000))
    ) {
      return res.status(400).json({ message: 'A valid serviceType, location, vehicleDetails, and notes are required.' });
    }

    const newRequest = new Request({
      driverId: req.user.id,
      serviceType: serviceType.trim(),
      location,
      vehicleDetails: vehicleDetails || '',
      notes:          notes          || '',
      status:         'PENDING',
      mechanicId:     null,
      mechanicName:   null,
      cost:           null,
    });
    
    await newRequest.save();
    res.status(201).json({ message: 'Service request created', request: newRequest });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error creating request' });
  }
});

// GET /api/requests/driver
requestRouter.get('/driver', protect, async (req, res) => {
  try {
    const reqs = await Request.find({ driverId: req.user.id }).sort({ createdAt: -1 });
    res.json({ requests: reqs });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/requests/mechanic
requestRouter.get('/mechanic', protect, approvedMechanicOnly, async (req, res) => {
  try {
    const reqs = await Request.find({ mechanicId: req.user.id }).sort({ createdAt: -1 });
    res.json({ requests: reqs });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/requests/pending
requestRouter.get('/pending', protect, approvedMechanicOnly, async (req, res) => {
  try {
    const reqs = await Request.find({ status: 'PENDING' }).sort({ createdAt: -1 });
    res.json({ requests: reqs });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/requests?status=PENDING
requestRouter.get('/', protect, approvedMechanicOnly, async (req, res) => {
  try {
    if (req.query.status && req.query.status !== 'PENDING') {
      return res.status(400).json({ message: 'Only pending requests can be listed for matching.' });
    }
    const requests = await Request.find({ status: 'PENDING', mechanicId: null })
      .sort({ createdAt: -1 });
    res.json({ requests });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Unable to load pending requests.' });
  }
});

// GET /api/requests/:id
requestRouter.get('/:id', protect, validatePathId('id'), async (req, res) => {
  try {
    const request = await Request.findOne({ id: req.params.id });
    if (!request) return res.status(404).json({ message: 'Request not found' });
    if (!isRequestParticipant(request, req.user)) {
      return res.status(404).json({ message: 'Request not found' });
    }
    const driver = await User.findOne({ id: request.driverId }).select('fullName phone');
    const requestData = request.toJSON();
    requestData.driverName = driver?.fullName || null;
    requestData.driverPhone = driver?.phone || null;
    res.json({ request: requestData });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH/POST /api/requests/:id/confirm-payment
const confirmCashPayment = async (req, res) => {
  try {
    if (req.user.role !== 'DRIVER') {
      return res.status(403).json({ message: 'Only the requesting driver can confirm cash payment.' });
    }

    const request = await Request.findOne({ id: req.params.id, driverId: req.user.id });
    if (!request) return res.status(404).json({ message: 'Request not found.' });
    if (request.status !== 'COMPLETED') {
      return res.status(409).json({ message: 'Payment can only be confirmed for a completed request.' });
    }
    if (request.paymentStatus === 'PAID') {
      return res.json({ success: true, request });
    }

    const updatedRequest = await Request.findOneAndUpdate(
      { id: req.params.id, driverId: req.user.id, status: 'COMPLETED' },
      { $set: { paymentStatus: 'PAID', updatedAt: new Date().toISOString() } },
      { new: true, runValidators: true },
    );
    if (!updatedRequest) {
      return res.status(409).json({ message: 'The request changed before payment could be confirmed.' });
    }

    return res.json({ success: true, request: updatedRequest });
  } catch (err) {
    logApiError(err);
    return res.status(500).json({ message: 'Server error confirming cash payment.' });
  }
};

requestRouter.route('/:id/confirm-payment')
  .patch(protect, validatePathId('id'), confirmCashPayment)
  .post(protect, validatePathId('id'), confirmCashPayment);

// PATCH /api/requests/:id/status
requestRouter.patch('/:id/status', protect, validatePathId('id'), async (req, res) => {
  try {
    const { status, cost } = req.body || {};
    const valid = ['ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
    if (!valid.includes(status)) return res.status(400).json({ message: 'Invalid status' });

    if (status === 'CANCELLED' && req.user.role !== 'DRIVER') {
      return res.status(403).json({ message: 'Only the requesting driver can cancel a request.' });
    }
    if (['ACCEPTED', 'IN_PROGRESS', 'COMPLETED'].includes(status) && req.user.role !== 'MECHANIC') {
      return res.status(403).json({ message: 'Only mechanics can update this status' });
    }

    const now = new Date().toISOString();
    const filter = { id: req.params.id };
    const changes = { status, updatedAt: now };

    if (status === 'CANCELLED') {
      filter.driverId = req.user.id;
      filter.status = { $in: ['PENDING', 'ACCEPTED'] };
    } else {
      const mechanic = await User.findOne({ id: req.user.id })
        .select('verificationStatus isActive isAvailable fullName');
      if (
        !mechanic
        || mechanic.isActive === false
        || mechanic.verificationStatus !== 'APPROVED'
      ) {
        return res.status(403).json({ message: 'Admin approval is required before managing service requests.' });
      }

      if (status === 'ACCEPTED') {
        if (mechanic.isAvailable === false) {
          return res.status(409).json({ message: 'Set your availability to online before accepting requests.' });
        }
        filter.status = 'PENDING';
        filter.mechanicId = null;
        changes.mechanicId = req.user.id;
        changes.mechanicName = mechanic.fullName;
      } else {
        filter.status = status === 'IN_PROGRESS' ? 'ACCEPTED' : 'IN_PROGRESS';
        filter.mechanicId = req.user.id;
      }

      if (status === 'COMPLETED') {
        const numericCost = typeof cost === 'number' ? cost : Number(cost);
        if (!Number.isFinite(numericCost) || numericCost <= 0 || numericCost > 10000000) {
          return res.status(400).json({ message: 'A valid service cost is required to complete the request.' });
        }
        changes.cost = String(numericCost);
        changes.securityFee = Math.round(numericCost * 0.1);
        changes.totalAmount = Number((numericCost + changes.securityFee).toFixed(2));
        changes.paymentStatus = 'UNPAID';
        changes.completedAt = now;
      }
    }

    const request = await Request.findOneAndUpdate(
      filter,
      { $set: changes },
      { new: true, runValidators: true },
    );
    if (!request) {
      const existing = await Request.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ message: 'Request not found' });
      return res.status(409).json({ message: 'The request has already changed or you cannot update it.' });
    }

    if (status === 'ACCEPTED')
      await addNotification(request.driverId, '🔧 Mechanic On The Way!', `A mechanic has accepted your ${request.serviceType} request.`, 'success');
    else if (status === 'COMPLETED')
      await addNotification(request.driverId, '✅ Service Completed', `Your ${request.serviceType} has been completed. Please rate the mechanic.`, 'success');
    else if (status === 'CANCELLED' && request.mechanicId)
      await addNotification(request.mechanicId, '❌ Request Cancelled', `Driver cancelled the ${request.serviceType} request.`, 'warning');

    res.json({ message: 'Status updated', request });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error updating status' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 4 — FEEDBACK ROUTES   /api/feedback
// ═════════════════════════════════════════════════════════════════════════════
const feedbackRouter = express.Router();

// POST /api/feedback
feedbackRouter.post('/', protect, async (req, res) => {
  try {
    if (req.user.role !== 'DRIVER') return res.status(403).json({ message: 'Only drivers can submit feedback' });
    const { requestId, mechanicId, rating, comment } = req.body || {};
    if (
      !isValidResourceId(requestId)
      || !isValidResourceId(mechanicId)
      || !Number.isInteger(Number(rating))
    ) {
      return res.status(400).json({ message: 'requestId, mechanicId, and an integer rating are required' });
    }
    if (Number(rating) < 1 || Number(rating) > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }
    if (comment !== undefined && (typeof comment !== 'string' || comment.length > 2000)) {
      return res.status(400).json({ message: 'comment must be a string of at most 2000 characters.' });
    }

    const request = await Request.findOne({ id: requestId, driverId: req.user.id });
    if (!request) return res.status(404).json({ message: 'Request not found or not authorized' });
    if (request.status !== 'COMPLETED') return res.status(400).json({ message: 'Can only review completed requests' });
    if (request.mechanicId !== mechanicId) {
      return res.status(400).json({ message: 'The mechanic does not match the completed request.' });
    }

    const existingFeedback = await Feedback.findOne({ requestId });
    if (existingFeedback)
      return res.status(400).json({ message: 'Already submitted feedback for this request' });

    const newFeedback = new Feedback({
      requestId,
      mechanicId,
      driverId:    req.user.id,
      rating:      Number(rating),
      comment:     comment || '',
      serviceType: request.serviceType,
    });
    
    await newFeedback.save();
    await addNotification(mechanicId, '⭐ New Rating Received', `You received a ${rating}-star rating for ${request.serviceType}.`, 'info');
    res.status(201).json({ message: 'Feedback submitted successfully', feedback: newFeedback });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error submitting feedback' });
  }
});

// GET /api/feedback/mechanic/:mechanicId
feedbackRouter.get('/mechanic/:mechanicId', protect, validatePathId('mechanicId'), async (req, res) => {
  try {
    const list = await Feedback.find({ mechanicId: req.params.mechanicId }).sort({ createdAt: -1 });
    const avg  = list.length > 0 ? (list.reduce((s, f) => s + f.rating, 0) / list.length).toFixed(1) : 0;
    const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    list.forEach(f => { breakdown[f.rating] = (breakdown[f.rating] || 0) + 1; });
    res.json({ feedback: list, stats: { totalReviews: list.length, averageRating: Number(avg), ratingBreakdown: breakdown } });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/feedback/request/:requestId
feedbackRouter.get('/request/:requestId', protect, validatePathId('requestId'), async (req, res) => {
  try {
    const request = await Request.findOne({ id: req.params.requestId });
    if (!request || !isRequestParticipant(request, req.user)) {
      return res.status(404).json({ message: 'Request not found' });
    }
    const fb = await Feedback.findOne({ requestId: req.params.requestId });
    res.json({ feedback: fb || null, hasReviewed: !!fb });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 5 — CHAT ROUTES   /api/chat
// ═════════════════════════════════════════════════════════════════════════════
const chatRouter = express.Router();

// POST /api/chat
chatRouter.post('/', protect, async (req, res) => {
  try {
    const { requestId, text } = req.body || {};
    if (
      !isValidResourceId(requestId)
      || typeof text !== 'string' || !text.trim()
    ) {
      return res.status(400).json({ message: 'requestId and text are required' });
    }
    if (text.trim().length > 2000) {
      return res.status(400).json({ message: 'Messages must be 2000 characters or fewer.' });
    }

    const request = await Request.findOne({ id: requestId });
    if (!request || !isRequestParticipant(request, req.user) || request.status === 'CANCELLED') {
      return res.status(404).json({ message: 'Chat not found' });
    }
    
    const msg = new Message({
      requestId,
      senderId:   req.user.id,
      senderRole: req.user.role,
      text:       text.trim(),
    });
    await msg.save();
    res.status(201).json({ message: 'Message sent', chatMessage: msg });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error sending message' }); 
  }
});

// GET /api/chat/:requestId
chatRouter.get('/:requestId', protect, validatePathId('requestId'), async (req, res) => {
  try {
    const request = await Request.findOne({ id: req.params.requestId });
    if (!request || !isRequestParticipant(request, req.user)) {
      return res.status(404).json({ message: 'Chat not found' });
    }
    const msgs = await Message.find({ requestId: req.params.requestId }).sort({ createdAt: 1 });
    res.json({ messages: msgs });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH /api/chat/:requestId/read
chatRouter.patch('/:requestId/read', protect, validatePathId('requestId'), async (req, res) => {
  try {
    const request = await Request.findOne({ id: req.params.requestId });
    if (!request || !isRequestParticipant(request, req.user)) {
      return res.status(404).json({ message: 'Chat not found' });
    }
    await Message.updateMany(
      { requestId: req.params.requestId, senderId: { $ne: req.user.id } },
      { $set: { isRead: true } }
    );
    res.json({ message: 'Messages marked as read' });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 6 — NOTIFICATION ROUTES   /api/notifications
// ═════════════════════════════════════════════════════════════════════════════
const notifRouter = express.Router();

// GET /api/notifications
notifRouter.get('/', protect, async (req, res) => {
  try {
    const list = await Notification.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(50);
    const unreadCount = await Notification.countDocuments({ userId: req.user.id, isRead: false });
    res.json({ notifications: list, unreadCount });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH /api/notifications/read-all
notifRouter.patch('/read-all', protect, async (req, res) => {
  try {
    await Notification.updateMany({ userId: req.user.id }, { $set: { isRead: true } });
    res.json({ message: 'All notifications marked as read' });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH /api/notifications/:id/read
notifRouter.patch('/:id/read', protect, validatePathId('id'), async (req, res) => {
  try {
    const notif = await Notification.findOneAndUpdate(
      { id: req.params.id, userId: req.user.id },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!notif) return res.status(404).json({ message: 'Notification not found' });
    res.json({ message: 'Notification marked as read', notification: notif });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 7 — PROFILE ROUTES   /api/profile
// ═════════════════════════════════════════════════════════════════════════════
const profileRouter = express.Router();

// GET /api/profile
profileRouter.get('/', protect, async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });

    let stats = {};

    if (user.role === 'DRIVER') {
      const myReqs     = await Request.find({ driverId: req.user.id });
      const completed  = myReqs.filter(r => r.status === 'COMPLETED');
      const myFeedback = await Feedback.find({ driverId: req.user.id });
      const avgRating  = myFeedback.length === 0
        ? 5.0
        : parseFloat((myFeedback.reduce((s, f) => s + f.rating, 0) / myFeedback.length).toFixed(1));
      stats = {
        totalRescues:  completed.length,
        totalVehicles: (user.vehicles || []).length,
        rating:        avgRating,
        totalRequests: myReqs.length,
        memberSince:   user.createdAt,
      };
    } else if (user.role === 'MECHANIC') {
      const myJobs     = await Request.find({ mechanicId: req.user.id, status: 'COMPLETED' });
      const myFeedback = await Feedback.find({ mechanicId: req.user.id });
      const avgRating  = myFeedback.length === 0
        ? 5.0
        : parseFloat((myFeedback.reduce((s, f) => s + f.rating, 0) / myFeedback.length).toFixed(1));
      stats = {
        completedJobs:      myJobs.length,
        rating:             avgRating,
        totalReviews:       myFeedback.length,
        totalEarnings:      myJobs.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0).toFixed(2),
        memberSince:        user.createdAt,
        verificationStatus: user.verificationStatus,
      };
    }

    res.json({ user: sanitizeUser(user), stats });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH /api/profile
profileRouter.patch('/', protect, async (req, res) => {
  try {
    const { fullName, phone } = req.body || {};
    if (fullName !== undefined && !isStringWithin(fullName, 1, 120)) {
      return res.status(400).json({ message: 'fullName must be a non-empty string of at most 120 characters.' });
    }
    if (phone !== undefined && typeof phone !== 'string') {
      return res.status(400).json({ message: 'phone must be a string.' });
    }
    if (phone !== undefined && !normalizePhone(phone)) {
      return res.status(400).json({ message: 'phone must be a valid international or Pakistani phone number.' });
    }
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (phone !== undefined && normalizePhone(phone) !== normalizePhone(user.phone)) {
      return res.status(409).json({
        message: 'Phone number changes require a separate phone-verification flow.',
      });
    }

    if (fullName !== undefined) user.fullName = fullName.trim();
    user.updatedAt = new Date().toISOString();
    
    await user.save();
    res.json({ message: 'Profile updated', user: sanitizeUser(user) });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/profile/vehicles
profileRouter.get('/vehicles', protect, async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ vehicles: user.vehicles || [] });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// POST /api/profile/vehicles
profileRouter.post('/vehicles', protect, async (req, res) => {
  try {
    const { make, model, year, color, plateNumber, vehicleType } = req.body || {};
    if (
      !isStringWithin(make, 1, 80)
      || !isStringWithin(model, 1, 80)
      || !isStringWithin(plateNumber, 1, 32)
      || (year !== undefined && !/^\d{4}$/.test(String(year)))
      || (color !== undefined && !isStringWithin(color, 0, 40))
      || (vehicleType !== undefined && !isStringWithin(vehicleType, 1, 40))
    ) {
      return res.status(400).json({ message: 'Valid make, model, plateNumber, year, color, and vehicleType are required.' });
    }
    
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (!user.vehicles) user.vehicles = [];
    if (user.vehicles.length >= 5) return res.status(400).json({ message: 'Maximum 5 vehicles allowed' });
    if (user.vehicles.find(v => v.plateNumber.toLowerCase() === plateNumber.toLowerCase()))
      return res.status(400).json({ message: 'Vehicle with this plate number already exists' });
    
    const vehicle = {
      make: make.trim(), 
      model: model.trim(),
      year: year ? String(year) : '',
      color: color ? color.trim() : '',
      plateNumber: plateNumber.trim().toUpperCase(),
      vehicleType: vehicleType || 'Car',
      isPrimary: user.vehicles.length === 0,
      addedAt: new Date().toISOString(),
    };
    
    user.vehicles.push(vehicle);
    await user.save();
    
    const addedVehicle = user.vehicles[user.vehicles.length - 1];
    res.status(201).json({ message: 'Vehicle added successfully', vehicle: addedVehicle });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error adding vehicle' }); 
  }
});

// PATCH /api/profile/vehicles/:vehicleId
profileRouter.patch('/vehicles/:vehicleId', protect, validatePathId('vehicleId'), async (req, res) => {
  try {
    const { make, model, year, color, plateNumber, vehicleType } = req.body || {};
    if (
      (make !== undefined && !isStringWithin(make, 1, 80))
      || (model !== undefined && !isStringWithin(model, 1, 80))
      || (year !== undefined && !/^\d{4}$/.test(String(year)))
      || (color !== undefined && !isStringWithin(color, 0, 40))
      || (plateNumber !== undefined && !isStringWithin(plateNumber, 1, 32))
      || (vehicleType !== undefined && !isStringWithin(vehicleType, 1, 40))
    ) {
      return res.status(400).json({ message: 'Vehicle fields are invalid.' });
    }
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    const vehicle = user.vehicles.id(req.params.vehicleId) || user.vehicles.find(v => v.id === req.params.vehicleId);
    if (!vehicle) return res.status(404).json({ message: 'Vehicle not found' });
    
    if (make)        vehicle.make        = make.trim();
    if (model)       vehicle.model       = model.trim();
    if (year)        vehicle.year        = String(year);
    if (color)       vehicle.color       = color.trim();
    if (plateNumber) vehicle.plateNumber = plateNumber.trim().toUpperCase();
    if (vehicleType) vehicle.vehicleType = vehicleType;
    
    await user.save();
    res.json({ message: 'Vehicle updated', vehicle });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// DELETE /api/profile/vehicles/:vehicleId
profileRouter.delete('/vehicles/:vehicleId', protect, validatePathId('vehicleId'), async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    const before = (user.vehicles || []).length;
    user.vehicles = (user.vehicles || []).filter(v => v.id !== req.params.vehicleId);
    if (user.vehicles.length === before) return res.status(404).json({ message: 'Vehicle not found' });
    
    if (user.vehicles.length > 0 && !user.vehicles.some(v => v.isPrimary))
      user.vehicles[0].isPrimary = true;
      
    await user.save();
    res.json({ message: 'Vehicle deleted', vehicles: user.vehicles });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH /api/profile/availability  (mechanic online/offline toggle)
profileRouter.patch('/availability', protect, async (req, res) => {
  try {
    if (req.user.role !== 'MECHANIC') return res.status(403).json({ message: 'Only mechanics can toggle availability' });
    const { isAvailable } = req.body || {};
    if (typeof isAvailable !== 'boolean') return res.status(400).json({ message: 'isAvailable must be a boolean' });

    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.isActive === false || user.verificationStatus !== 'APPROVED') {
      return res.status(403).json({ message: 'Admin approval is required to change mechanic availability.' });
    }

    user.isAvailable = isAvailable;
    await user.save();

    res.json({ message: `You are now ${isAvailable ? 'Online' : 'Offline'}`, user: sanitizeUser(user) });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error toggling availability' });
  }
});

// PATCH /api/profile/vehicles/:vehicleId/primary
profileRouter.patch('/vehicles/:vehicleId/primary', protect, validatePathId('vehicleId'), async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    if (!(user.vehicles || []).some((vehicle) => vehicle.id === req.params.vehicleId)) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }
    user.vehicles = (user.vehicles || []).map(v => {
      v.isPrimary = (v.id === req.params.vehicleId);
      return v;
    });
    
    await user.save();
    res.json({ message: 'Primary vehicle updated', vehicles: user.vehicles });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 8 — EARNINGS ROUTES   /api/earnings
// ═════════════════════════════════════════════════════════════════════════════
const earningsRouter = express.Router();

// GET /api/earnings/:mechanicId
earningsRouter.get('/:mechanicId', protect, async (req, res) => {
  try {
    const { mechanicId } = req.params;
    if (!isValidResourceId(mechanicId)) {
      return res.status(400).json({ message: 'Invalid mechanicId.' });
    }
    if (req.user.role !== 'ADMIN' && (req.user.role !== 'MECHANIC' || req.user.id !== mechanicId)) {
      return res.status(403).json({ message: 'Not authorized to view this mechanic\'s earnings' });
    }
    if (req.user.role === 'MECHANIC') {
      const mechanic = await User.findOne({ id: req.user.id }).select('verificationStatus isActive');
      if (!mechanic || mechanic.isActive === false || mechanic.verificationStatus !== 'APPROVED') {
        return res.status(403).json({ message: 'Admin approval is required to view mechanic earnings.' });
      }
    }

    const completed = await Request.find({ mechanicId, status: 'COMPLETED' });
    const totalEarnings = completed.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0);

    const today      = new Date().toISOString().slice(0, 10);
    const weekAgo    = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

    const todayJobs = completed.filter(r => r.completedAt?.startsWith(today));
    const weekJobs  = completed.filter(r => new Date(r.completedAt) >= weekAgo);
    const monthJobs = completed.filter(r => new Date(r.completedAt) >= monthStart);

    const dailyData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const ds = d.toISOString().slice(0, 10);
      const dj = completed.filter(r => r.completedAt?.startsWith(ds));
      dailyData.push({ 
        date: ds, 
        label: d.toLocaleDateString('en-US', { weekday: 'short' }), 
        earnings: dj.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0), 
        jobs: dj.length 
      });
    }

    const mFeedback = await Feedback.find({ mechanicId });
    const avgRating = mFeedback.length > 0 ? (mFeedback.reduce((s, f) => s + f.rating, 0) / mFeedback.length).toFixed(1) : 0;

    const recentJobs = completed
      .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt))
      .slice(0, 10)
      .map(r => ({ id: r.id, serviceType: r.serviceType, cost: r.cost, completedAt: r.completedAt, location: r.location }));

    res.json({
      summary: {
        totalEarnings: totalEarnings.toFixed(2),
        todayEarnings: todayJobs.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0).toFixed(2),
        weekEarnings:  weekJobs.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0).toFixed(2),
        monthEarnings: monthJobs.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0).toFixed(2),
        totalJobs:     completed.length,
        todayJobs:     todayJobs.length,
        weekJobs:      weekJobs.length,
        avgRating:     Number(avgRating),
        totalReviews:  mFeedback.length,
      },
      dailyBreakdown: dailyData,
      recentJobs,
    });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error fetching earnings' }); 
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 9 — ADMIN ROUTES   /api/admin
// ═════════════════════════════════════════════════════════════════════════════
const adminRouter = express.Router();

// GET /api/admin/stats
adminRouter.get('/stats', protect, adminOnly, async (req, res) => {
  try {
    const users     = await User.find();
    const requests  = await Request.find();
    const feedbacks = await Feedback.find();

    const drivers   = users.filter(u => u.role === 'DRIVER');
    const mechanics = users.filter(u => u.role === 'MECHANIC');
    const completed = requests.filter(r => r.status === 'COMPLETED');
    const active    = requests.filter(r => ['PENDING', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status));
    
    const revenue   = completed.reduce((s, r) => s + (parseFloat(r.cost) || 0), 0);
    const avgRating = feedbacks.length > 0 ? (feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length).toFixed(1) : 0;
    
    const sevenAgo  = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    
    res.json({
      stats: {
        totalUsers: users.length,
        totalDrivers: drivers.length,
        totalMechanics: mechanics.length,
        pendingVerification: mechanics.filter(m => m.verificationStatus === 'PENDING').length,
        approvedMechanics:   mechanics.filter(m => m.verificationStatus === 'APPROVED').length,
        totalRequests: requests.length,
        completedRequests: completed.length,
        activeRequests: active.length,
        totalRevenue: revenue.toFixed(2),
        averageRating: Number(avgRating),
        recentRequests: requests.filter(r => new Date(r.createdAt) >= sevenAgo).length,
      },
    });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/admin/users
adminRouter.get('/users', protect, adminOnly, async (req, res) => {
  try {
    const { role, status } = req.query;
    const pagination = parsePagination(req.query);
    if (pagination?.error) return res.status(400).json({ message: pagination.error });
    const filter = {};
    if (role !== undefined) {
      if (typeof role !== 'string' || !['DRIVER', 'MECHANIC', 'ADMIN'].includes(role.toUpperCase())) {
        return res.status(400).json({ message: 'role must be DRIVER, MECHANIC, or ADMIN.' });
      }
      filter.role = role.toUpperCase();
    }
    if (status !== undefined) {
      if (typeof status !== 'string' || !['PENDING', 'APPROVED', 'REJECTED'].includes(status.toUpperCase())) {
        return res.status(400).json({ message: 'status must be PENDING, APPROVED, or REJECTED.' });
      }
      filter.verificationStatus = status.toUpperCase();
    }
    
    let usersQuery = User.find(filter);
    if (pagination) {
      usersQuery = usersQuery.skip(pagination.skip).limit(pagination.limit);
    }
    const users = await usersQuery;
    const safeUsers = users.map(u => sanitizeUser(u));
    
    const total = pagination ? await User.countDocuments(filter) : users.length;
    res.json({
      users: safeUsers,
      total,
      ...(pagination ? { page: pagination.page, limit: pagination.limit } : {}),
    });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/admin/users/:id/documents/:field/:index? — private document access for admins
adminRouter.get(
  '/users/:id/documents/:field/:index?',
  protect,
  adminOnly,
  validatePathId('id'),
  async (req, res) => {
    try {
      const { field, index } = req.params;
      const supportedFields = new Set(['cnicFront', 'cnicBack', 'workshopPics', 'policeCert']);
      if (!supportedFields.has(field)) {
        return res.status(400).json({ message: 'Invalid document field.' });
      }

      const user = await User.findOne({ id: req.params.id });
      if (!user || user.role !== 'MECHANIC') {
        return res.status(404).json({ message: 'Mechanic not found.' });
      }

      let filename;
      if (field === 'workshopPics') {
        if (index === undefined || !/^[0-4]$/.test(index)) {
          return res.status(400).json({ message: 'A valid workshop photo index is required.' });
        }
        filename = user.documents?.workshopPics?.[Number(index)];
      } else {
        if (index !== undefined) {
          return res.status(400).json({ message: 'Document index is not valid for this field.' });
        }
        filename = user.documents?.[field];
      }

      if (
        typeof filename !== 'string'
        || path.basename(filename) !== filename
        || !/^[A-Za-z0-9_-]+-(cnicFront|cnicBack|workshopPics|policeCert)-\d+-[a-f0-9]{16}\.(jpg|png|webp|pdf)$/.test(filename)
      ) {
        return res.status(404).json({ message: 'Document not found.' });
      }

      const filePath = path.join(uploadDir, filename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Document file is unavailable.' });
      }

      res.set({
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.sendFile(filePath, (error) => {
        if (!error) return;
        logApiError(error);
        if (!res.headersSent) res.status(404).json({ message: 'Document file is unavailable.' });
      });
    } catch (error) {
      logApiError(error);
      return res.status(500).json({ message: 'Unable to retrieve document.' });
    }
  },
);

// PATCH /api/admin/users/:id/verify
adminRouter.patch('/users/:id/verify', protect, adminOnly, validatePathId('id'), async (req, res) => {
  try {
    const { verificationStatus } = req.body || {};
    if (!['APPROVED', 'REJECTED'].includes(verificationStatus))
      return res.status(400).json({ message: 'Invalid verification status' });
      
    const user = await User.findOne({ id: req.params.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role !== 'MECHANIC') return res.status(400).json({ message: 'Can only verify mechanics' });
    
    user.verificationStatus = verificationStatus;
    user.verifiedAt         = new Date().toISOString();
    
    await user.save();
    res.json({ message: `Mechanic ${verificationStatus.toLowerCase()} successfully`, user: sanitizeUser(user) });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// DELETE /api/admin/users/:id
adminRouter.delete('/users/:id', protect, adminOnly, validatePathId('id'), async (req, res) => {
  try {
    const user = await User.findOne({ id: req.params.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    
    user.isActive  = false;
    user.deletedAt = new Date().toISOString();
    await user.save();
    
    res.json({ message: 'User deactivated successfully' });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// PATCH /api/admin/users/:id/status
adminRouter.patch('/users/:id/status', protect, adminOnly, validatePathId('id'), async (req, res) => {
  try {
    if (typeof req.body?.isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean.' });
    }
    const user = await User.findOne({ id: req.params.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.isActive = req.body.isActive;
    user.deletedAt = user.isActive ? null : new Date().toISOString();
    await user.save();
    res.json({ message: user.isActive ? 'User unblocked successfully' : 'User blocked successfully', user: sanitizeUser(user) });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error updating user status' });
  }
});

// GET /api/admin/users/:id/requests
adminRouter.get('/users/:id/requests', protect, adminOnly, validatePathId('id'), async (req, res) => {
  try {
    const requests = await Request.find({ $or: [{ driverId: req.params.id }, { mechanicId: req.params.id }] }).sort({ createdAt: -1 });
    res.json({ requests });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error fetching service history' });
  }
});

// GET /api/admin/requests
adminRouter.get('/requests', protect, adminOnly, async (req, res) => {
  try {
    const requestedStatus = req.query.status;
    if (requestedStatus !== undefined && typeof requestedStatus !== 'string') {
      return res.status(400).json({ message: 'Status must be a single value' });
    }

    const status = (requestedStatus || 'ALL').toUpperCase();
    const statusFilters = {
      ALL: null,
      PENDING: 'PENDING',
      ACTIVE: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
      COMPLETED: 'COMPLETED',
    };
    if (!Object.prototype.hasOwnProperty.call(statusFilters, status)) {
      return res.status(400).json({ message: 'Status must be ALL, PENDING, ACTIVE, or COMPLETED' });
    }

    const requestFilter = statusFilters[status] ? { status: statusFilters[status] } : {};
    const requests = await Request.find(requestFilter).sort({ createdAt: -1 }).lean();
    const participantIds = [...new Set(requests.flatMap((request) => [
      request.driverId,
      request.mechanicId,
    ]).filter(Boolean))];
    const participants = await User.find({ id: { $in: participantIds } })
      .select('id fullName role')
      .lean();
    const usersById = new Map(participants.map((participant) => [participant.id, participant]));

    const enrichedRequests = requests.map((request) => {
      const { _id, __v, ...safeRequest } = request;
      const driver = usersById.get(request.driverId);
      const mechanic = usersById.get(request.mechanicId);
      return {
        ...safeRequest,
        driverName: driver?.role === 'DRIVER' ? driver.fullName : null,
        mechanicName: mechanic?.role === 'MECHANIC'
          ? mechanic.fullName
          : request.mechanicName || null,
      };
    });

    res.json({ requests: enrichedRequests, total: enrichedRequests.length });
  } catch (err) { 
    logApiError(err);
    res.status(500).json({ message: 'Server error' }); 
  }
});

// GET /api/admin/payments
adminRouter.get('/payments', protect, adminOnly, async (req, res) => {
  try {
    const completed = await Request.find({ status: 'COMPLETED' }).sort({ completedAt: -1 });
    const totalRevenue = completed.reduce((sum, item) => sum + (parseFloat(item.cost) || 0), 0);
    const platformCommission = totalRevenue * 0.10;
    res.json({
      summary: {
        totalTransactions: completed.length,
        totalRevenue: totalRevenue.toFixed(2),
        serviceCharges: totalRevenue.toFixed(2),
        mechanicEarnings: (totalRevenue - platformCommission).toFixed(2),
        platformCommission: platformCommission.toFixed(2),
        paymentStatus: 'DIRECT_PAYMENT',
        refunds: 0,
      },
      payments: completed,
    });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error fetching payments' });
  }
});

// GET /api/admin/feedback
adminRouter.get('/feedback', protect, adminOnly, async (req, res) => {
  try {
    const feedback = await Feedback.find().sort({ createdAt: -1 });
    res.json({ feedback, total: feedback.length });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error fetching feedback' });
  }
});

// POST /api/admin/notifications
adminRouter.post('/notifications', protect, adminOnly, async (req, res) => {
  try {
    const { userId, title, body, type } = req.body || {};
    if (
      !isStringWithin(userId, 1, 128)
      || !isStringWithin(title, 1, 120)
      || !isStringWithin(body, 1, 1000)
      || (type !== undefined && !isStringWithin(type, 1, 40))
    ) {
      return res.status(400).json({ message: 'userId, title and body are required' });
    }
    const recipient = await User.findOne({ id: userId });
    if (!recipient) return res.status(404).json({ message: 'Recipient not found' });
    const notification = await Notification.create({
      userId,
      title: title.trim(),
      body: body.trim(),
      type: type || 'admin',
    });
    res.status(201).json({ message: 'Notification sent', notification });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error sending notification' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 10 — SUPPORT ROUTES   /api/support
// ═════════════════════════════════════════════════════════════════════════════
const supportRouter = express.Router();

// POST /api/support
supportRouter.post('/', protect, async (req, res) => {
  try {
    const { message } = req.body || {};
    if (!isStringWithin(message, 1, 4000)) {
      return res.status(400).json({ message: 'Message must contain 1 to 4000 characters.' });
    }

    const user = await User.findOne({ id: req.user.id });
    const ticket = new SupportTicket({
      userId:    req.user.id,
      userEmail: req.user.email,
      userName:  user ? user.fullName : '',
      message:   message.trim(),
    });
    await ticket.save();
    res.status(201).json({ message: 'Support ticket submitted. We will get back to you within 24 hours.', ticket });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error submitting ticket' });
  }
});

// GET /api/support/my  — user's own tickets
supportRouter.get('/my', protect, async (req, res) => {
  try {
    const tickets = await SupportTicket.find({ userId: req.user.id }).sort({ createdAt: -1 });
    res.json({ tickets });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/support/all  — admin: all tickets
supportRouter.get('/all', protect, adminOnly, async (req, res) => {
  try {
    const tickets = await SupportTicket.find().sort({ createdAt: -1 });
    res.json({ tickets, total: tickets.length });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// PATCH /api/support/:id/status — admin: update ticket status
supportRouter.patch('/:id/status', protect, adminOnly, validatePathId('id'), async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(status)) return res.status(400).json({ message: 'Invalid status' });
    const ticket = await SupportTicket.findOneAndUpdate({ id: req.params.id }, { $set: { status } }, { new: true });
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });
    res.json({ message: 'Ticket updated', ticket });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  SECTION 11 — PAYMENT ROUTES   /api/payments
// ═════════════════════════════════════════════════════════════════════════════
const paymentRouter = express.Router();

// GET /api/payments/wallet
paymentRouter.get('/wallet', protect, async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ walletBalance: user.walletBalance || 0 });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/payments/wallet/topup
paymentRouter.post('/wallet/topup', protect, async (req, res) => {
  return res.status(501).json({
    message: 'Wallet top-ups are unavailable until a payment provider is configured.',
  });
});

// GET /api/payments/transactions
paymentRouter.get('/transactions', protect, async (req, res) => {
  try {
    let completedReqs;
    if (req.user.role === 'DRIVER') {
      completedReqs = await Request.find({ driverId: req.user.id, status: 'COMPLETED' }).sort({ completedAt: -1 });
    } else if (req.user.role === 'MECHANIC') {
      completedReqs = await Request.find({ mechanicId: req.user.id, status: 'COMPLETED' }).sort({ completedAt: -1 });
    } else {
      completedReqs = await Request.find({ status: 'COMPLETED' }).sort({ completedAt: -1 }).limit(50);
    }

    const transactions = completedReqs.map(r => ({
      id:          r.id,
      description: r.serviceType,
      amount:      r.cost ? Number(r.cost) : 0,
      date:        r.completedAt || r.createdAt,
      type:        req.user.role === 'MECHANIC' ? 'CREDIT' : 'DEBIT',
    }));

    const user = await User.findOne({ id: req.user.id });
    res.json({ transactions, walletBalance: user ? (user.walletBalance || 0) : 0 });
  } catch (err) {
    logApiError(err);
    res.status(500).json({ message: 'Server error fetching transactions' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
//  EXPORTS — Mount all routers
// ═════════════════════════════════════════════════════════════════════════════
module.exports = {
  authRouter,
  requestRouter,
  feedbackRouter,
  chatRouter,
  notifRouter,
  profileRouter,
  earningsRouter,
  adminRouter,
  supportRouter,
  paymentRouter,
};