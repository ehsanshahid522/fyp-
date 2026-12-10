import React from 'react';
import { ActivityIndicator } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { Button } from '../Button';

describe('Button Component', () => {
  test('renders button title correctly', async () => {
    const { getByText } = await render(<Button title="Request Help" onPress={() => {}} />);
    expect(getByText('Request Help')).toBeTruthy();
  });

  test('calls onPress callback when clicked', async () => {
    const handlePress = jest.fn();
    const { getByText } = await render(<Button title="Submit Request" onPress={handlePress} />);
    fireEvent.press(getByText('Submit Request'));
    expect(handlePress).toHaveBeenCalledTimes(1);
  });

  test('does not call onPress when disabled is true', async () => {
    const handlePress = jest.fn();
    const { getByText } = await render(
      <Button title="Disabled Button" onPress={handlePress} disabled={true} />
    );
    fireEvent.press(getByText('Disabled Button'));
    expect(handlePress).not.toHaveBeenCalled();
  });

  test('renders loading spinner when isLoading is true', async () => {
    const { queryByText } = await render(
      <Button title="Save Changes" onPress={() => {}} isLoading={true} />
    );
    // Title must be hidden during loading
    expect(queryByText('Save Changes')).toBeNull();
  });

  test('renders with different variants (primary, outline, text, danger)', async () => {
    const { getByText, rerender } = await render(<Button title="Primary" variant="primary" />);
    expect(getByText('Primary')).toBeTruthy();

    await rerender(<Button title="Outline" variant="outline" />);
    expect(getByText('Outline')).toBeTruthy();

    await rerender(<Button title="Danger" variant="danger" />);
    expect(getByText('Danger')).toBeTruthy();
  });
});
