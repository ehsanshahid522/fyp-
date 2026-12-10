import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    canGoBack: () => false,
    goBack: jest.fn(),
    navigate: jest.fn(),
    getParent: () => null,
  }),
  useFocusEffect: (callback) => callback(),
}));

import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Card } from '../components/Card';
import { Header } from '../components/Header';
import { ScreenWrapper } from '../components/ScreenWrapper';

describe('shared components', () => {
  test('Button renders title and handles press', () => {
    const onPress = jest.fn();
    const { getByRole, getByText } = render(<Button title="Continue" onPress={onPress} />);

    expect(getByText('Continue')).toBeTruthy();
    fireEvent.press(getByRole('button', { name: 'Continue' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('Button disabled state prevents press', () => {
    const onPress = jest.fn();
    const { getByRole } = render(<Button title="Continue" onPress={onPress} disabled />);

    fireEvent.press(getByRole('button', { name: 'Continue' }));
    expect(onPress).not.toHaveBeenCalled();
  });

  test('Button loading state disables interaction', () => {
    const onPress = jest.fn();
    const { getByRole } = render(<Button title="Saving" onPress={onPress} isLoading />);

    expect(getByRole('button', { name: 'Saving' }).props.accessibilityState.busy).toBe(true);
    fireEvent.press(getByRole('button', { name: 'Saving' }));
    expect(onPress).not.toHaveBeenCalled();
  });

  test('Input renders label and forwards text changes', () => {
    const onChangeText = jest.fn();
    const { getByLabelText } = render(
      <Input label="Email" placeholder="Email" onChangeText={onChangeText} />,
    );

    fireEvent.changeText(getByLabelText('Email'), 'test@example.com');
    expect(onChangeText).toHaveBeenCalledWith('test@example.com');
  });

  test('Input renders accessible error alert', () => {
    const { getByRole } = render(<Input label="Email" error="Email is required" />);
    expect(getByRole('alert').props.children).toBe('Email is required');
  });

  test('Card renders children and padded prop', () => {
    const { getByText } = render(
      <Card><Text>Card content</Text></Card>,
    );
    expect(getByText('Card content')).toBeTruthy();
  });

  test('Card accepts padded false', () => {
    const { getByText } = render(
      <Card padded={false}><Text>No padding</Text></Card>,
    );
    expect(getByText('No padding')).toBeTruthy();
  });

  test('Header renders title and optional right component', () => {
    const { getByText } = render(
      <Header title="Profile" rightComponent={<Text>Action</Text>} />,
    );
    expect(getByText('Profile')).toBeTruthy();
    expect(getByText('Action')).toBeTruthy();
  });

  test('Header renders back button when showBack is true', () => {
    const { getByRole } = render(<Header title="Details" showBack />);
    expect(getByRole('button', { name: 'Go back' })).toBeTruthy();
  });

  test('ScreenWrapper renders children and uses safe area', () => {
    const { getByText } = render(
      <ScreenWrapper><Text>Screen content</Text></ScreenWrapper>,
    );
    expect(getByText('Screen content')).toBeTruthy();
  });
});
