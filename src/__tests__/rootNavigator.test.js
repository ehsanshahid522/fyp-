import React from 'react';
import { render } from '@testing-library/react-native';

const mockUseAuth = jest.fn();
jest.mock('../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => {
    const Navigator = ({ children }) => <>{children}</>;
    const ReactActual = require('react');
    const Screen = ({ name }) => ReactActual.createElement('Text', { testID: `screen-${name}` }, name);
    return { Navigator, Screen };
  },
}));

jest.mock('../screens/SplashScreen', () => () => null);
jest.mock('../screens/OnboardingScreen', () => () => null);
jest.mock('../navigation/AuthNavigator', () => () => null);
jest.mock('../navigation/DriverNavigator', () => () => null);
jest.mock('../navigation/MechanicNavigator', () => () => null);
jest.mock('../navigation/AdminNavigator', () => () => null);
jest.mock('../screens/CallScreen', () => () => null);

import RootNavigator from '../navigation/RootNavigator';

describe('RootNavigator', () => {
  test('shows loading indicator while session is loading', () => {
    mockUseAuth.mockReturnValue({ userRole: null, isLoading: true });
    const { UNSAFE_getByType } = render(<RootNavigator />);
    expect(UNSAFE_getByType('ActivityIndicator')).toBeTruthy();
  });

  test('shows auth routes for unauthenticated user', () => {
    mockUseAuth.mockReturnValue({ userRole: null, isLoading: false });
    const { getByTestId } = render(<RootNavigator />);
    expect(getByTestId('screen-Splash')).toBeTruthy();
    expect(getByTestId('screen-Onboarding')).toBeTruthy();
    expect(getByTestId('screen-Auth')).toBeTruthy();
  });

  test('shows Driver navigator for DRIVER role', () => {
    mockUseAuth.mockReturnValue({ userRole: 'DRIVER', isLoading: false });
    const { getByTestId } = render(<RootNavigator />);
    expect(getByTestId('screen-DriverApp')).toBeTruthy();
  });

  test('shows Mechanic navigator for MECHANIC role', () => {
    mockUseAuth.mockReturnValue({ userRole: 'MECHANIC', isLoading: false });
    const { getByTestId } = render(<RootNavigator />);
    expect(getByTestId('screen-MechanicApp')).toBeTruthy();
  });

  test('shows Admin navigator for ADMIN role', () => {
    mockUseAuth.mockReturnValue({ userRole: 'ADMIN', isLoading: false });
    const { getByTestId } = render(<RootNavigator />);
    expect(getByTestId('screen-AdminApp')).toBeTruthy();
  });
});
