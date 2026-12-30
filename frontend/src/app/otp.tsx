import { verification, setVerification, establish, type Session } from '@/services/session';
import { api, report } from '@/services/client';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { InfoBanner } from '@/components/InfoBanner';
import { OtpInput } from '@/components/OtpInput';
import { Screen } from '@/components/Screen';

import { useColors, useStyles, type Palette } from '@/theme';

const RESEND_SECONDS = 60;

/** Screen 5 - Verify the 6-digit code. */
export default function OtpScreen() {
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const { email, purpose } = verification;
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const verify = async () => {
    if (!verification.emailChallengeId) return router.replace('/email');
    setBusy(true);
    try {
      const body = {email,purpose,emailCode:code,emailChallengeId:verification.emailChallengeId};
      if (purpose === 'second') {
        await establish(await api<Session>('/auth/email/verify','POST',body));
      } else {
        const {signupTicket} = await api<{signupTicket:string}>('/auth/email/verify','POST',body);
        setVerification({signupTicket,emailChallengeId:''});
        router.replace('/permissions');
      }
    } catch (error) {
      setCode('');
      report(error);
    } finally { setBusy(false); }
  };
  const resend = async () => {
    if (busy || seconds) return;
    if (purpose === 'second') return router.back();
    setBusy(true);
    try {
      const result = await api<{emailChallengeId:string;resendAfter:number}>('/auth/email/send','POST',{email,purpose});
      setVerification({emailChallengeId:result.emailChallengeId});
      setCode('');
      setSeconds(result.resendAfter);
    } catch (error) { report(error); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (seconds === 0) return;
    const timer = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const timeLabel = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

  return (
    <Screen
      headerTitle="Verification"
      footer={
        <Button
          title="Verify & continue"
          loading={busy}
          disabled={code.length !== 6}
          onPress={verify}
        />
      }
    >
      <AppText variant="title" style={styles.title}>
        Enter the 6-digit code
      </AppText>
      <AppText variant="subtitle">
        <AppText variant="subtitle">Sent to {email}.</AppText>{' '}
        <AppText variant="subtitle" style={{ color: colors.text }} onPress={() => router.back()}>
          Edit
        </AppText>
      </AppText>

      <View style={styles.otp}>
        <OtpInput value={code} onChange={setCode} />
      </View>

      <View style={styles.resend}>
        <Ionicons name="time-outline" size={18} color={colors.textMuted} />
        {seconds > 0 ? (
          <AppText variant="subtitle">Resend code in {timeLabel}</AppText>
        ) : (
          <AppText variant="link" onPress={resend}>
            {purpose === 'second' ? 'Back to sign in' : 'Resend email code'}
          </AppText>
        )}
      </View>

      <InfoBanner text="Never share your email code." />
    </Screen>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    title: { marginTop: 16, marginBottom: 8 },
    otp: { marginTop: 28 },
    resend: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 20 },
  });
