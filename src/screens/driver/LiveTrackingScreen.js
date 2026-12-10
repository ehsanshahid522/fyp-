import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import {
  GeoapifyMapView,
  Marker,
  Polyline,
  isNativeMapAvailable,
} from '../../components/GeoapifyMapView';
import { useDrivingRoute } from '../../hooks/useDrivingRoute';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme/theme';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import Ionicons from '@expo/vector-icons/Ionicons';

const STATUS_META = {
  PENDING: {
    headline: 'Searching for nearby mechanics...',
    subtext: 'Your roadside request is live. Waiting for a mechanic to accept.',
    badgeColor: '#F59E0B',
  },
  ACCEPTED: {
    headline: 'Mechanic is on the way!',
    subtext: 'Your mechanic has accepted the job and is heading to your location.',
    badgeColor: '#3B82F6',
  },
  IN_PROGRESS: {
    headline: 'Service in progress',
    subtext: 'Your mechanic has arrived and is working on your vehicle.',
    badgeColor: '#8B5CF6',
  },
  COMPLETED: {
    headline: 'Service completed!',
    subtext: 'Your roadside assistance is complete. Please rate your experience.',
    badgeColor: '#10B981',
  },
  CANCELLED: {
    headline: 'Request cancelled',
    subtext: 'This service request has been cancelled.',
    badgeColor: '#EF4444',
  },
};

