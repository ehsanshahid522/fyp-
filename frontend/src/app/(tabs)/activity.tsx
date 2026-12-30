import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Badge } from '@/components/Badge';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { ISSUES } from '@/constants/issues';
import { useResource } from '@/hooks/useResource';
import { Status } from '@/components/Live';
import type { Job } from '@/services/types';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { money } from '@/utils/format';
import { DirIcon } from '@/components/DirIcon';

const TABS = [
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'past', label: 'Past' },
] as const;

/** Screen 60 - Activity: ongoing request (if any) and past requests. */
export default function ActivityScreen() {
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const [tab, setTab] = useState<'ongoing' | 'past'>('ongoing');
  const query = useResource<{requests:Job[]}>('/requests/driver',8000);
  const items = (query.data?.requests || []).filter(j =>
    ['CANCELLED','COMPLETED'].includes(j.status) === (tab === 'past'));
  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <AppText variant="title">Activity</AppText>
        <Pressable accessibilityLabel="Refresh" style={styles.filter} onPress={query.refresh}>
          <Ionicons name="refresh-outline" size={20} color={colors.text} />
        </Pressable>
      </View>

      <Segmented options={TABS} value={tab} onChange={setTab} />

      <View style={styles.list}>
        <Status query={query} />
        {query.data && !items.length && <View style={styles.empty}>
          <Ionicons name="time-outline" size={36} color={colors.textPlaceholder} />
          <AppText variant="subtitle">{tab === 'ongoing' ? 'No ongoing requests' : 'No past requests'}</AppText>
        </View>}
        {items.map(item => (
          <Pressable key={item.id} style={styles.card} onPress={() => router.push({
            pathname:item.status === 'PENDING' ? '/request/searching' : '/service/details', params:{id:item.id}
          })}>
            <View style={styles.top}>
              <View style={styles.icon}>
                <MaterialCommunityIcons name={ISSUES.find(i => i.title === item.serviceType)?.icon || 'car'}
                  size={22} color={colors.text} />
              </View>
              <View style={styles.flex}>
                <AppText variant="heading">{item.serviceType}</AppText>
                <AppText variant="caption">{new Date(item.createdAt).toLocaleDateString()} · {item.mechanicName || item.location?.address}</AppText>
              </View>
              {item.status === 'COMPLETED' && <AppText style={styles.amount}>{money(item.totalAmount)}</AppText>}
            </View>
            <View style={styles.bottom}>
              <Badge label={item.status.replace('_',' ')} tone={tab === 'ongoing' ? 'primary' : undefined} />
              <View style={styles.details}>
                <AppText variant="link">{tab === 'ongoing' ? 'Open' : 'Details'}</AppText>
                <DirIcon name="chevron-forward" size={16} color={colors.primaryText} />
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm, marginBottom: spacing.lg },
  filter: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.segmentTrack,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: spacing.md, marginTop: spacing.lg },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.segmentTrack,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amount: { fontFamily: fonts.bold, fontSize: 17 },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  details: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  refund: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.infoTint,
  },
  refundDot: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: colors.info },
  refundText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.info },
});
