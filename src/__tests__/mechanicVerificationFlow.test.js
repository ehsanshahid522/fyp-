import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));
jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
jest.mock('expo-blur', () => ({ BlurView: ({ children }) => children }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));
jest.mock('expo-camera', () => {
  const ReactActual = require('react');
  return {
    CameraView: ReactActual.forwardRef((_props, ref) => {
      ReactActual.useImperativeHandle(ref, () => ({
        takePictureAsync: jest.fn().mockResolvedValue({ uri: 'file:///tmp/face-capture.jpg' }),
      }));
      return null;
    }),
    useCameraPermissions: () => [{ granted: true }, jest.fn()],
  };
});

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => {
    const ReactActual = require('react');
    const Navigator = ({ children }) => <>{children}</>;
    const Screen = ({ name }) => ReactActual.createElement('Text', { testID: `mech-screen-${name}` }, name);
    return { Navigator, Screen };
  },
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: () => {
    const ReactActual = require('react');
    const Navigator = ({ children }) => <>{children}</>;
    const Screen = ({ name }) => ReactActual.createElement('Text', { testID: `mech-tab-${name}` }, name);
    return { Navigator, Screen };
  },
}));

jest.mock('../config/api.config', () => ({
  API_URL: 'https://api.example.invalid/api',
}));

const mockAuthState = {
  user: null,
  token: null,
  pendingBackendSessionRef: { current: null },
  beginSignup: jest.fn(),
  uploadDocs: jest.fn(),
  completePendingSession: jest.fn(),
  updateSessionUser: jest.fn(),
  logout: jest.fn(),
};

jest.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('../screens/mechanic/MechanicDashboard', () => () => null);
jest.mock('../screens/mechanic/IncomingRequestsScreen', () => () => null);
jest.mock('../screens/mechanic/RequestDetailsScreen', () => () => null);
jest.mock('../screens/mechanic/MechanicTrackingScreen', () => () => null);
jest.mock('../screens/mechanic/MechanicVerificationScreen', () => () => null);
jest.mock('../screens/mechanic/EarningsScreen', () => () => null);
jest.mock('../screens/mechanic/MechanicProfileScreen', () => () => null);
jest.mock('../screens/driver/ChatScreen', () => () => null);
jest.mock('../screens/mechanic/ServicesOfferedScreen', () => () => null);
jest.mock('../screens/mechanic/ReviewsScreen', () => () => null);
jest.mock('../screens/mechanic/MechanicSettingsScreen', () => () => null);

import * as DocumentPicker from 'expo-document-picker';
import SignUpScreen from '../screens/auth/SignUpScreen';
import FaceVerificationScreen from '../screens/auth/FaceVerificationScreen';
import MechanicNavigator from '../navigation/MechanicNavigator';

describe('Mechanic signup & verification flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user = null;
    mockAuthState.token = null;
    mockAuthState.pendingBackendSessionRef.current = null;
    global.fetch = jest.fn();
  });

  test('SignUpScreen Step 3 uploads documents and navigates to FaceVerification', async () => {
    mockAuthState.uploadDocs.mockResolvedValue({ success: true });
    let pickCounter = 0;
    DocumentPicker.getDocumentAsync.mockImplementation(() => {
      pickCounter += 1;
      return Promise.resolve({
        canceled: false,
        assets: [{ uri: `file:///tmp/doc-${pickCounter}.jpg`, name: `doc-${pickCounter}.jpg` }],
      });
    });

    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const { getByText } = render(
      <SignUpScreen navigation={navigation} route={{ params: { step: 3 } }} />
    );

    await act(async () => {
      fireEvent.press(getByText('CNIC Front'));
      fireEvent.press(getByText('CNIC Back'));
      fireEvent.press(getByText('Upload Certificate'));
    });
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        fireEvent.press(getByText('Add Photo'));
      });
    }

    await act(async () => {
      fireEvent.press(getByText('Submit for Verification'));
    });

    expect(mockAuthState.uploadDocs).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).toHaveBeenCalledWith('FaceVerification');
  }, 15000);

  test('FaceVerificationScreen submits 3 angles with pending token and navigates to SignUp step 4', async () => {
    const { Animated } = require('react-native');
    jest.spyOn(Animated, 'loop').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
    }));
    jest.spyOn(Animated, 'timing').mockImplementation(() => ({
      start: jest.fn(),
      stop: jest.fn(),
    }));

    const pendingUser = { id: 'mech-1', role: 'MECHANIC', verificationStatus: 'PENDING' };
    const verifiedUser = {
      ...pendingUser,
      faceVerified: true,
      livenessScore: 95,
      biometricMatchScore: 89.2,
      biometricMatchStatus: 'MATCH',
    };
    mockAuthState.pendingBackendSessionRef.current = {
      token: 'pending.jwt.token',
      user: pendingUser,
    };
    mockAuthState.updateSessionUser.mockImplementation(async (nextUser) => {
      mockAuthState.pendingBackendSessionRef.current.user = nextUser;
      return nextUser;
    });

    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        isMatch: true,
        matchScore: 89.2,
        livenessVerified: true,
        livenessScore: 95,
        anglesVerified: 3,
        message: 'CNIC face matches the live scan.',
        user: verifiedUser,
      }),
    });

    jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      buttons?.[0]?.onPress?.();
    });

    const navigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true };
    const { getByLabelText, getByText } = render(<FaceVerificationScreen navigation={navigation} />);

    // Capture Front, Right, Left
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        fireEvent.press(getByLabelText('Capture face angle'));
      });
    }

    await waitFor(() => expect(getByText('Verify Biometric Liveness')).toBeTruthy());

    await act(async () => {
      fireEvent.press(getByText('Verify Biometric Liveness'));
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.example.invalid/api/ai/verify-mechanic-biometric',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer pending.jwt.token' },
      }),
    );
    expect(mockAuthState.updateSessionUser).toHaveBeenCalledWith(verifiedUser);
    expect(navigation.navigate).toHaveBeenCalledWith('SignUp', { step: 4 });
  }, 15000);

  test('SignUpScreen Step 4 completes pending session to enter MechanicApp', async () => {
    mockAuthState.completePendingSession.mockResolvedValue(true);
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const { getByText } = render(
      <SignUpScreen navigation={navigation} route={{ params: { step: 4 } }} />
    );

    expect(getByText('Submission Received!')).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByText('Continue to Dashboard'));
    });

    expect(mockAuthState.completePendingSession).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).not.toHaveBeenCalledWith('Login');
  });

  test('MechanicNavigator enforces FaceVerification guard before MechanicAccess when faceVerified is false', () => {
    mockAuthState.user = {
      id: 'mech-1',
      role: 'MECHANIC',
      verificationStatus: 'PENDING',
      faceVerified: false,
    };

    const { getByTestId, queryByTestId, rerender } = render(<MechanicNavigator />);
    expect(getByTestId('mech-screen-FaceVerification')).toBeTruthy();
    expect(queryByTestId('mech-screen-MechanicAccess')).toBeNull();

    mockAuthState.user = {
      ...mockAuthState.user,
      faceVerified: true,
    };
    rerender(<MechanicNavigator />);
    expect(getByTestId('mech-screen-MechanicAccess')).toBeTruthy();
  });
});
