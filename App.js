import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNavigationContainerRef } from '@react-navigation/native';
import { StatusBar } from 'react-native';
import RootNavigator from './src/navigation/RootNavigator';
import { AuthProvider } from './src/context/AuthContext';
import { SocketProvider } from './src/context/SocketContext';
import { colors } from './src/theme/theme';

const navigationRef = createNavigationContainerRef();

export default function App() {
  return (
    <AuthProvider>
      <NavigationContainer ref={navigationRef}>
        <StatusBar barStyle="light-content" backgroundColor={colors.background} />
        <SocketProvider navigationRef={navigationRef}>
          <RootNavigator />
        </SocketProvider>
      </NavigationContainer>
    </AuthProvider>
  );
}
