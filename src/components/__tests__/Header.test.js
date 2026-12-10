import React from 'react';
import { Text } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { Header } from '../Header';

const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    goBack: mockGoBack,
    canGoBack: mockCanGoBack,
    navigate: mockNavigate,
    getParent: () => null,
  }),
  useFocusEffect: () => {},
}));

jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');

describe('Header Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders title correctly', async () => {
    const { getByText } = await render(<Header title="Driver Dashboard" />);
    expect(getByText('Driver Dashboard')).toBeTruthy();
  });

  test('does not render back button when showBack is false', async () => {
    const { queryByLabelText } = await render(<Header title="Home Screen" showBack={false} />);
    expect(queryByLabelText('Go back')).toBeNull();
  });

  test('renders back button and calls navigation.goBack() when pressed', async () => {
    const { getByLabelText } = await render(<Header title="Edit Profile" showBack={true} />);
    const backBtn = getByLabelText('Go back');
    expect(backBtn).toBeTruthy();
    fireEvent.press(backBtn);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  test('renders custom rightComponent when provided', async () => {
    const { getByText } = await render(
      <Header title="Settings" rightComponent={<Text>Save</Text>} />
    );
    expect(getByText('Save')).toBeTruthy();
  });
});
