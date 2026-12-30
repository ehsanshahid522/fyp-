import { locate } from '@/services/location';
import { useAction } from '@/hooks/useResource';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { MapFrame } from '@/components/MapFrame';
import { Screen } from '@/components/Screen';
import { StepProgress } from '@/components/StepProgress';
import type { Point } from '@/services/types';
import { useRequestStore, type VehicleSpot } from '@/store/requestStore';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { useT } from '@/i18n';

const SPOTS: VehicleSpot[] = ['Road shoulder', 'Parking', 'On the road'];
const DEFAULT_CENTER: Point = { latitude: 31.5204, longitude: 74.3587 };

function mapUri(point?: Point) {
  const { latitude: lat, longitude: lon } = point ?? DEFAULT_CENTER;
  const dx = point ? 0.012 : 0.08;
  const dy = point ? 0.01 : 0.06;
  const box = [lon - dx, lat - dy, lon + dx, lat + dy].join(',');
  return (
    'https://www.openstreetmap.org/export/embed.html?layer=mapnik&bbox=' +
    box +
    (point ? '&marker=' + lat + ',' + lon : '')
  );
}

/** Screen 13 - Request step 3: confirm pickup location. */
export default function LocationScreen() {
  const t = useT();
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const { busy, run } = useAction();
  const { point, landmark, spot, patch } = useRequestStore();

  return (
    <Screen headerTitle="Request help" headerSubtitle="Step 3 of 4 · Location">
      <View style={styles.progress}>
        <StepProgress step={3} />
      </View>

      <View style={styles.mapWrap}>
        <MapFrame uri={mapUri(point)} title="Pickup location map" />
      </View>

      <Button
        title="Use current location"
        loading={busy}
        onPress={() => run(async () => patch({ point: await locate() }))}
      />

      <BottomSheet>
        <View style={styles.addressRow}>
          <View style={styles.pin}>
            <Ionicons name="location" size={18} color={colors.primaryText} />
          </View>
          <View style={styles.flex}>
            <AppText style={styles.overline}>PICKUP LOCATION</AppText>
            <AppText variant="heading" style={styles.address}>
              {point ? [point.latitude, point.longitude].join(', ') : 'Enter an address or use GPS'}
            </AppText>
            <AppText variant="caption">Check your pickup before continuing</AppText>
          </View>
          {!!point && (
            <AppText variant="link" onPress={() => patch({ point: undefined })}>
              Clear GPS
            </AppText>
          )}
        </View>

        <AppText variant="label">Address or directions</AppText>
        <View style={styles.input}>
          <Ionicons name="flag-outline" size={20} color={colors.textMuted} />
          <TextInput
            maxLength={500}
            value={landmark}
            onChangeText={(t) => patch({ landmark: t })}
            placeholder={t('e.g. Opposite Shell petrol pump')}
            placeholderTextColor={colors.textPlaceholder}
            style={styles.inputText}
          />
        </View>

        <AppText variant="label">Where is the vehicle?</AppText>
        <View style={styles.chips}>
          {SPOTS.map((s) => (
            <Chip key={s} label={s} selected={spot === s} onPress={() => patch({ spot: s })} />
          ))}
        </View>

        <Button
          title="Confirm location"
          disabled={!point && !landmark.trim()}
          onPress={() => router.push('/request/review')}
        />
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    progress: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
    mapWrap: {
      borderRadius: radius.lg,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      marginBottom: spacing.md,
    },
    addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    pin: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: colors.primaryTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    overline: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.4, color: colors.textMuted },
    address: { fontSize: 16, lineHeight: 21 },
    input: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      height: 52,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    inputText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text, padding: 0 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  });
