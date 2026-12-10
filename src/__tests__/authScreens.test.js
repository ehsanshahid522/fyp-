import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('expo-blur', () => ({ BlurView: ({ children }) => children }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));
jest.mock('../utils/secureApi', () => ({
  assertSecureWebApi: jest.fn(),
}));

const mockAuth = {
  login: jest.fn(),
  beginSignup: jest.fn(),
  uploadDocs: jest.fn(),
  pendingSignup: null,
  completePhoneSignup: jest.fn(),
};

jest.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

const mockRequestPhoneCode = jest.fn();
jest.mock('../services/firebasePhoneAuth', () => ({
  createPhoneRecaptcha: jest.fn(),
  getFirebasePhoneErrorMessage: (error) => error?.message || 'Phone verification failed',
  getVerifiedPhoneIdToken: jest.fn(),
  requestPhoneCode: (...args) => mockRequestPhoneCode(...args),
}));

import LoginScreen from '../screens/auth/LoginScreen';
import SignUpScreen from '../screens/auth/SignUpScreen';
import OtpVerificationScreen from '../screens/auth/OtpVerificationScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';

const navigation = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true });

describe('LoginScreen', () => {
  beforeEach(() => {
    mockAuth.login.mockReset();
  });

  test('shows validation error for missing fields', () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const nav = navigation();
    const { getByRole } = render(<LoginScreen navigation={nav} />);
    fireEvent.press(getByRole('button', { name: 'Sign In' }));
    expect(mockAuth.login).not.toHaveBeenCalled();
  });

  test('submits valid email and password', async () => {
    mockAuth.login.mockResolvedValue({ token: 'header.payload.signature' });
    const nav = navigation();
    const { getByLabelText, getByRole } = render(<LoginScreen navigation={nav} />);

    fireEvent.changeText(getByLabelText('Email or Phone Number'), 'driver@example.com');
    fireEvent.changeText(getByLabelText('Password'), 'password123');
    fireEvent.press(getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(mockAuth.login).toHaveBeenCalledWith('driver@example.com', 'password123');
    });
  });

  test('navigates to forgot password', () => {
    const nav = navigation();
    const { getByText } = render(<LoginScreen navigation={nav} />);
    fireEvent.press(getByText('Forgot Password?'));
    expect(nav.navigate).toHaveBeenCalledWith('ForgotPassword');
  });
});

describe('ForgotPasswordScreen', () => {
  test('rejects invalid phone number', () => {
    const nav = navigation();
    const { getByLabelText, getByText } = render(<ForgotPasswordScreen navigation={nav} />);
    fireEvent.changeText(getByLabelText('Registered Phone Number'), '123');
    fireEvent.press(getByText('Continue to Phone Verification'));
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  test('navigates to OTP verification with normalized Pakistani phone', () => {
    const nav = navigation();
    const { getByLabelText, getByText } = render(<ForgotPasswordScreen navigation={nav} />);
    fireEvent.changeText(getByLabelText('Registered Phone Number'), '03001234567');
    fireEvent.press(getByText('Continue to Phone Verification'));
    expect(nav.navigate).toHaveBeenCalledWith('OtpVerification', {
      mode: 'recovery',
      phone: '+923001234567',
    });
  });
});

describe('SignUpScreen', () => {
  beforeEach(() => {
    mockAuth.beginSignup.mockReset();
  });

  test('starts on role selection and can choose Driver', () => {
    const nav = navigation();
    const { getByText } = render(
      <SignUpScreen navigation={nav} route={{ params: { step: 1 } }} />,
    );
    fireEvent.press(getByText('Continue as Driver'));
    expect(getByText('Sign Up')).toBeTruthy();
  });

  test('validates step two before beginning signup', () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const nav = navigation();
    const { getByText } = render(
      <SignUpScreen navigation={nav} route={{ params: { step: 1 } }} />,
    );
    fireEvent.press(getByText('Continue as Driver'));
    fireEvent.press(getByText('Continue'));
    expect(mockAuth.beginSignup).not.toHaveBeenCalled();
  });

  test('Driver step accepts valid details and navigates to OTP', () => {
    const nav = navigation();
    const { getByText, getByLabelText } = render(
      <SignUpScreen navigation={nav} route={{ params: { step: 1 } }} />,
    );
    fireEvent.press(getByText('Continue as Driver'));
    fireEvent.changeText(getByLabelText('Full Name'), 'Test Driver');
    fireEvent.changeText(getByLabelText('Email Address'), 'driver@example.com');
    fireEvent.changeText(getByLabelText('Phone Number'), '03001234567');
    fireEvent.changeText(getByLabelText('Password'), 'password123');
    fireEvent.changeText(getByLabelText('Confirm Password'), 'password123');
    fireEvent.press(getByText('Continue'));

    expect(mockAuth.beginSignup).toHaveBeenCalledWith({
      fullName: 'Test Driver',
      email: 'driver@example.com',
      phone: '+923001234567',
      password: 'password123',
      role: 'DRIVER',
    });
    expect(nav.navigate).toHaveBeenCalledWith('OtpVerification', { mode: 'signup' });
  });
});

describe('OtpVerificationScreen', () => {
  beforeEach(() => {
    mockRequestPhoneCode.mockReset();
    mockRequestPhoneCode.mockResolvedValue({ confirm: jest.fn() });
  });
  test('shows missing signup details error for signup without pending state', () => {
    mockAuth.pendingSignup = null;
    const nav = navigation();
    const { getByText } = render(
      <OtpVerificationScreen
        navigation={nav}
        route={{ params: { mode: 'signup' } }}
      />,
    );
    expect(getByText(/Signup details are missing/i)).toBeTruthy();
  });

  test('recovery mode renders verification code field', async () => {
    mockAuth.pendingSignup = null;
    const nav = navigation();
    const { getByLabelText } = render(
      <OtpVerificationScreen
        navigation={nav}
        route={{ params: { mode: 'recovery', phone: '+923001234567' } }}
      />,
    );
    await waitFor(() => {
      expect(getByLabelText('Six-digit verification code')).toBeTruthy();
    });
  });
});
