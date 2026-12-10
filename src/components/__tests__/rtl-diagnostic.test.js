import React from 'react';
import { View, Text } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';

describe('RTL render diagnostic', () => {
  test('render returns query functions for a plain View', async () => {
    const result = await render(
      <View>
        <Text>Hello World</Text>
      </View>
    );
    console.log('result type:', typeof result);
    console.log('result keys:', Object.keys(result).join(', '));
    console.log('getByText type:', typeof result.getByText);
    expect(typeof result.getByText).toBe('function');
    expect(result.getByText('Hello World')).toBeTruthy();
  });
});
