jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@react-native-firebase/app', () => ({}));
jest.mock('@react-native-firebase/auth', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    signInWithPhoneNumber: jest.fn(),
  })),
}));

jest.mock('@expo/vector-icons', () => ({
  __esModule: true,
  Ionicons: 'Ionicons',
}));
jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');

jest.mock('expo-blur', () => ({ BlurView: ({ children }) => children }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

jest.mock('expo/src/winter/fetch/ExpoFetchModule', () => ({
  ExpoFetchModule: {
    NativeRequest: class NativeRequest {},
    NativeResponse: class NativeResponse {},
  },
}));

global.IS_REACT_ACT_ENVIRONMENT = true;
