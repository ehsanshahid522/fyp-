// Native Firebase Phone Auth — uses @react-native-firebase/auth
// Works on Android (Play Integrity) and iOS (APNs silent push)
// No visible reCAPTCHA widget needed on native
import auth from '@react-native-firebase/auth';

export const getFirebaseAuth = () => auth();

// Not used on native — reCAPTCHA is handled invisibly by the native SDK
export const createPhoneRecaptcha = () => null;

export const requestPhoneCode = async (phoneNumber) => {
  const normalized = String(phoneNumber || '').replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new Error('Enter a valid phone number in international format, e.g. +923001234567.');
  }
  // Returns a ConfirmationResult — same interface as the web signInWithPhoneNumber
  return auth().signInWithPhoneNumber(normalized);
};

export const getVerifiedPhoneIdToken = async (confirmation, code) => {
  const normalizedCode = String(code || '').trim();
  if (!/^\d{6}$/.test(normalizedCode)) {
    throw new Error('Enter the six-digit verification code.');
  }
  const result = await confirmation.confirm(normalizedCode);
  // Get Firebase ID token — same format accepted by the backend
  return result.user.getIdToken();
};

export const getFirebasePhoneErrorMessage = (error) => {
  const messages = {
    'auth/invalid-phone-number': 'Enter a valid phone number with country code.',
    'auth/invalid-verification-code': 'That verification code is incorrect. Check it and try again.',
    'auth/code-expired': 'That verification code has expired. Request a new code.',
    'auth/session-expired': 'The verification session expired. Request a new code.',
    'auth/too-many-requests': 'Too many attempts. Wait a while before trying again.',
    'auth/quota-exceeded': 'SMS quota has been reached. Try again later.',
    'auth/missing-phone-number': 'Enter a phone number before requesting a code.',
    'auth/operation-not-allowed': 'Phone sign-in is not enabled in Firebase Console.',
    'auth/app-not-authorized': 'This app is not authorized in Firebase Authentication settings.',
  };
  return messages[error?.code] || error?.message || 'Phone verification failed. Please try again.';
};
