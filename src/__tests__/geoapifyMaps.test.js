import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    goBack: jest.fn(),
    canGoBack: () => true,
    navigate: jest.fn(),
    getParent: () => null,
  }),
  useFocusEffect: () => {},
}));

jest.mock('react-native-maps', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MapView = ({ children, ...props }) => ReactActual.createElement(View, { testID: 'mock-map-view', ...props }, children);
  const Marker = (props) => ReactActual.createElement(View, { testID: 'mock-marker', ...props });
  const Polyline = (props) => ReactActual.createElement(View, { testID: 'mock-polyline', ...props });
  const UrlTile = (props) => ReactActual.createElement(View, { testID: 'mock-url-tile', ...props });
  return {
    __esModule: true,
    default: MapView,
    Marker,
    Polyline,
    UrlTile,
  };
});

jest.mock('../config/api.config', () => ({
  API_URL: 'https://api.example.invalid/api',
}));

jest.mock('../context/SocketContext', () => ({
  useSocket: () => ({
    startCall: jest.fn(() => ({ success: true })),
    joinRequest: jest.fn(),
    socket: { on: jest.fn(), off: jest.fn() },
  }),
}));

const mockAuthState = {
  token: 'test.jwt.token',
  isLoading: false,
  user: { id: 'user-1', role: 'DRIVER' },
};

jest.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

import {
  extractRouteCoordinates,
  fetchDrivingRoute,
  formatDistance,
  formatEta,
  getGeoapifyTileUrlTemplate,
  reverseGeocodeCoordinates,
} from '../services/geoapify';
import * as Location from 'expo-location';
import { GeoapifyMapView, Marker } from '../components/GeoapifyMapView';
import CreateRequestScreen from '../screens/driver/CreateRequestScreen';
import LiveTrackingScreen from '../screens/driver/LiveTrackingScreen';
import MechanicTrackingScreen from '../screens/mechanic/MechanicTrackingScreen';

