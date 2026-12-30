const { randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const BaseService = require('../core/BaseService');
const Validator = require('../core/Validator');
const {
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
} = require('../core/AppError');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const { emailIdentity, checkIdentity } = require('./firebaseAdmin');
const Request = require('../models/Request');
const User = require('../models/User');
const emailOtp = require('./EmailOtp');

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 10 * 60 * 1000;

const DOCUMENT_FILENAME_RE = /^[A-Za-z0-9_-]+-(cnicFront|cnicBack|workshopPics|policeCert|license|utilityBill)-\d+-[a-f0-9]{16}\.(jpg|png|webp|pdf)$/;

class AuthService extends BaseService {
  constructor(uploadDir = path.join(__dirname, '..', 'uploads')) {
    super();
    this.uploadDir = uploadDir;
    this.failedLogins = new Map();
    this.signupTickets = new Map();
  }

  createSession(user) {
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, tv: Number(user.tokenVersion || 0) },
      JWT_SECRET,
      { expiresIn: '30d', algorithm: 'HS256' },
    );
    return { token, user: this.sanitizeUser(user) };
  }

  checkLoginLockout(email) {
    const entry = this.failedLogins.get(email);
    if (!entry) return;
    if (entry.lockedUntil && entry.lockedUntil > Date.now()) {
      throw new TooManyRequestsError('Too many failed login attempts. Please wait a few minutes and try again.');
    }
    if (entry.lockedUntil && entry.lockedUntil <= Date.now()) {
      this.failedLogins.delete(email);
    }
  }

  recordFailedLogin(email) {
    const now = Date.now();
    const current = this.failedLogins.get(email) || { count: 0, lockedUntil: 0 };
    const count = current.count + 1;
    const lockedUntil = count >= MAX_FAILED_LOGINS ? now + LOCKOUT_MS : 0;
    this.failedLogins.set(email, { count, lockedUntil });
  }

  async login(email, password) {
    if (!Validator.isValidEmail(email) || typeof password !== 'string' || !password) {
      throw new ValidationError('Email and password are required');
    }

    const normalizedEmail = email.trim().toLowerCase();
    this.checkLoginLockout(normalizedEmail);

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      this.recordFailedLogin(normalizedEmail);
      throw new ValidationError('Invalid credentials');
    }

    if (user.isActive === false) {
      throw new AuthorizationError('This account is inactive. Contact support.');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      this.recordFailedLogin(normalizedEmail);
      throw new ValidationError('Invalid credentials');
    }

    this.failedLogins.delete(normalizedEmail);
    return this.finishLogin(user);
  }

  async finishLogin(user, secondFactor = false) {
    await checkIdentity(user);
    if (user.privacySettings?.twoFactorEnabled && !secondFactor) {
      const proof = await emailOtp.issue(user.email, 'second', this.emailBinding(user, 'second'));
      return { ...proof, requiresEmailVerification: true };
    }
    return { message: 'Login successful', ...this.createSession(user) };
  }

  emailBinding(user, purpose) {
    if (!user || !user.isActive || user.role === 'ADMIN') return null;
    if (purpose !== 'second' && !user.emailVerified) return null;
    if (purpose === 'login' && user.privacySettings?.twoFactorEnabled) return null;
    if (purpose === 'second' && !user.privacySettings?.twoFactorEnabled) return null;
    return user.id + ':' + (user.tokenVersion || 0);
  }

  async sendEmailCode({ email, purpose }) {
    const address = emailOtp.normalize(email);
    if (!['signup','login','recovery'].includes(purpose)) throw new ValidationError('Invalid email action.');
    const user = await User.findOne({ email: address });
    if (purpose === 'signup') {
      if (user) throw new ConflictError('This email is already registered. Sign in instead.');
      return emailOtp.issue(address, purpose, address);
    }
    return emailOtp.issue(address, purpose, this.emailBinding(user, purpose));
  }

  async verifyEmailCode(body) {
    const { purpose, newPassword } = body;
    const email = emailOtp.normalize(body.email);
    if (purpose === 'signup') {
      emailOtp.consume(email, purpose, email, body);
      const signupTicket = randomUUID();
      const expiresIn = 900;
      this.signupTickets.set(signupTicket, { email, expires: Date.now() + expiresIn * 1000 });
      setTimeout(() => this.signupTickets.delete(signupTicket), expiresIn * 1000).unref();
      return { signupTicket, expiresIn };
    }
    if (!['login', 'recovery', 'second'].includes(purpose)) throw new ValidationError('Invalid email action.');
    if (purpose === 'recovery' && !Validator.isValidPassword(newPassword, 6))
      throw new ValidationError('Choose a valid new password of at least six characters.');
    const user = await User.findOne({ email });
    emailOtp.consume(email, purpose, this.emailBinding(user, purpose), body);
    if (purpose !== 'recovery') return this.finishLogin(user, purpose === 'second');
    await checkIdentity(user);
    const password = await bcrypt.hash(newPassword, 10);
    const changed = await User.updateOne({ id: user.id, tokenVersion: user.tokenVersion, isActive: true },
      { $set: { password }, $inc: { tokenVersion: 1 } });
    if (!changed.modifiedCount) throw new AuthenticationError('Request a new code.');
    return { message:'Password updated. Sign in again.' };
  }

  async registerDriver({ email, signupTicket, fullName, password, city = '', role }) {
    const address = emailOtp.normalize(email);
    if (!Validator.isStringWithin(fullName,2,120) || !Validator.isValidPassword(password,6) ||
        typeof city !== 'string' || city.length > 80 || (role !== undefined && role !== 'DRIVER')) {
      throw new ValidationError('Enter valid driver profile details.');
    }
    const ticket = this.signupTickets.get(signupTicket);
    if (!ticket || ticket.email !== address || ticket.expires <= Date.now()) {
      throw new AuthenticationError('Verify your email again before continuing.');
    }
    this.signupTickets.delete(signupTicket);
    if (await User.exists({email:address})) throw new ConflictError('Sign in with your existing email.');
    const user = new User({
      id: randomUUID(), email:address, emailVerified:true, fullName:fullName.trim(),
      city:city.trim(), password:await bcrypt.hash(password,10), role:'DRIVER', isAvailable:false,
    });
    const identity = await emailIdentity(user);
    if (identity) user.firebaseUid = identity.uid;
    try {
      await user.save();
    } catch (error) {
      if (identity) await identity.rollback().catch(() => this.logError('Email provisioning rollback failed',error));
      throw error;
    }
    return this.createSession(user);
  }

  async switchRole(actor, role) {
    if (actor.role === 'ADMIN') throw new AuthorizationError('Staff cannot switch account mode.');
    if (!['DRIVER','MECHANIC'].includes(role)) throw new ValidationError('Invalid account mode.');
    const user = await User.findOne({id:actor.id,isActive:true,role:actor.role});
    if (!user || role === actor.role) throw new ConflictError('Refresh your account and try again.');
    if (await Request.exists({$or:[{driverId:user.id},{mechanicId:user.id}],
      status:{$in:['PENDING','ACCEPTED','IN_PROGRESS']}})) {
      throw new ConflictError('Finish or cancel your active request before switching.');
    }
    const updates = { role, mechanicEnrolled:true, isAvailable:false, autoAccept:false };
    // An approved driver is not automatically a verified mechanic.
    if (role === 'MECHANIC' && !user.mechanicEnrolled) {
      Object.assign(updates,{verificationStatus:'PENDING',verifiedAt:null,faceVerified:false,biometricMatchStatus:null});
    }
    const updated = await User.findOneAndUpdate({id:user.id,role:actor.role,isActive:true,tokenVersion:user.tokenVersion},
      {$set:updates,$unset:{dispatchLocation:1},$inc:{tokenVersion:1}},{returnDocument:'after'});
    if (!updated) throw new ConflictError('Your account has changed. Sign in again.');
    return this.createSession(updated);
  }

  async changePassword(userId, currentPassword, newPassword) {
    if (typeof currentPassword !== 'string' || !Validator.isValidPassword(newPassword, 1)) {
      throw new ValidationError('Valid currentPassword and newPassword are required.');
    }
    if (newPassword.length < 6) {
      throw new ValidationError('New password must be at least 6 characters');
    }

    const user = this.requireFound(await User.findOne({ id: userId }), 'User not found');
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new ValidationError('Current password is incorrect');
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();
    return { message: 'Password changed successfully' };
  }

  async logout(userId) {
    const user = this.requireFound(await User.findOne({ id: userId }), 'User not found');
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();
    return { message: 'Logged out and session revoked.' };
  }

  async getCurrentUser(userId) {
    const user = this.requireFound(await User.findOne({ id: userId }), 'User not found');
    return { user: this.sanitizeUser(user) };
  }

  async deactivateOwnAccount(userId, currentPassword) {
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new ValidationError('Current password is required to deactivate your account.');
    }

    const user = this.requireFound(await User.findOne({ id: userId }), 'User not found');
    if (user.role === 'ADMIN') {
      throw new AuthorizationError('Admin accounts cannot be self-deactivated.');
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new ValidationError('Current password is incorrect.');
    }

    user.isActive = false;
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.deletedAt = new Date().toISOString();
    await user.save();
    return { message: 'Account deactivated successfully.' };
  }

  async removeFiles(files = []) {
    await Promise.all(files.map(async (filePath) => {
      try {
        await fs.promises.unlink(filePath);
      } catch (error) {
        if (error.code !== 'ENOENT') this.logError('File cleanup failed', error);
      }
    }));
  }

  async verifyUploadedFileSignatures(uploadedFiles) {
    for (const file of uploadedFiles) {
      const handle = await fs.promises.open(file.path, 'r');
      try {
        const header = Buffer.alloc(12);
        const { bytesRead } = await handle.read(header, 0, 12, 0);
        if (!Validator.hasValidFileSignature(header.subarray(0, bytesRead), file.mimetype)) {
          throw new ValidationError('Uploaded file content does not match its declared file type.');
        }
      } finally {
        await handle.close();
      }
    }
  }

  async uploadMechanicDocuments(userId, files = {}) {
    const uploadedFiles = Object.values(files).flat();
    const uploadedPaths = uploadedFiles.map((file) => file.path);

    if (
      !files.cnicFront?.[0]
      || !files.cnicBack?.[0]
      || files.workshopPics?.length !== 5
      || !files.license?.[0] || !files.utilityBill?.[0] || !files.policeCert?.[0]
    ) {
      await this.removeFiles(uploadedPaths);
      throw new ValidationError('Upload a CNIC front and back, a driving licence, a utility bill, five workshop photos and a police certificate.');
    }

    try {
      await this.verifyUploadedFileSignatures(uploadedFiles);

      const user = await User.findOne({ id: userId });
      if (!user) {
        await this.removeFiles(uploadedPaths);
        throw new NotFoundError('User not found');
      }

      const previousDocuments = user.documents || {};
      const previousFiles = [
        previousDocuments.license, previousDocuments.utilityBill,
        previousDocuments.cnicFront,
        previousDocuments.cnicBack,
        ...(previousDocuments.workshopPics || []),
        previousDocuments.policeCert,
      ].filter((filename) => typeof filename === 'string' && DOCUMENT_FILENAME_RE.test(filename));

      user.documents = {
        license: files.license[0].filename, utilityBill: files.utilityBill[0].filename,
        cnicFront: files.cnicFront[0].filename,
        cnicBack: files.cnicBack[0].filename,
        workshopPics: files.workshopPics.map((file) => file.filename),
        policeCert: files.policeCert[0].filename,
        uploadedAt: new Date().toISOString(),
      };
      Object.assign(user, {
        verificationStatus: 'PENDING', verifiedAt: null,
        faceVerified: false, faceVerifiedAt: null, livenessScore: null,
        biometricMatchScore: null, biometricMatchStatus: null, biometricCheckedAt: null,
      });
      await user.save();

      await this.removeFiles(previousFiles.map((filename) => path.join(this.uploadDir, filename)));

      return {
        message: 'Verification documents uploaded successfully. Awaiting admin review.',
        documents: user.documents,
        user: this.sanitizeUser(user),
      };
    } catch (error) {
      await this.removeFiles(uploadedPaths);
      throw error;
    }
  }
}

module.exports = AuthService;
