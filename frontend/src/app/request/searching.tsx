import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Badge } from '@/components/Badge';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { useLocalSearchParams, Redirect } from 'expo-router';
import { useResource, useAction } from '@/hooks/useResource';
import { Status, address } from '@/components/Live';
import { Screen } from '@/components/Screen';
import { api } from '@/services/client';
import { showAlert } from '@/utils/alert';
import type { Job } from '@/services/types';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { clock } from '@/utils/format';

export default function SearchingScreen() {
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const {id} = useLocalSearchParams<{id:string}>();
  const query = useResource<{request:Job}>('/requests/'+id,6000);
  const job = query.data?.request;
  const { run, busy } = useAction();
  const [elapsed, setElapsed] = useState(0);
  const created = job?.createdAt;
  useEffect(() => {
    if (!created) return;
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now()-Date.parse(created))/1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [created]);
  if (job && job.status !== 'PENDING') return <Redirect href={{pathname:'/service/details',params:{id}}}/>;
  const progress = Math.min(0.1 + elapsed / 120, 1);
  return (
    <Screen headerTitle="Request help" onClose={()=>router.replace('/activity')}>
      <Status query={query} />
      {job && <View style={styles.root}>
        <View style={[styles.ai,{marginVertical:24}]}>
          <Ionicons name="location-outline" size={24} color={colors.primaryText} />
          <AppText style={styles.flex}>{address(job)}</AppText>
        </View>
        <BottomSheet>
        <Badge label="Searching" tone="primary" />
        <AppText variant="title" style={styles.title}>
          Finding mechanics near you
        </AppText>
        <AppText variant="subtitle">{elapsed < 120 ? 'We’ll notify you when a mechanic accepts.' : 'No mechanic has accepted yet. Keep waiting or cancel your request.'}</AppText>

        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>

        <View style={styles.stats}>
          <Stat value={clock(elapsed)} label="elapsed" />
          <Stat value={job.serviceType} label="Issue" />
        </View>
        <Button title="View request" arrow onPress={()=>router.push({pathname:'/service/details',params:{id}})} />
        <Button title="Cancel request" variant="text" loading={busy} onPress={()=>showAlert('Cancel request?',job.serviceType,[
          {text:'Keep',style:'cancel'},
          {text:'Cancel request',onPress:()=>run(async()=>{
            await api('/requests/'+id+'/status','PATCH',{status:'CANCELLED'});
            router.replace('/activity');
          })},
        ])} />
      </BottomSheet>
      </View>}
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.stat}>
      <AppText style={styles.statValue}>{value}</AppText>
      <AppText variant="caption">{label}</AppText>
    </View>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  title: { fontSize: 22, lineHeight: 28 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },
  stats: { flexDirection: 'row', justifyContent: 'space-between', paddingEnd: spacing.xl },
  stat: { gap: 2 },
  statValue: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26 },
  ai: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryTint,
  },
});
