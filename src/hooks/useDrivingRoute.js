import { useEffect, useRef, useState } from 'react';
import { fetchDrivingRoute, isValidCoordinate } from '../services/geoapify';

/**
 * Fetches and caches the Geoapify driving route, distance, and ETA
 * between an origin and destination coordinate pair.
 */
export function useDrivingRoute(origin, destination, enabled = true) {
  const [routeState, setRouteState] = useState({
    coordinates: [],
    distanceText: null,
    etaText: null,
    loading: false,
  });
  const lastFetchedKeyRef = useRef('');

  const valid = Boolean(enabled && isValidCoordinate(origin) && isValidCoordinate(destination));
  const fromLat = valid ? Number(origin.latitude) : null;
  const fromLon = valid ? Number(origin.longitude) : null;
  const toLat = valid ? Number(destination.latitude) : null;
  const toLon = valid ? Number(destination.longitude) : null;
  const routeKey = valid
    ? `${fromLat.toFixed(5)},${fromLon.toFixed(5)}->${toLat.toFixed(5)},${toLon.toFixed(5)}`
    : '';

  useEffect(() => {
    if (!routeKey) {
      lastFetchedKeyRef.current = '';
      setRouteState({ coordinates: [], distanceText: null, etaText: null, loading: false });
      return undefined;
    }

    if (lastFetchedKeyRef.current === routeKey) {
      return undefined;
    }

    const controller = new AbortController();
    setRouteState((prev) => ({ ...prev, loading: true }));

    fetchDrivingRoute(
      { latitude: fromLat, longitude: fromLon },
      { latitude: toLat, longitude: toLon },
      { signal: controller.signal },
    )
      .then((route) => {
        if (controller.signal.aborted) return;
        lastFetchedKeyRef.current = routeKey;
        if (!route) {
          setRouteState({ coordinates: [], distanceText: null, etaText: null, loading: false });
          return;
        }
        setRouteState({
          coordinates: route.coordinates,
          distanceText: route.distanceText,
          etaText: route.etaText,
          loading: false,
        });
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        console.log('Geoapify routing fallback:', err.message);
        setRouteState((prev) => ({ ...prev, loading: false }));
      });

    return () => controller.abort();
  }, [routeKey, fromLat, fromLon, toLat, toLon]);

  return routeState;
}
