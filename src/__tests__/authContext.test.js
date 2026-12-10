import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../config/api.config', () => ({
  API_URL: 'https://api.example.invalid/api',
}));
jest.mock('../utils/secureApi', () => ({
  assertSecureWebApi: jest.fn(),
}));

import { AuthProvider, useAuth } from '../context/AuthContext';

const validBackendToken = 'header.payload.signature';
const validUser = { id: 'driver-1', role: 'DRIVER', fullName: 'Test Driver' };

const AuthProbe = ({ onReady }) => {
  const auth = useAuth();
  React.useEffect(() => {
    onReady?.(auth);
  }, [auth, onReady]);
  return (
    <>
      <Text testID="loading">{String(auth.isLoading)}</Text>
      <Text testID="role">{auth.userRole || 'none'}</Text>
      <TouchableOpacity testID="login" onPress={() => auth.login('test@example.com', 'password')} />
      <TouchableOpacity testID="logout" onPress={auth.logout} />
      <TouchableOpacity testID="begin" onPress={() => auth.beginSignup({
        fullName: 'Test Driver',
        email: 'test@example.com',
        phone: '+923001234567',
        password: 'password',
        role: 'DRIVER',
      })} />
      <TouchableOpacity testID="complete" onPress={() => auth.completePhoneSignup(validBackendToken)} />
    </>
  );
};

describe('AuthContext', () => {
  beforeEach(() => {
    AsyncStorage.getItem.mockReset();
    AsyncStorage.setItem.mockReset();
    AsyncStorage.removeItem.mockReset();
    global.fetch = jest.fn();
  });

  test('initial state starts loading then becomes unauthenticated', async () => {
    AsyncStorage.getItem.mockResolvedValue(null);
    const { getByTestId } = render(
      <AuthProvider><AuthProbe /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    expect(getByTestId('role').props.children).toBe('none');
  });

  test('loads and synchronizes a persisted valid session', async () => {
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'roadrescue_token'
        ? validBackendToken
        : key === 'roadrescue_user'
          ? JSON.stringify(validUser)
          : null,
    ));
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ user: validUser }),
    });
    const { getByTestId } = render(
      <AuthProvider><AuthProbe /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    expect(getByTestId('role').props.children).toBe('DRIVER');
  });

  test('clears persisted data when stored token is missing JWT shape', async () => {
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'roadrescue_token'
        ? 'demo-token'
        : key === 'roadrescue_user'
          ? JSON.stringify(validUser)
          : null,
    ));
    const { getByTestId } = render(
      <AuthProvider><AuthProbe /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('roadrescue_token');
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('roadrescue_user');
  });

  test('login persists a valid backend session', async () => {
    AsyncStorage.getItem.mockResolvedValue(null);
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ token: validBackendToken, user: validUser }),
    });
    const { getByTestId } = render(
      <AuthProvider><AuthProbe /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    await act(async () => {
      fireEvent.press(getByTestId('login'));
    });
    await waitFor(() => expect(getByTestId('role').props.children).toBe('DRIVER'));
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('roadrescue_token', validBackendToken);
  });

  test('login rejects invalid or missing session response', async () => {
    AsyncStorage.getItem.mockResolvedValue(null);
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ token: 'demo-token', user: validUser }),
    });
    let latestAuth;
    const { getByTestId } = render(
      <AuthProvider><AuthProbe onReady={(auth) => { latestAuth = auth; }} /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    await expect(act(async () => latestAuth.login('test@example.com', 'password'))).rejects.toThrow(/valid authenticated session/);
  });

  test('beginSignup stores pending signup details', async () => {
    AsyncStorage.getItem.mockResolvedValue(null);
    let latestAuth;
    const { getByTestId } = render(
      <AuthProvider><AuthProbe onReady={(auth) => { latestAuth = auth; }} /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    act(() => fireEvent.press(getByTestId('begin')));
    await waitFor(() => expect(latestAuth.pendingSignup?.phone).toBe('+923001234567'));
  });

  test('phone signup completion persists Driver session', async () => {
    AsyncStorage.getItem.mockResolvedValue(null);
    let latestAuth;
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ token: validBackendToken, user: validUser }),
    });
    const { getByTestId } = render(
      <AuthProvider><AuthProbe onReady={(auth) => { latestAuth = auth; }} /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));
    act(() => fireEvent.press(getByTestId('begin')));
    await act(async () => {
      await latestAuth.completePhoneSignup(validBackendToken);
    });
    await waitFor(() => expect(getByTestId('role').props.children).toBe('DRIVER'));
  });

  test('mechanic uploadDocs keeps session pending until completePendingSession is called', async () => {
    AsyncStorage.getItem.mockResolvedValue(null);
    let latestAuth;
    const mechanicUser = {
      id: 'mech-1',
      role: 'MECHANIC',
      fullName: 'Test Mechanic',
      verificationStatus: 'PENDING',
      faceVerified: false,
    };
    const docsUser = {
      ...mechanicUser,
      documents: { uploadedAt: '2026-12-01T12:00:00.000Z' },
    };

    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ token: validBackendToken, user: mechanicUser }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          documents: docsUser.documents,
          user: docsUser,
        }),
      });

    const { getByTestId } = render(
      <AuthProvider><AuthProbe onReady={(auth) => { latestAuth = auth; }} /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('loading').props.children).toBe('false'));

    act(() => {
      latestAuth.beginSignup({
        fullName: 'Test Mechanic',
        email: 'mech@example.com',
        phone: '+923001234567',
        password: 'password',
        role: 'MECHANIC',
      });
    });

    await act(async () => {
      await latestAuth.completePhoneSignup(validBackendToken);
    });
    expect(getByTestId('role').props.children).toBe('none');
    expect(latestAuth.pendingBackendSessionRef.current?.token).toBe(validBackendToken);

    const mockAsset = { uri: 'file:///tmp/doc.jpg', name: 'doc.jpg', mimeType: 'image/jpeg' };
    await act(async () => {
      await latestAuth.uploadDocs(mockAsset, mockAsset, [mockAsset], mockAsset);
    });

    // Must remain unauthenticated in RootNavigator so SignUpScreen can navigate to FaceVerification
    expect(getByTestId('role').props.children).toBe('none');
    expect(latestAuth.pendingBackendSessionRef.current?.user?.documents?.uploadedAt).toBe(
      '2026-12-01T12:00:00.000Z',
    );
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();

    await act(async () => {
      await latestAuth.updateSessionUser({ faceVerified: true, livenessScore: 95 });
    });
    expect(latestAuth.pendingBackendSessionRef.current?.user?.faceVerified).toBe(true);

    await act(async () => {
      await latestAuth.completePendingSession();
    });
    await waitFor(() => expect(getByTestId('role').props.children).toBe('MECHANIC'));
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('roadrescue_token', validBackendToken);
  });

  test('logout clears all local authentication state', async () => {
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'roadrescue_token'
        ? validBackendToken
        : key === 'roadrescue_user'
          ? JSON.stringify(validUser)
          : null,
    ));
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ user: validUser }),
    });
    const { getByTestId } = render(
      <AuthProvider><AuthProbe /></AuthProvider>,
    );
    await waitFor(() => expect(getByTestId('role').props.children).toBe('DRIVER'));
    await act(async () => {
      fireEvent.press(getByTestId('logout'));
    });
    await waitFor(() => expect(getByTestId('role').props.children).toBe('none'));
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('roadrescue_token');
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith('roadrescue_user');
  });
});
