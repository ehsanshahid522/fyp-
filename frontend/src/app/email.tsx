import { useState } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { api } from '@/services/client';
import { useAction } from '@/hooks/useResource';
import { setVerification, verification, type EmailChallenge } from '@/services/session';

export default function EmailScreen() {
  const router = useRouter();
  const [value, change] = useState(verification.email);
  const { busy, run } = useAction();
  const email = value.trim().toLowerCase();
  const send = () => run(async () => {
    const result = await api<EmailChallenge>('/auth/email/send','POST',{email,purpose:'signup'});
    setVerification({email,purpose:'signup',emailChallengeId:result.emailChallengeId,
      signupTicket:'',staff:false,keep:true});
    router.push('/otp');
  });
  return (
    <Screen headerTitle="Sign up" footer={<Button title="Send code" arrow loading={busy}
      disabled={!/^\S+@\S+\.\S+$/.test(email)} onPress={send} />}>
      <AppText variant="title" style={styles.title}>Enter your email</AppText>
      <AppText variant="subtitle">We’ll send a 6-digit code to verify your email.</AppText>
      <View style={styles.field}>
        <TextField label="Email" icon="mail-outline" placeholder="name@example.com"
          value={value} keyboardType="email-address" autoComplete="email" autoCapitalize="none"
          autoCorrect={false} onChangeText={change} editable={!busy} />
      </View>
      <AppText variant="caption">Check your inbox and spam folder. The code expires in five minutes.</AppText>
    </Screen>
  );
}
const styles = StyleSheet.create({ title:{ marginTop:16, marginBottom:8 }, field:{ marginTop:28, marginBottom:20 } });
