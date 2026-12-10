module.exports = {
  preset: 'jest-expo',
  cacheDirectory: '<rootDir>/.jest-cache',
  setupFiles: ['<rootDir>/jest.setup.js'],
  testMatch: [
    '<rootDir>/src/**/__tests__/**/*.test.js',
    '<rootDir>/src/**/?(*.)+(spec|test).js',
  ],
  moduleNameMapper: {
    '^react-native/setup-env$': '<rootDir>/jest.setup.js',
    '^react-native/asset-registry$': '<rootDir>/jest.setup.js',
    '^react-native/Libraries/Image/AssetRegistry$': '<rootDir>/jest.setup.js',
  },
  clearMocks: true,
};
