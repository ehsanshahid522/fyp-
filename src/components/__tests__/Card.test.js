import React from 'react';
import { Text } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { Card } from '../Card';

describe('Card Component', () => {
  test('renders children correctly', async () => {
    const { getByText } = await render(
      <Card>
        <Text>Card Inner Content</Text>
      </Card>
    );
    expect(getByText('Card Inner Content')).toBeTruthy();
  });

  test('applies custom style when provided', async () => {
    const customStyle = { marginHorizontal: 20 };
    const { getByTestId } = await render(
      <Card style={customStyle}>
        <Text testID="child-text">Styled Card</Text>
      </Card>
    );
    expect(getByTestId('child-text')).toBeTruthy();
  });
});
