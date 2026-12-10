import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Input } from '../Input';

describe('Input Component', () => {
  test('renders label and placeholder correctly', async () => {
    const { getByText, getByPlaceholderText } = await render(
      <Input label="Email Address" placeholder="Enter your email" />
    );
    expect(getByText('Email Address')).toBeTruthy();
    expect(getByPlaceholderText('Enter your email')).toBeTruthy();
  });

  test('calls onChangeText when user types into the input', async () => {
    const handleChangeText = jest.fn();
    const { getByPlaceholderText } = await render(
      <Input
        label="Full Name"
        placeholder="Enter full name"
        onChangeText={handleChangeText}
      />
    );
    fireEvent.changeText(getByPlaceholderText('Enter full name'), 'John Doe');
    expect(handleChangeText).toHaveBeenCalledWith('John Doe');
  });

  test('displays error message when error prop is provided', async () => {
    const { getByText } = await render(
      <Input
        label="Password"
        placeholder="Enter password"
        error="Password must be at least 6 characters"
      />
    );
    expect(getByText('Password must be at least 6 characters')).toBeTruthy();
  });

  test('triggers onFocus and onBlur handlers', async () => {
    const handleFocus = jest.fn();
    const handleBlur = jest.fn();
    const { getByPlaceholderText } = await render(
      <Input
        label="Phone"
        placeholder="Enter phone"
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    );
    const input = getByPlaceholderText('Enter phone');
    fireEvent(input, 'focus');
    expect(handleFocus).toHaveBeenCalled();
    fireEvent(input, 'blur');
    expect(handleBlur).toHaveBeenCalled();
  });
});
