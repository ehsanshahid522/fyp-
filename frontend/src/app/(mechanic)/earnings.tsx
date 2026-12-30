import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { useResource } from '@/hooks/useResource';
import { Status } from '@/components/Live';
import { useRouter } from 'expo-router';
import type { Job } from '@/services/types';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { dollars } from '@/utils/format';

const RANGES = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'Month' },
] as const;
type Range = (typeof RANGES)[number]['value'];

/** Screen 62 - Earnings: payout balance, weekly chart and recent income. */
export default function EarningsScreen() {
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const q = useResource<{requests:Job[]}>('/requests/mechanic',15000);
  const all = (q.data?.requests || []).filter(j => j.status === 'COMPLETED' && j.completedAt);
  const [range, setRange] = useState<Range>('week');
  const now = new Date();
  const todayIdx = (now.getDay()+6)%7;
  const start = new Date(now.getFullYear(),now.getMonth(),range === 'month' ? 1 :
    now.getDate() - (range === 'week' ? todayIdx : 0));
  const jobs = all.filter(j => new Date(j.completedAt!) >= start);
  const total = (rows:Job[]) => rows.reduce((sum,j) => sum + Number(j.cost),0);
  const headline = total(jobs);
  const available = total(jobs.filter(j=>j.paymentStatus === 'PAID'));
  const recent = jobs.map(j => ({id:j.id,title:j.serviceType,when:new Date(j.completedAt!).toLocaleDateString(),
    note:j.paymentStatus,amount:Number(j.cost)}));
  const labels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const bars = labels.map((_,i)=>total(jobs.filter(j=>(new Date(j.completedAt!).getDay()+6)%7 === i)));
  const max = Math.max(...bars,1);

  return (
    <Screen edges={['top']}>
      <AppText variant="title" style={styles.pageTitle}>
        Earnings
      </AppText>
      <Segmented options={RANGES} value={range} onChange={setRange} />

      <Status query={q} />
      <View style={styles.payout}>
        <AppText variant="caption">Cash confirmed</AppText>
        <AppText style={styles.payoutAmount}>{dollars(available)}</AppText>
        <AppText variant="caption">{jobs.length} jobs · {dollars(headline-available)} unpaid</AppText>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View>
            <AppText variant="caption">{range === 'today' ? 'Today' : range === 'week' ? 'This week' : 'This month'}</AppText>
            <AppText style={styles.total}>{dollars(headline)}</AppText>
          </View>
          <AppText variant="caption" style={{ color: colors.success }}>
            Service charges
          </AppText>
        </View>

        <View style={styles.chart}>
          {bars.map((v, i) => (
            <View key={i} style={styles.barCol}>
              <View style={styles.barTrack}>
                <View style={[styles.bar, { height: `${(v / max) * 100}%` }, i === todayIdx && styles.barToday]} />
              </View>
              <AppText variant="caption">{labels[i]}</AppText>
            </View>
          ))}
        </View>
      </View>

      <AppText variant="caption" style={styles.recentLabel}>
        RECENT
      </AppText>
      <View style={styles.list}>
        {recent.map((r, i) => (
          <Pressable onPress={()=>router.push({pathname:'/service/details',params:{id:r.id}})} key={r.id} style={[styles.row, i > 0 && styles.rowBorder]}>
            <View style={styles.flex}>
              <AppText variant="heading">{r.title}</AppText>
              <AppText variant="caption">
                {r.when}
                {r.note ? ` · ${r.note}` : ''}
              </AppText>
            </View>
            <AppText style={styles.plus}>+{dollars(r.amount)}</AppText>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  pageTitle: { marginBottom: spacing.lg },
  payout: {
    gap: 2,
    padding: spacing.xl,
    marginVertical: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  payoutAmount: { fontFamily: fonts.bold, fontSize: 38, lineHeight: 46 },
  card: { padding: spacing.lg, gap: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  total: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 130 },
  barCol: { flex: 1, height: '100%', alignItems: 'center', gap: 6 },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6, backgroundColor: colors.tabActive },
  barToday: { backgroundColor: colors.primary },
  recentLabel: { marginTop: spacing.xl, marginBottom: spacing.sm, fontFamily: fonts.semibold, letterSpacing: 0.5 },
  list: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  plus: { fontFamily: fonts.bold, fontSize: 16, color: colors.success },
});
