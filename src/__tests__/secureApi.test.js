describe('assertSecureWebApi', () => {
  afterEach(() => {
    jest.resetModules();
  });

  test('accepts valid HTTPS backend URL', () => {
    jest.doMock('../config/api.config', () => ({
      API_URL: 'https://api.example.invalid/api',
    }));
    const { assertSecureWebApi } = require('../utils/secureApi');
    expect(() => assertSecureWebApi()).not.toThrow();
  });

  test('rejects invalid backend URL', () => {
    jest.doMock('../config/api.config', () => ({
      API_URL: 'not a url',
    }));
    const { assertSecureWebApi } = require('../utils/secureApi');
    expect(() => assertSecureWebApi()).toThrow(/valid backend API URL/);
  });

  test('rejects insecure remote HTTP backend URL', () => {
    jest.doMock('../config/api.config', () => ({
      API_URL: 'http://api.example.invalid/api',
    }));
    const { assertSecureWebApi } = require('../utils/secureApi');
    expect(() => assertSecureWebApi()).toThrow(/HTTPS backend API URL/);
  });

  test('allows HTTP localhost only for matching local web origin', () => {
    jest.doMock('../config/api.config', () => ({
      API_URL: 'http://localhost:5000/api',
    }));
    const previousWindow = global.window;
    global.window = { location: { hostname: 'localhost' } };
    try {
      const { assertSecureWebApi } = require('../utils/secureApi');
      expect(() => assertSecureWebApi()).not.toThrow();
    } finally {
      global.window = previousWindow;
    }
  });
});
