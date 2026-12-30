import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Platform } from 'react-native';
import { Card, List } from '@/components/Live';
import { useAction } from '@/hooks/useResource';
import { api, attach } from '@/services/client';
import { applyUser } from '@/services/session';
import { type User } from '@/services/types';
import { showAlert } from '@/utils/alert';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { RegistrationScreen } from '@/components/RegistrationScreen';
import { WebCameraModal } from '@/components/WebCameraModal';

import { pickImage } from '@/utils/pickImage';
const angles = ['front', 'right', 'left'];
export default function Selfie() {
  const [images, setImages] = useState<Record<string, string>>({});
  const [cameraField, setCameraField] = useState<string | null>(null);
  const router = useRouter();
  const { busy, run } = useAction();
  const takePhoto = (field: string) => {
    if (Platform.OS === 'web') {
      setCameraField(field);
      return;
    }
    run(async () => {
      const uri = await pickImage('camera', true);
      if (uri) setImages((old) => ({ ...old, [field]: uri }));
    });
  };
  const fallbackFile = (field: string) => {
    setCameraField(null);
    run(async () => {
      const uri = await pickImage('gallery', true);
      if (uri) setImages((old) => ({ ...old, [field]: uri }));
    });
  };
  const verify = () =>
    run(async () => {
      const form = new FormData();
      for (const field of angles) await attach(form, field, images[field]);
      const result = await api<{ user: User; isMatch: boolean; message: string }>(
        '/ai/verify-mechanic-biometric',
        'POST',
        form,
      );
      applyUser(result.user);
      if (result.isMatch) router.replace('/mechanic/review');
      else
        showAlert(
          'Submitted for admin review',
          `${result.message || 'Auto face check did not match.'} An admin can still review and approve your application.`,
          [
            { text: 'Retake', style: 'cancel' },
            { text: 'View status', onPress: () => router.replace('/mechanic/review') },
          ],
        );
    });
  return (
    <RegistrationScreen
      step={4}
      stepName="Face verification"
      footer={
        <>
          <Button
            title="Verify"
            loading={busy}
            disabled={Object.keys(images).length !== 3}
            onPress={verify}
          />
          <Button
            title="Application status"
            variant="text"
            onPress={() => router.replace('/mechanic/review')}
          />
        </>
      }
    >
      <AppText variant="title">Take three selfies</AppText>
      <List>
        {angles.map((field) => (
          <Card key={field} onPress={() => takePhoto(field)}>
            <AppText variant="heading">Face {field}</AppText>
            {images[field] && (
              <Image source={{ uri: images[field] }} style={{ height: 105 }} resizeMode="contain" />
            )}
            <AppText variant="link">{images[field] ? 'Retake' : 'Take photo'}</AppText>
          </Card>
        ))}
      </List>
      <WebCameraModal
        visible={cameraField !== null}
        label={cameraField ? `Face ${cameraField}` : 'Camera'}
        onCapture={(uri) => {
          if (cameraField) setImages((old) => ({ ...old, [cameraField]: uri }));
          setCameraField(null);
        }}
        onFallbackFile={() => {
          if (cameraField) fallbackFile(cameraField);
        }}
        onClose={() => setCameraField(null)}
      />
    </RegistrationScreen>
  );
}
