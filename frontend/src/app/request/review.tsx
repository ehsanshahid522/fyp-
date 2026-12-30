import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { RequestScreen } from '@/components/RequestScreen';
import { getIssue } from '@/constants/issues';
import { api, attach } from '@/services/client';
import { useAction } from '@/hooks/useResource';
import type { Job } from '@/services/types';
import { useActiveVehicle } from '@/hooks/useActiveVehicle';
import { useRequestStore } from '@/store/requestStore';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { vehicleTitle } from '@/utils/format';
import { DirIcon } from '@/components/DirIcon';

/** Screen 14 - Request step 4: review the request. */
export default function ReviewScreen() {
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const vehicle = useActiveVehicle();
  const { busy, run } = useAction();
  const draft = useRequestStore();
  const issue = getIssue(draft.issue);
  const submit = () =>
    run(async () => {
      const payload = {
        serviceType: issue?.title,
        location: { ...draft.point, address: draft.landmark.trim() || undefined },
        vehicleDetails: vehicle.make ? vehicle : '',
        notes: [draft.spot, draft.notes.trim()].filter(Boolean).join(' · '),
      };
      const form = new FormData();
      form.append('request', JSON.stringify(payload));
      for (const uri of draft.photos) await attach(form,'photos',uri);
      if (draft.voiceUri) await attach(form,'voice',draft.voiceUri,true);
      const {request} = await api<{request:Job}>('/requests','POST',
        draft.photos.length || draft.voiceUri ? form : payload);
      draft.reset();
      router.dismissTo({ pathname: '/request/searching', params: { id: request.id } });
    });
  const [agreed, setAgreed] = useState(true);
  return (
    <RequestScreen
      step={4}
      stepName="Review"
      footer={
        <Pressable
          accessibilityRole="button"
          disabled={!agreed || busy || !issue || (!draft.point && !draft.landmark.trim())}
          onPress={submit}
          style={[styles.pay, !agreed && styles.payDisabled]}>
          <Ionicons name="shield-checkmark-outline" size={20} color={agreed ? colors.onPrimary : colors.disabledText} />
          <AppText style={[styles.payText, !agreed && { color: colors.disabledText }]}>{busy ? 'Searching…' : 'Find mechanics'}</AppText>
        </Pressable>
      }>
      {/* summary */}
      <View style={styles.card}>
        <SummaryRow icon="battery-charging-outline" label="Issue" value={issue?.title ?? '—'} />
        <SummaryRow icon="car-outline" label="Vehicle" value={`${vehicleTitle(vehicle)} · ${vehicle.fuel} · ${vehicle.transmission === 'Automatic' ? 'Auto' : 'Manual'}`} />
        <SummaryRow icon="location-outline" label="Location" value={draft.landmark || [draft.point?.latitude,draft.point?.longitude].join(', ')} />

        {!!draft.photos.length && <AppText>Photos · {draft.photos.length}</AppText>}
        {!!draft.voiceUri && <AppText>Voice note · {draft.voiceSeconds}s</AppText>}
        {!!draft.notes && <AppText raw>{draft.notes}</AppText>}
        <View style={styles.divider} />
        <View style={styles.costRow}>
          <AppText variant="subtitle" style={{ color: colors.text }}>
            Service cost
          </AppText>
          <AppText variant="heading">
            Agree before repair
          </AppText>
        </View>
        <AppText variant="caption">Paid to the mechanic after the job.</AppText>
      </View>

      {/* deposit */}
      <View style={styles.deposit}>
        <View style={styles.depositHead}>
          <View style={styles.shield}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.text} />
          </View>
          <View style={styles.flex}>
            <AppText variant="heading" style={styles.depositTitle}>
              Security fee
            </AppText>
            <AppText variant="caption" style={{ color: colors.primaryText }}>
              Included in your final bill
            </AppText>
          </View>
          <AppText style={styles.amount}>10%</AppText>
        </View>
        <Rule ok text="No advance payment" />
        <Rule ok text="Review repair and distance charges before payment" />
        <Rule text="Confirm the amount with your mechanic first" />
      </View>

      {/* payment method */}
      <Pressable onPress={() => router.push('/me/payments')} style={styles.payWith}>
        <View style={styles.walletIcon}>
          <Ionicons name="wallet-outline" size={20} color={colors.text} />
        </View>
        <View style={styles.flex}>
          <AppText variant="body">Pay with</AppText>
          <AppText variant="caption">Cash after service</AppText>
        </View>
        <DirIcon name="chevron-forward" size={20} color={colors.textMuted} />
      </Pressable>

      {/* agreement */}
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} onPress={() => setAgreed(!agreed)} style={styles.agree}>
        <View style={[styles.box, agreed && styles.boxChecked]}>{agreed && <Ionicons name="checkmark" size={16} color={colors.onPrimary} />}</View>
        <AppText variant="caption" style={[styles.flex, { color: colors.text }]}>
          I agree to the service fee
        </AppText>
      </Pressable>
    </RequestScreen>
  );
}

function SummaryRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const colors = useColors();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.summaryRow}>
      <View style={styles.summaryIcon}>
        <Ionicons name={icon} size={18} color={colors.text} />
      </View>
      <View style={styles.flex}>
        <AppText variant="caption">{label}</AppText>
        <AppText variant="body">{value}</AppText>
      </View>
    </View>
  );
}

function Rule({ text, ok }: { text: string; ok?: boolean }) {
  const colors = useColors();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.rule}>
      <Ionicons
        name={ok ? 'checkmark-circle-outline' : 'information-circle-outline'}
        size={18}
        color={ok ? colors.success : colors.warning}
      />
      <AppText variant="caption" style={{ color: colors.text }}>
        {text}
      </AppText>
    </View>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  summaryIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: 1, backgroundColor: colors.border },
  costRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deposit: {
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryTint,
  },
  depositHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: 4 },
  shield: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  depositTitle: { fontSize: 17 },
  amount: { fontFamily: fonts.bold, fontSize: 22 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  payWith: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  walletIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agree: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  pay: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  payDisabled: { backgroundColor: colors.disabled },
  payText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.onPrimary },
});
