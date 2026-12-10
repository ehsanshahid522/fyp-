import React from 'react';
import { Platform } from 'react-native';
import { getGeoapifyTileUrlTemplate } from '../services/geoapify';

const ReactNativeMaps = Platform.OS === 'web' ? null : require('react-native-maps');
const MapView = ReactNativeMaps?.default || ReactNativeMaps || null;

export const Marker = ReactNativeMaps?.Marker || null;
export const Polyline = ReactNativeMaps?.Polyline || null;
export const UrlTile = ReactNativeMaps?.UrlTile || null;
export const isNativeMapAvailable = Platform.OS !== 'web' && Boolean(MapView);

/**
 * Shared MapView wrapper configured to render Geoapify OSM-Bright raster tiles
 * via react-native-maps UrlTile without requiring a Google Maps API key.
 */
export function GeoapifyMapView({ children, mapType, ...props }) {
  if (!MapView) return null;

  const tileUrlTemplate = getGeoapifyTileUrlTemplate();
  const resolvedMapType = mapType || (Platform.OS === 'android' ? 'none' : 'standard');

  return (
    <MapView mapType={resolvedMapType} {...props}>
      {UrlTile && tileUrlTemplate ? (
        <UrlTile
          urlTemplate={tileUrlTemplate}
          maximumZ={19}
          flipY={false}
          shouldReplaceMapContent={Platform.OS === 'ios'}
        />
      ) : null}
      {children}
    </MapView>
  );
}