describe('Geoapify service & map integration', () => {
  const originalKey = process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY = 'test-geoapify-key';
    global.fetch = jest.fn();
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY = originalKey;
  });

  test('builds Geoapify OSM-Bright raster tile URL template from EXPO_PUBLIC_GEOAPIFY_API_KEY', () => {
    expect(getGeoapifyTileUrlTemplate()).toBe(
      'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=test-geoapify-key',
    );
    expect(getGeoapifyTileUrlTemplate('')).toBe('');
  });

  test('formats distance and ETA human-readably', () => {
    expect(formatDistance(750)).toBe('750 m');
    expect(formatDistance(4820)).toBe('4.8 km');
    expect(formatEta(355)).toBe('6 min');
    expect(formatEta(4500)).toBe('1 hr 15 min');
  });

  test('reverseGeocodeCoordinates calls Geoapify reverse endpoint and extracts formatted street address', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        features: [
          {
            properties: {
              formatted: 'Mall Road, Lahore 54000, Pakistan',
              street: 'Mall Road',
              city: 'Lahore',
            },
          },
        ],
      }),
    });

    const result = await reverseGeocodeCoordinates(31.5546, 74.3572);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.geoapify.com/v1/geocode/reverse?lat=31.5546&lon=74.3572&apiKey=test-geoapify-key',
      expect.any(Object),
    );
    expect(result).toEqual({
      address: 'Mall Road, Lahore 54000, Pakistan',
      formatted: 'Mall Road, Lahore 54000, Pakistan',
      street: 'Mall Road',
      city: 'Lahore',
    });
  });

  test('fetchDrivingRoute converts GeoJSON MultiLineString coordinates and calculates distance/ETA', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        features: [
          {
            properties: {
              distance: 3250,
              time: 540,
            },
            geometry: {
              type: 'MultiLineString',
              coordinates: [
                [
                  [74.3587, 31.5204],
                  [74.3612, 31.5248],
                ],
              ],
            },
          },
        ],
      }),
    });

    const route = await fetchDrivingRoute(
      { latitude: 31.5204, longitude: 74.3587 },
      { latitude: 31.5248, longitude: 74.3612 },
    );

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('https://api.geoapify.com/v1/routing?waypoints=31.5204%2C74.3587%7C31.5248%2C74.3612&mode=drive&apiKey=test-geoapify-key'),
      expect.any(Object),
    );
    expect(route).toEqual({
      coordinates: [
        { latitude: 31.5204, longitude: 74.3587 },
        { latitude: 31.5248, longitude: 74.3612 },
      ],
      distanceMeters: 3250,
      durationSeconds: 540,
      distanceText: '3.3 km',
      etaText: '9 min',
    });
    expect(
      extractRouteCoordinates({
        type: 'LineString',
        coordinates: [[74.35, 31.52], [74.36, 31.53]],
      }),
    ).toEqual([
      { latitude: 31.52, longitude: 74.35 },
      { latitude: 31.53, longitude: 74.36 },
    ]);
  });

  test('GeoapifyMapView renders UrlTile with Geoapify tile URL template', () => {
    const { getByTestId } = render(
      <GeoapifyMapView>
        <Marker coordinate={{ latitude: 31.5204, longitude: 74.3587 }} />
      </GeoapifyMapView>,
    );

    const tile = getByTestId('mock-url-tile');
    expect(tile.props.urlTemplate).toBe(
      'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=test-geoapify-key',
    );
    expect(getByTestId('mock-map-view').props.mapType).toBe(
      Platform.OS === 'android' ? 'none' : 'standard',
    );
  });

  test('CreateRequestScreen reverse-geocodes tapped coordinate into Pickup Location field', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('/profile/vehicles')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ vehicles: [] }) });
      }
      if (url.includes('api.geoapify.com/v1/geocode/reverse')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            features: [{ properties: { formatted: 'Gulberg III, Lahore, Pakistan' } }],
          }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    const navigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true };
    const { getByTestId, getByPlaceholderText } = render(
      <CreateRequestScreen navigation={navigation} route={{ params: {} }} />,
    );

    await act(async () => {
      fireEvent(getByTestId('mock-map-view'), 'press', {
        nativeEvent: { coordinate: { latitude: 31.5105, longitude: 74.3441 } },
      });
    });

    await waitFor(() => {
      expect(getByPlaceholderText('Enter an address or choose a point on the map').props.value).toBe(
        'Gulberg III, Lahore, Pakistan',
      );
    });
  });

  test('LiveTrackingScreen fetches Geoapify driving route, renders Polyline, and shows distance/ETA', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('api.geoapify.com/v1/routing')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            features: [
              {
                properties: { distance: 2100, time: 360 },
                geometry: {
                  type: 'MultiLineString',
                  coordinates: [[[74.3642, 31.5269], [74.3587, 31.5204]]],
                },
              },
            ],
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          request: {
            id: 'req-1',
            status: 'ACCEPTED',
            mechanicName: 'Ali Mechanic',
            serviceType: 'Flat Tire',
            location: { address: 'Model Town, Lahore', latitude: 31.5204, longitude: 74.3587 },
            mechanicLocation: { latitude: 31.5269, longitude: 74.3642 },
          },
        }),
      });
    });

    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const { getByTestId, getByText } = render(
      <LiveTrackingScreen
        navigation={navigation}
        route={{
          params: {
            requestId: 'req-1',
            request: {
              id: 'req-1',
              status: 'ACCEPTED',
              mechanicName: 'Ali Mechanic',
              serviceType: 'Flat Tire',
              location: { address: 'Model Town, Lahore', latitude: 31.5204, longitude: 74.3587 },
              mechanicLocation: { latitude: 31.5269, longitude: 74.3642 },
            },
          },
        }}
      />,
    );

    await waitFor(() => {
      expect(getByTestId('mock-polyline').props.coordinates).toHaveLength(2);
      expect(getByText('2.1 km • ETA 6 min')).toBeTruthy();
    });
  });

  test('MechanicTrackingScreen renders Geoapify map, Polyline, and live distance/ETA', async () => {
    global.fetch.mockImplementation((url) => {
      if (url.includes('api.geoapify.com/v1/routing')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            features: [
              {
                properties: { distance: 4100, time: 720 },
                geometry: {
                  type: 'MultiLineString',
                  coordinates: [[[74.365, 31.528], [74.3587, 31.5204]]],
                },
              },
            ],
          }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    const navigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => null };
    const { getByTestId, getByText } = render(
      <MechanicTrackingScreen
        navigation={navigation}
        route={{
          params: {
            requestId: 'req-9',
            isDemoRequest: true,
            request: {
              id: 'req-9',
              status: 'ACCEPTED',
              driverName: 'Test Driver',
              serviceType: 'Battery',
              location: { address: 'Johar Town, Lahore', latitude: 31.5204, longitude: 74.3587 },
              mechanicLocation: { latitude: 31.528, longitude: 74.365 },
            },
          },
        }}
      />,
    );

    await waitFor(() => {
      expect(getByTestId('mock-url-tile')).toBeTruthy();
      expect(getByTestId('mock-polyline').props.coordinates).toHaveLength(2);
      expect(getByText('4.1 km')).toBeTruthy();
      expect(getByText('12 min')).toBeTruthy();
    });
  });

  test('MechanicTrackingScreen sends foreground GPS updates to the request endpoint', async () => {
    const removeSubscription = jest.fn();
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.watchPositionAsync.mockImplementation(async (_options, onLocation) => {
      onLocation({ coords: { latitude: 31.53, longitude: 74.36 } });
      return { remove: removeSubscription };
    });
    global.fetch.mockImplementation((url) => {
      if (url.endsWith('/location')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            request: {
              id: 'req-live',
              status: 'ACCEPTED',
              location: { latitude: 31.5204, longitude: 74.3587 },
              mechanicLocation: { latitude: 31.53, longitude: 74.36 },
            },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          request: {
            id: 'req-live',
            status: 'ACCEPTED',
            location: { latitude: 31.5204, longitude: 74.3587 },
          },
        }),
      });
    });

    const { unmount } = render(
      <MechanicTrackingScreen
        navigation={{ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => null }}
        route={{ params: { requestId: 'req-live' } }}
      />,
    );

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        'https://api.example.invalid/api/requests/req-live/location',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
    const locationUpdate = global.fetch.mock.calls.find(([url]) => url.endsWith('/location'));
    expect(JSON.parse(locationUpdate[1].body)).toEqual({ latitude: 31.53, longitude: 74.36 });

    unmount();
    expect(removeSubscription).toHaveBeenCalled();
  });
});
