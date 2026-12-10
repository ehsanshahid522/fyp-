import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import DriverDashboard from '../screens/driver/DriverDashboard';

const mockNavigate = jest.fn();

jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback) => {
    const ReactActual = require('react');
    ReactActual.useEffect(callback, [callback]);
  },
}));
jest.mock('../components/ScreenWrapper', () => ({
  ScreenWrapper: ({ children }) => children,
}));
jest.mock('../components/Card', () => ({
  Card: ({ children }) => children,
}));
jest.mock('../components/Button', () => ({
  Button: ({ children, ...props }) => {
    const ReactActual = require('react');
    const { TouchableOpacity, Text } = require('react-native');
    return ReactActual.createElement(
      TouchableOpacity,
      props,
      ReactActual.createElement(Text, null, children),
    );
  },
}));
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { fullName: 'Test Driver' },
    token: 'test-token',
    logout: jest.fn(),
  }),
}));
jest.mock('../config/api.config', () => ({
  API_URL: 'https://api.example.invalid/api',
}));

describe('DriverDashboard request shortcuts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        requests: [
          { id: 'active-request', status: 'ACCEPTED', mechanicId: 'mechanic-active' },
          { id: 'completed-request', status: 'COMPLETED', mechanicId: 'mechanic-completed' },
        ],
      }),
    });
  });

  test('Live Map navigates with the active request ID', async () => {
    const { getByText } = render(<DriverDashboard navigation={{ navigate: mockNavigate }} />);

    await waitFor(() => expect(getByText('Live Map')).toBeTruthy());
    fireEvent.press(getByText('Live Map'));

    expect(mockNavigate).toHaveBeenCalledWith('LiveTracking', { requestId: 'active-request' });
  });

  test('Feedback shortcut navigates with the latest completed request and mechanic IDs', async () => {
    const { getByText } = render(<DriverDashboard navigation={{ navigate: mockNavigate }} />);

    await waitFor(() => expect(getByText('Feedback & Reviews')).toBeTruthy());
    fireEvent.press(getByText('Feedback & Reviews'));

    expect(mockNavigate).toHaveBeenCalledWith(
      'Feedback',
      expect.objectContaining({
        requestId: 'completed-request',
        mechanicId: 'mechanic-completed',
      }),
    );
  });
});
