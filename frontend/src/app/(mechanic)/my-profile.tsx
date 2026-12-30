import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSession, logout, switchMode } from '@/services/session';
import { useAction, useResource } from '@/hooks/useResource';
import { Status } from '@/components/Live';

import { AppText } from '@/components/AppText';
import { Chip } from '@/components/Chip';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { useMechanicStore } from '@/store/mechanicStore';
import { useOnboardingStore, type Language } from '@/store/onboardingStore';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { initials } from '@/utils/format';
import { DirIcon } from '@/components/DirIcon';
import { useSettingsStore } from '@/store/settingsStore';

const LANGS = [
  { value: 'en', label: 'EN' },
  { value: 'ur', label: 'اردو' },
] as const;

/** Screen 64 - Mechanic profile and settings. */
export default function MechanicProfileScreen() {
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const themeMode = useSettingsStore((s) => s.themeMode);
  const themeLabel = { system: 'System default', light: 'Light', dark: 'Dark' }[themeMode];
  const m = useMechanicStore();
  const { language, setLanguage } = useOnboardingStore();

  const user = useSession(state=>state.user);
  const { run } = useAction();
  const review = useResource<{stats:{averageRating:number; completedJobs:number; trustScore:number|null; totalReviews:number};
    feedback:{id:string;rating:number;comment?:string}[]}>('/feedback/mechanic/' + user?.id);
  const bank = useResource<{bank:{lastFour:string}|null}>('/profile/bank');
  const stats = review.data?.stats;
  const STATS = [
    {value:stats?.totalReviews ? String(stats.averageRating) : '—',label:'Rating'},
    {value:String(stats?.completedJobs ?? 0),label:'Jobs'},
    {value:String(stats?.trustScore ?? '—'),label:'Trust score'},
  ];
  const name = user?.fullName || m.name;
  const payoutTail = bank.data?.bank?.lastFour;
  const expertise = [
    ...m.types.map((t) => (t === 'car' ? 'Car' : 'Bike')),
    ...m.gears,
    ...m.fuels,
  ];

  const rows: { icon: keyof typeof Ionicons.glyphMap; title:string; value:string; onPress:()=>void }[] = [
    {icon:'person-outline',title:'My details',value:user?.city || '',onPress:()=>router.push('/me/edit-profile')},
    {icon:'document-text-outline',title:'My documents',value:user?.verificationStatus || '',onPress:()=>router.push('/mechanic/documents')},
    {icon:'wallet-outline',title:'Payout account',value:payoutTail ? '•••• '+payoutTail : 'Bank details',onPress:()=>router.push('/mechanic/bank')},
    {icon:'notifications-outline',title:'Notifications',value:'',onPress:()=>router.push('/me/notifications')},
    {icon:'settings-outline',title:'Settings',value:themeLabel,onPress:()=>router.push('/me/settings')},
    {icon:'help-buoy-outline',title:'Help & support',value:'',onPress:()=>router.push('/me/support')},
  ];

  return (
    <Screen edges={['top']}>
      <View style={styles.top}>
        <View style={styles.avatar}>
          <AppText style={styles.avatarText}>{initials(name)}</AppText>
        </View>
        <AppText variant="title">{name}</AppText>
        <View style={styles.verified}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <AppText variant="caption">Verified mechanic</AppText>
        </View>
      </View>

      <View style={styles.stats}>
        {STATS.map((s) => (
          <View key={s.label} style={styles.stat}>
            <AppText style={styles.statValue}>{s.value}</AppText>
            <AppText variant="caption">{s.label}</AppText>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHead}>
          <AppText variant="heading">Vehicle expertise</AppText>
          <AppText variant="link" onPress={() => router.push({ pathname: '/mechanic/expertise', params: { edit: '1' } })}>
            Edit
          </AppText>
        </View>
        <View style={styles.chips}>
          {expertise.map((e) => (
            <Chip key={e} label={e} selected={false} onPress={() => router.push({ pathname: '/mechanic/expertise', params: { edit: '1' } })} />
          ))}
        </View>
      </View>

      <View style={styles.list}>
        <View style={styles.row}>
          <Ionicons name="language-outline" size={22} color={colors.text} />
          <View style={styles.flex}>
            <AppText variant="heading">App language</AppText>
            <AppText variant="caption">Jobs, chat & AI briefs</AppText>
          </View>
          <View style={styles.lang}>
            <Segmented options={LANGS} value={language} onChange={(v: Language) => setLanguage(v)} />
          </View>
        </View>
        {rows.map((r) => (
          <Pressable key={r.title} onPress={r.onPress} style={[styles.row, styles.border]}>
            <Ionicons name={r.icon} size={22} color={colors.text} />
            <View style={styles.flex}>
              <AppText variant="heading">{r.title}</AppText>
              <AppText variant="caption">{r.value}</AppText>
            </View>
            <DirIcon name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <AppText variant="heading">Customer reviews</AppText>
        <Status query={review} empty={!stats?.totalReviews}/>
        {review.data?.feedback?.map(item=><View key={item.id} style={styles.row}>
          <Ionicons name="star" size={16} color={colors.primaryText} />
          <AppText>{item.rating}/5</AppText>
          <AppText raw style={styles.flex}>{item.comment}</AppText>
        </View>)}
      </View>
      <Pressable
        onPress={()=>run(async()=>{ await switchMode('DRIVER');router.replace('/'); })}
        style={[styles.list, styles.row]}>
        <Ionicons name="swap-horizontal" size={22} color={colors.primaryText} />
        <AppText variant="link" style={styles.flex}>
          Switch to driver app
        </AppText>
      </Pressable>

      <Pressable onPress={logout} style={styles.logout}>
        <Ionicons name="log-out-outline" size={20} color={colors.danger} />
        <AppText style={{ color: colors.danger, fontFamily: fonts.semibold }}>Log out</AppText>
      </Pressable>
    </Screen>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  top: { alignItems: 'center', gap: 6, marginBottom: spacing.lg },
  avatar: { width: 80, height: 80, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  avatarText: { fontFamily: fonts.bold, fontSize: 28, color: colors.text },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stats: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statValue: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28 },
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.lg },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  list: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14 },
  border: { borderTopWidth: 1, borderTopColor: colors.border },
  lang: { width: 110 },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48 },
});
