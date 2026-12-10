const GEOAPIFY_BASE_URL = 'https://api.geoapify.com/v1';
const GEOAPIFY_TILE_BASE_URL = 'https://maps.geoapify.com/v1/tile/osm-bright';

export const getGeoapifyApiKey = () => (process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY || '').trim();

export const getGeoapifyTileUrlTemplate = (apiKey = getGeoapifyApiKey()) => {
  if (!apiKey) return '';
  return `${GEOAPIFY_TILE_BASE_URL}/{z}/{x}/{y}.png?apiKey=${apiKey}`;
};

export const isValidCoordinate = (coord) => (
  Boolean(coord)
  && Number.isFinite(Number(coord.latitude))
  && Number.isFinite(Number(coord.longitude))
);

export const formatDistance = (meters) => {
  const value = Number(meters);
  if (!Number.isFinite(value) || value < 0) return null;
  if (value < 1000) return `${Math.round(value)} m`;
  return `${(value / 1000).toFixed(1)} km`;
};

export const formatEta = (seconds) => {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return null;
  const totalMinutes = Math.max(1, Math.round(value / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours} hr` : `${hours} hr ${mins} min`;
};

export const reverseGeocodeCoordinates = async (
  latitude,
  longitude,
  { signal, apiKey = getGeoapifyApiKey() } = {},
) => {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!apiKey || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  const url = `${GEOAPIFY_BASE_URL}/geocode/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&apiKey=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Geoapify reverse geocoding failed (${response.status})`);
  }

  const data = await response.json();
  const props = data?.features?.[0]?.properties;
  if (!props) return null;

  const fallbackParts = [props.address_line1, props.address_line2].filter(Boolean);
  const streetParts = [props.street, props.suburb, props.city, props.country].filter(Boolean);
  const address = (
    props.formatted
    || (fallbackParts.length ? fallbackParts.join(', ') : '')
    || (streetParts.length ? streetParts.join(', ') : '')
  ).trim();

  if (!address) return null;

  return {
    address,
    formatted: props.formatted || address,
    street: props.street || '',
    city: props.city || '',
  };
};

export const extractRouteCoordinates = (geometry) => {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];

  let rawPoints = [];
  if (geometry.type === 'LineString') {
    rawPoints = geometry.coordinates;
  } else if (geometry.type === 'MultiLineString') {
    rawPoints = geometry.coordinates.flat(1);
  }

  return rawPoints
    .filter((pair) => Array.isArray(pair) && pair.length >= 2)
    .map(([lon, lat]) => ({
      latitude: Number(lat),
      longitude: Number(lon),
    }))
    .filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
};

export const fetchDrivingRoute = async (
  origin,
  destination,
  { signal, apiKey = getGeoapifyApiKey() } = {},
) => {
  if (!apiKey || !isValidCoordinate(origin) || !isValidCoordinate(destination)) {
    return null;
  }

  const fromLat = Number(origin.latitude);
  const fromLon = Number(origin.longitude);
  const toLat = Number(destination.latitude);
  const toLon = Number(destination.longitude);

  const waypoints = `${fromLat},${fromLon}|${toLat},${toLon}`;
  const url = `${GEOAPIFY_BASE_URL}/routing?waypoints=${encodeURIComponent(waypoints)}&mode=drive&apiKey=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Geoapify routing failed (${response.status})`);
  }

  const data = await response.json();
  const feature = data?.features?.[0];
  if (!feature) return null;

  const coordinates = extractRouteCoordinates(feature.geometry);
  const distanceMeters = Number(feature.properties?.distance);
  const durationSeconds = Number(feature.properties?.time);

  return {
    coordinates,
    distanceMeters: Number.isFinite(distanceMeters) ? distanceMeters : null,
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : null,
    distanceText: formatDistance(distanceMeters),
    etaText: formatEta(durationSeconds),
  };
};
