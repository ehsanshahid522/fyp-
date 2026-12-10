describe('assertSecureWebApi utility', () => {
  const originalWindow = global.window;

  beforeEach(() => {
    jest.resetModules();
  });

  afterAll(() => {
    global.window = originalWindow;
  });

  test('allows local development URLs when running on local web origin', () => {
    global.window = { location: { hostname: 'localhost' } };
    jest.doMock('../../config/api.config', () => ({
      API_URL: 'http://localhost:5000/api',
    }));
    const { assertSecureWebApi } = require('../secureApi');
    expect(() => assertSecureWebApi()).not.toThrow();
  });

  test('allows HTTPS production URLs', () => {
    global.window = { location: { hostname: 'roadrescue.app' } };
    jest.doMock('../../config/api.config', () => ({
      API_URL: 'https://api.roadrescue.app/api',
    }));
    const { assertSecureWebApi } = require('../secureApi');
    expect(() => assertSecureWebApi()).not.toThrow();
  });

  test('throws error for invalid URL string', () => {
    jest.doMock('../../config/api.config', () => ({
      API_URL: 'invalid_url_format',
    }));
    const { assertSecureWebApi } = require('../secureApi');
    expect(() => assertSecureWebApi()).toThrow('Configure a valid backend API URL before continuing.');
  });

  test('throws error for non-local plain HTTP in remote environments', () => {
    global.window = { location: { hostname: 'roadrescue.app' } };
    jest.doMock('../../config/api.config', () => ({
      API_URL: 'http://api.roadrescue.app/api',
    }));
    const { assertSecureWebApi } = require('../secureApi');
    expect(() => assertSecureWebApi()).toThrow('Configure an HTTPS backend API URL before sending Firebase credentials.');
  });
});