export default function LiveTrackingScreen({ route, navigation }) {
  const { token } = useAuth();
  const { startCall, joinRequest, socket } = useSocket();
  const initialRequest = route?.params?.request || {};
  const requestId = route?.params?.requestId || initialRequest.id || initialRequest._id;

  const [request, setRequest] = useState(initialRequest);
  const [loading, setLoading] = useState(!initialRequest.status && Boolean(requestId));
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (requestId) joinRequest(requestId);
  }, [joinRequest, requestId]);

  useEffect(() => {
    if (!socket || !requestId) return undefined;
    const handleMechanicLocation = (update) => {
      if (String(update?.requestId) !== String(requestId) || !update.mechanicLocation) return;
      setRequest((current) => ({ ...current, mechanicLocation: update.mechanicLocation }));
    };
    socket.on('mechanic:location', handleMechanicLocation);
    return () => socket.off('mechanic:location', handleMechanicLocation);
  }, [requestId, socket]);

  const fetchLatestRequest = useCallback(async () => {
    if (!requestId || !token) return;
    try {
      const response = await fetch(`${API_URL}/requests/${requestId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (response.ok && data.request) {
        setRequest(data.request);
      }
    } catch (err) {
      console.log('Polling request error:', err.message);
    } finally {
      setLoading(false);
    }
  }, [requestId, token]);

  useEffect(() => {
    fetchLatestRequest();
    const status = (request?.status || '').toUpperCase();
    if (['COMPLETED', 'CANCELLED'].includes(status)) return;

    const interval = setInterval(fetchLatestRequest, 4000);
    return () => clearInterval(interval);
  }, [fetchLatestRequest, request?.status]);

  const status = (request?.status || 'PENDING').toUpperCase();
  const meta = STATUS_META[status] || STATUS_META.PENDING;

  const mechanicName =
    request?.mechanicName ||
    route?.params?.mechanicName ||
    (status === 'PENDING' ? 'Assigning Mechanic...' : 'Assigned Mechanic');

  const pickupLat = Number(request?.location?.latitude) || 31.5204;
  const pickupLng = Number(request?.location?.longitude) || 74.3587;
  const pickupAddress =
    typeof request?.location === 'string'
      ? request.location
      : request?.location?.address || 'Pickup location pinned';

  const pickupCoord = { latitude: pickupLat, longitude: pickupLng };
  const hasRealMechanicLocation = (
    Number.isFinite(Number(request?.mechanicLocation?.latitude))
    && Number.isFinite(Number(request?.mechanicLocation?.longitude))
  );
  const mechanicCoord = hasRealMechanicLocation
    ? {
        latitude: Number(request.mechanicLocation.latitude),
        longitude: Number(request.mechanicLocation.longitude),
      }
    : null;

  const showMechanicRoute = (
    (status === 'ACCEPTED' || status === 'IN_PROGRESS')
    && hasRealMechanicLocation
  );
  const {
    coordinates: routeCoordinates,
    distanceText: routeDistanceText,
    etaText: routeEtaText,
  } = useDrivingRoute(mechanicCoord, pickupCoord, showMechanicRoute);

  const getVehicleDisplay = () => {
    const v = request?.vehicleDetails;
    if (!v) return `${request?.serviceType || 'Roadside'} Assistance`;
    if (typeof v === 'string') return v;
    const text = [v.color, v.make, v.model, v.plateNumber ? `• ${v.plateNumber}` : '']
      .filter(Boolean)
      .join(' ');
    return text || `${request?.serviceType || 'Roadside'} Assistance`;
  };

  const handleCancelRequest = () => {
    if (!requestId) return;
    Alert.alert(
      'Cancel Request',
      'Are you sure you want to cancel this roadside assistance request?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              const res = await fetch(`${API_URL}/requests/${requestId}/status`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ status: 'CANCELLED' }),
              });
              const data = await res.json();
              if (res.ok) {
                setRequest(data.request || { ...request, status: 'CANCELLED' });
              } else {
                Alert.alert('Cannot Cancel', data.message || 'Unable to cancel request.');
              }
            } catch (err) {
              Alert.alert('Error', 'Network error while cancelling request.');
            } finally {
              setCancelling(false);
            }
          },
        },
      ]
    );
  };

  const handleCallMechanic = () => {
    const mechanicId = request?.mechanicId || request?.mechanic?.id || route?.params?.mechanicId;
    const result = startCall(requestId, mechanicId, mechanicName);
    if (!result.success) {
      Alert.alert('Call unavailable', result.message);
      return;
    }
    navigation.navigate('Call');
  };

  return (
    <ScreenWrapper useSafeArea={false}>
      <View style={styles.mapContainer}>
        {!isNativeMapAvailable ? (
          <View style={styles.mapPlaceholder}>
            <Ionicons name="navigate-circle" size={64} color={colors.primary} />
            <Text style={styles.mapText}>{pickupAddress}</Text>
            <Text style={styles.mapSubText}>
              Status: {status} • Coordinates: {pickupLat.toFixed(4)}, {pickupLng.toFixed(4)}
              {routeDistanceText && routeEtaText ? ` • ${routeDistanceText} (${routeEtaText})` : ''}
            </Text>
          </View>
        ) : (
          <GeoapifyMapView
            style={styles.map}
            region={{
              latitude: pickupLat,
              longitude: pickupLng,
              latitudeDelta: 0.025,
              longitudeDelta: 0.025,
            }}
          >
            {Marker && (
              <Marker
                coordinate={pickupCoord}
                title="Your Pickup Location"
                description={pickupAddress}
                pinColor={colors.primary}
              />
            )}
            {showMechanicRoute && Marker && mechanicCoord && (
              <Marker
                coordinate={mechanicCoord}
                title={mechanicName}
                description={`Live GPS · ${request?.mechanicLocation?.updatedAt ? new Date(request.mechanicLocation.updatedAt).toLocaleTimeString() : 'just now'}`}
                pinColor={colors.success}
              />
            )}
            {showMechanicRoute && Polyline && routeCoordinates.length > 1 && (
              <Polyline
                coordinates={routeCoordinates}
                strokeColor={colors.primary}
                strokeWidth={4}
              />
            )}
          </GeoapifyMapView>
        )}

        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>

        <View style={[styles.livePill, { borderColor: meta.badgeColor }]}>
          <View style={[styles.liveDot, { backgroundColor: meta.badgeColor }]} />
          <Text style={styles.livePillText}>{status.replace('_', ' ')}</Text>
        </View>
      </View>

      <View style={styles.bottomSheet}>
        <View style={styles.dragHandle} />

        {loading ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 20 }} />
        ) : (
          <>
            <View style={styles.statusRow}>
              <Text style={styles.statusText}>{meta.headline}</Text>
              <Text style={styles.distanceText}>{meta.subtext}</Text>
              {(status === 'ACCEPTED' || status === 'IN_PROGRESS') && !hasRealMechanicLocation ? (
                <Text style={styles.distanceText}>Waiting for the mechanic to share live location.</Text>
              ) : null}
              {showMechanicRoute && (routeDistanceText || routeEtaText) ? (
                <View style={styles.routeSummaryRow}>
                  <Ionicons name="navigate-outline" size={15} color={colors.primary} />
                  <Text style={styles.routeSummaryText}>
                    {[routeDistanceText, routeEtaText ? `ETA ${routeEtaText}` : null].filter(Boolean).join(' • ')}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.mechanicInfo}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {status === 'PENDING' ? '?' : mechanicName.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.mechanicDetails}>
                <Text style={styles.mechanicName}>{mechanicName}</Text>
                <View style={styles.ratingRow}>
                  <Ionicons name="construct-outline" size={15} color={colors.primary} />
                  <Text style={styles.ratingText}>
                    {request?.serviceType || 'Roadside Assistance'}
                    {request?.cost ? ` • Rs. ${request.cost}` : ''}
                  </Text>
                </View>
              </View>

              {status !== 'PENDING' && status !== 'CANCELLED' && (
                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    style={[styles.circleBtn, { backgroundColor: colors.primary }]}
                    onPress={() =>
                      navigation.navigate('Chat', {
                        requestId,
                        recipientName: mechanicName,
                        request,
                      })
                    }
                  >
                    <Ionicons name="chatbubble" size={20} color={colors.white} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.circleBtn, { backgroundColor: colors.success }]}
                    onPress={handleCallMechanic}
                  >
                    <Ionicons name="call" size={20} color={colors.white} />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <View style={styles.vehicleInfo}>
              <Text style={styles.vehicleTitle}>Pickup & Vehicle Details</Text>
              <Text style={styles.vehicleDesc}>{pickupAddress}</Text>
              <Text style={styles.vehicleSubDesc}>{getVehicleDisplay()}</Text>
            </View>

            {(status === 'PENDING' || status === 'ACCEPTED') && (
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={handleCancelRequest}
                disabled={cancelling}
              >
                <Text style={styles.cancelBtnText}>
                  {cancelling ? 'Cancelling...' : 'Cancel Request'}
                </Text>
              </TouchableOpacity>
            )}

            {status === 'COMPLETED' && (
              <TouchableOpacity
                style={styles.rateBtn}
                onPress={() =>
                  navigation.navigate('Feedback', {
                    requestId,
                    mechanicId: request?.mechanicId,
                    mechanicName,
                  })
                }
              >
                <Text style={styles.rateBtnText}>Rate & Review Mechanic</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  mapContainer: { flex: 1, backgroundColor: '#1E293B' },
  map: { flex: 1 },
  mapPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    padding: spacing.xl,
  },
  mapText: {
    color: colors.white,
    marginTop: spacing.md,
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    textAlign: 'center',
  },
  mapSubText: {
    color: colors.textMuted,
    marginTop: spacing.xs,
    fontSize: typography.sizes.xs,
    textAlign: 'center',
  },
  backBtn: {
    position: 'absolute',
    top: 50,
    left: spacing.md,
    backgroundColor: colors.card,
    padding: spacing.sm,
    borderRadius: borderRadius.round,
    ...shadows.sm,
  },
  livePill: {
    position: 'absolute',
    top: 52,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  livePillText: {
    color: colors.text,
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.bold,
  },
  bottomSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: borderRadius.xxl,
    borderTopRightRadius: borderRadius.xxl,
    padding: spacing.xl,
    paddingTop: spacing.md,
    ...shadows.md,
  },
  dragHandle: {
    width: 40,
    height: 4,
    backgroundColor: colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  statusRow: { marginBottom: spacing.lg },
  statusText: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.text,
  },
  distanceText: {
    fontSize: typography.sizes.sm,
    color: colors.textMuted,
    marginTop: 4,
  },
  routeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  routeSummaryText: {
    color: colors.primary,
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.bold,
    marginLeft: 6,
  },
  mechanicInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  avatarText: {
    color: colors.white,
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
  },
  mechanicDetails: { flex: 1 },
  mechanicName: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text,
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  ratingText: { color: colors.textMuted, fontSize: typography.sizes.xs, marginLeft: 4 },
  actionButtons: { flexDirection: 'row' },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: spacing.sm,
  },
  vehicleInfo: { marginBottom: spacing.md },
  vehicleTitle: { color: colors.textMuted, fontSize: typography.sizes.xs, marginBottom: 4 },
  vehicleDesc: {
    color: colors.text,
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semibold,
  },
  vehicleSubDesc: { color: colors.textMuted, fontSize: typography.sizes.xs, marginTop: 2 },
  cancelBtn: {
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: '#EF4444',
    alignItems: 'center',
  },
  cancelBtnText: { color: '#EF4444', fontWeight: typography.weights.bold, fontSize: typography.sizes.sm },
  rateBtn: {
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  rateBtnText: { color: colors.white, fontWeight: typography.weights.bold, fontSize: typography.sizes.sm },
});