import { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { radius, spacing, useStyles, type Palette } from '@/theme';

type Props = {
  visible: boolean;
  label: string;
  onCapture: (dataUri: string) => void;
  onFallbackFile: () => void;
  onClose: () => void;
};

export function WebCameraModal({ visible, label, onCapture, onFallbackFile, onClose }: Props) {
  const styles = useStyles(createStyles);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setReady(false);
    setError('');

    async function start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (active) setError('Camera is not supported in this browser. Choose a photo file instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setReady(true);
      } catch {
        if (active) setError('Camera access denied or no webcam found. Allow camera access or choose a file.');
      }
    }

    void start();
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [visible]);

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.85));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <AppText variant="heading">{label}</AppText>
          <AppText variant="caption">Position your face clearly in good light, then tap Capture.</AppText>

          <View style={styles.preview}>
            {error ? (
              <AppText variant="caption" style={styles.error}>
                {error}
              </AppText>
            ) : (
              <video
                ref={videoRef}
                playsInline
                muted
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: 'scaleX(-1)',
                }}
              />
            )}
          </View>

          <View style={styles.actions}>
            {!error && <Button title="Capture photo" disabled={!ready} onPress={capture} />}
            <Button title="Choose file instead" variant="text" onPress={onFallbackFile} />
            <Button title="Cancel" variant="text" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.75)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    sheet: {
      width: '100%',
      maxWidth: 440,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.md,
    },
    preview: {
      width: '100%',
      height: 280,
      borderRadius: radius.md,
      overflow: 'hidden',
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    error: {
      textAlign: 'center',
      paddingHorizontal: spacing.lg,
    },
    actions: {
      gap: spacing.sm,
    },
  });
