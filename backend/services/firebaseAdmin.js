const fs = require('fs');
const { applicationDefault, cert, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

class FirebaseVerificationError extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.name = 'FirebaseVerificationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * OOP Firebase Admin service for verified email identities.
 */
class FirebaseAdminService {
  getCredential() {
    const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (credentialsPath) {
      if (!fs.existsSync(credentialsPath)) {
        throw new FirebaseVerificationError(
          'Firebase Admin credentials are unavailable.',
          503,
          'firebase-credentials-missing',
        );
      }
      return cert(credentialsPath);
    }
    return applicationDefault();
  }

  hasLocalCredentialsConfigured() {
    const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (credentialsPath) {
      return fs.existsSync(credentialsPath);
    }
    return Boolean(
      process.env.FIREBASE_AUTH_EMULATOR_HOST
      || process.env.K_SERVICE
      || process.env.GOOGLE_CLOUD_PROJECT,
    );
  }

  getAuthClient() {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    if (emulator && (process.env.NODE_ENV !== 'test' || projectId !== 'demo-roadrescue'
      || emulator !== '127.0.0.1:9099')) {
      throw new FirebaseVerificationError('Firebase emulator is restricted to isolated tests.', 503, 'unsafe-emulator');
    }
    if (!projectId) {
      throw new FirebaseVerificationError(
        'Firebase Admin project configuration is missing.',
        503,
        'firebase-config-missing',
      );
    }

    const existingApp = getApps().find((app) => app.options.projectId === projectId);
    const app = existingApp || initializeApp({
      credential: this.getCredential(),
      projectId,
    });
    return getAuth(app);
  }

  init() {
    try {
      if (!this.hasLocalCredentialsConfigured()) {
        return {
          success: false,
          error: 'Set GOOGLE_APPLICATION_CREDENTIALS to a Firebase service-account JSON file for Firebase email accounts.',
        };
      }
      const auth = this.getAuthClient();
      return { success: true, appName: auth.app.name, projectId: process.env.FIREBASE_PROJECT_ID };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
}

const firebaseAdminService = new FirebaseAdminService();

// Firebase stores the verified email identity. Only the server handles numeric SMTP codes.
async function emailIdentity(user) {
  if (!process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIREBASE_EMAIL_SYNC !== 'true') return null;
  const auth = firebaseAdminService.getAuthClient();
  try {
    const {uid} = await auth.createUser({uid:user.id, email:user.email, emailVerified:true, displayName:user.fullName});
    return { uid, rollback: () => auth.deleteUser(uid) };
  } catch (error) {
    if (error.code === 'auth/email-already-exists')
      throw new FirebaseVerificationError('This email already has a Firebase account. Contact support.',409);
    throw new FirebaseVerificationError('Firebase email registration is unavailable.',503);
  }
}

async function checkIdentity(user) {
  if (!user.firebaseUid || user.firebasePhone) return;
  if (!process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIREBASE_EMAIL_SYNC !== 'true') {
    throw new FirebaseVerificationError('Firebase email verification is unavailable.',503);
  }
  const identity = await firebaseAdminService.getAuthClient().getUser(user.firebaseUid);
  if (identity.disabled || !identity.emailVerified || identity.email?.toLowerCase() !== user.email) {
    throw new FirebaseVerificationError('Email account is unavailable.',403);
  }
}

module.exports = {
  FirebaseAdminService, FirebaseVerificationError, emailIdentity, checkIdentity,
  initFirebaseAdmin: () => firebaseAdminService.init(),
};
