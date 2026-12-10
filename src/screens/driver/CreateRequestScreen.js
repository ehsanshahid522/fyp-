import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { Header } from '../../components/Header';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { GeoapifyMapView, Marker, isNativeMapAvailable } from '../../components/GeoapifyMapView';
import { colors, typography, spacing, borderRadius } from '../../theme/theme';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';
import { reverseGeocodeCoordinates } from '../../services/geoapify';
import Ionicons from '@expo/vector-icons/Ionicons';

const initialMapRegion = {
  latitude: 31.5204,
  longitude: 74.3587,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};

export default function CreateRequestScreen({ route, navigation }) {
  const { token } = useAuth();
  const defaultService = route.params?.serviceType || 'Flat Tire';
  const [selectedService, setSelectedService] = useState(defaultService);
  const [locationAddress, setLocationAddress] = useState('');
  const [selectedCoordinate, setSelectedCoordinate] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [notes, setNotes] = useState(route.params?.diagnosisSummary || '');
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const geocodeAbortRef = useRef(null);

  const services = ['Tow Truck', 'Flat Tire', 'Battery', 'Lockout', 'Fuel Delivery'];

  useEffect(() => {
    const fetchVehicles = async () => {
      if (!token) return;
      try {
        const res = await fetch(`${API_URL}/profile/vehicles`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.vehicles) && data.vehicles.length > 0) {
          setVehicles(data.vehicles);
          const primary = data.vehicles.find((v) => v.isPrimary) || data.vehicles[0];
          setSelectedVehicle(primary);
        }
      } catch (err) {
        console.log('Could not load saved vehicles:', err.message);
      }
    };
    fetchVehicles();
  }, [token]);

  useEffect(() => () => {
    geocodeAbortRef.current?.abort();
  }, []);

  const handleMapPress = async ({ nativeEvent }) => {
    const coordinate = nativeEvent?.coordinate;
    if (!coordinate) return;

    setSelectedCoordinate(coordinate);
    setLocationError('');

    geocodeAbortRef.current?.abort();
    const controller = new AbortController();
    geocodeAbortRef.current = controller;

    setResolvingAddress(true);
    try {
      const geocoded = await reverseGeocodeCoordinates(
        coordinate.latitude,
        coordinate.longitude,
        { signal: controller.signal },
      );
      if (geocoded?.address && !controller.signal.aborted) {
        setLocationAddress(geocoded.address);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.log('Reverse geocoding error:', err.message);
      }
    } finally {
      if (geocodeAbortRef.current === controller) {
        setResolvingAddress(false);
      }
    }
  };

  const handleContinue = async () => {
    if (!locationAddress.trim() && !selectedCoordinate) {
      setLocationError('Enter an address or tap the map to place a pin.');
      return;
    }

    if (!token) {
      Alert.alert('Authentication Required', 'Please log in as a driver to request assistance.');
      return;
    }

    const coords = selectedCoordinate || {
      latitude: initialMapRegion.latitude,
      longitude: initialMapRegion.longitude,
    };

    const resolvedAddress =
      locationAddress.trim() ||
      `Pinned Location (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`;

    const vehiclePayload = selectedVehicle
      ? {
          make: selectedVehicle.make,
          model: selectedVehicle.model,
          year: selectedVehicle.year,
          color: selectedVehicle.color,
          plateNumber: selectedVehicle.plateNumber,
          vehicleType: selectedVehicle.vehicleType,
        }
      : '';

    setSubmitting(true);
    try {
      const response = await fetch(`${API_URL}/requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          serviceType: selectedService,
          location: {
            address: resolvedAddress,
            latitude: coords.latitude,
            longitude: coords.longitude,
          },
          vehicleDetails: vehiclePayload,
          notes: notes.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        Alert.alert('Request Failed', data.message || 'Could not create roadside request.');
        return;
      }

      const createdRequest = data.request;
      const requestId = createdRequest?.id || createdRequest?._id;

      navigation.navigate('LiveTracking', {
        requestId,
        request: createdRequest,
      });
    } catch (err) {
      console.error('Create request error:', err);
      Alert.alert('Network Error', 'Could not reach the RoadRescue server. Check your Wi-Fi connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenWrapper>
      <Header title="Request Assistance" showBack />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.sectionTitle}>Select Service Type</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.serviceScroll}>
          {services.map((service) => (
            <TouchableOpacity
              key={service}
              style={[
                styles.serviceChip,
                selectedService === service && styles.serviceChipSelected,
              ]}
              onPress={() => setSelectedService(service)}
            >
              <Text
                style={[
                  styles.serviceChipText,
                  selectedService === service && styles.serviceChipTextSelected,
                ]}
              >
                {service}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.formSection}>
          <Input
            label="Pickup Location"
            placeholder="Enter an address or choose a point on the map"
            value={locationAddress}
            onChangeText={(value) => {
              setLocationAddress(value);
              if (value.trim() || selectedCoordinate) setLocationError('');
            }}
            error={locationError}
            icon={<Ionicons name="location" size={20} color={colors.primary} />}
          />

          <View style={styles.mapSection}>
            <Text style={styles.fieldLabel}>Or choose on map</Text>
            <View style={styles.mapPreview}>
              {!isNativeMapAvailable ? (
                <View style={styles.mapFallback}>
                  <Ionicons name="map-outline" size={36} color={colors.secondary} />
                  <Text style={styles.mapFallbackText}>
                    Interactive map selection is available in the mobile app. Enter the pickup address above.
                  </Text>
                </View>
              ) : (
                <GeoapifyMapView
                  style={styles.map}
                  initialRegion={initialMapRegion}
                  onPress={handleMapPress}
                  accessibilityLabel="Map for choosing pickup location"
                >
                  {selectedCoordinate && Marker && (
                    <Marker coordinate={selectedCoordinate} pinColor={colors.primary} />
                  )}
                </GeoapifyMapView>
              )}
            </View>
            <Text style={styles.mapHint}>
              {resolvingAddress ? 'Looking up street address...' : 'Tap the map to place a pickup pin.'}
            </Text>
            {selectedCoordinate && (
              <Text style={styles.coordinateText}>
                Pin selected: {selectedCoordinate.latitude.toFixed(5)}, {selectedCoordinate.longitude.toFixed(5)}
              </Text>
            )}
          </View>

          <View style={styles.vehicleSection}>
            <View style={styles.vehicleHeading}>
              <Text style={styles.fieldLabel}>Saved Vehicle</Text>
              <Text style={styles.optionalLabel}>Optional</Text>
            </View>
            {vehicles.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {vehicles.map((v) => {
                  const isSelected = selectedVehicle?.id === v.id;
                  return (
                    <TouchableOpacity
                      key={v.id || v.plateNumber}
                      style={[styles.serviceChip, isSelected && styles.serviceChipSelected]}
                      onPress={() => setSelectedVehicle(v)}
                    >
                      <Text
                        style={[
                          styles.serviceChipText,
                          isSelected && styles.serviceChipTextSelected,
                        ]}
                      >
                        {v.make} {v.model} ({v.plateNumber})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={styles.vehicleEmptyState}>
                <View style={styles.vehicleIcon}>
                  <Ionicons name="car-outline" size={22} color={colors.secondary} />
                </View>
                <View style={styles.vehicleEmptyText}>
                  <Text style={styles.vehicleEmptyTitle}>No saved vehicles found</Text>
                  <Text style={styles.vehicleEmptyHint}>
                    You can still submit your request or add a vehicle in Profile.
                  </Text>
                </View>
              </View>
            )}
          </View>

          <Input
            label="Notes"
            placeholder="Add any details that may help the mechanic (optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            textAlignVertical="top"
            inputStyle={styles.notesInput}
          />
        </View>

        <View style={styles.footer}>
          {submitting ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Button title="Find Mechanics Nearby" onPress={handleContinue} />
          )}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl },
  sectionTitle: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text,
    marginBottom: spacing.md,
  },
  serviceScroll: { marginBottom: spacing.xl },
  serviceChip: {
    backgroundColor: colors.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.round,
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  serviceChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  serviceChipText: {
    color: colors.text,
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.medium,
  },
  serviceChipTextSelected: { color: colors.white },
  formSection: { marginBottom: spacing.xl },
  fieldLabel: {
    color: colors.text,
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.medium,
    marginBottom: spacing.xs,
  },
  mapSection: { marginBottom: spacing.md },
  mapPreview: {
    height: 190,
    backgroundColor: colors.card,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  map: { flex: 1 },
  mapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.card,
  },
  mapFallbackText: {
    color: colors.textMuted,
    fontSize: typography.sizes.sm,
    lineHeight: 20,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  mapHint: {
    color: colors.textMuted,
    fontSize: typography.sizes.xs,
    marginTop: spacing.xs,
  },
  coordinateText: {
    color: colors.secondary,
    fontSize: typography.sizes.xs,
    marginTop: spacing.xs,
  },
  vehicleSection: { marginBottom: spacing.md },
  vehicleHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  optionalLabel: {
    color: colors.textMuted,
    fontSize: typography.sizes.xs,
  },
  vehicleEmptyState: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
  },
  vehicleIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary + '18',
    borderRadius: borderRadius.round,
    marginRight: spacing.sm,
  },
  vehicleEmptyText: { flex: 1 },
  vehicleEmptyTitle: {
    color: colors.text,
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.medium,
  },
  vehicleEmptyHint: {
    color: colors.textMuted,
    fontSize: typography.sizes.xs,
    lineHeight: 18,
    marginTop: spacing.xs,
  },
  notesInput: {
    minHeight: 96,
    paddingTop: spacing.md,
  },
  footer: { marginTop: spacing.lg },
});