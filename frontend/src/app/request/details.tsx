import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { showAlert } from '@/utils/alert';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { RequestScreen } from '@/components/RequestScreen';
import { RecordingPresets, useAudioRecorder, useAudioRecorderState, setAudioModeAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { useAction } from '@/hooks/useResource';
import { useRequestStore } from '@/store/requestStore';
import { fonts, radius, spacing, useColors, useStyles, type Palette } from '@/theme';
import { clock } from '@/utils/format';
import { useT } from '@/i18n';

const MAX_PHOTOS = 3;

/** Screen 12 - Request step 2: voice note, notes and photos (all optional). */
export default function DetailsScreen() {
  const t = useT();
  const colors = useColors();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const { notes, photos, voiceSeconds, patch } = useRequestStore();

  const next = () => router.push('/request/location');

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const { isRecording:recording, durationMillis } = useAudioRecorderState(recorder);
  const seconds = Math.ceil(durationMillis / 1000);
  const {busy,run} = useAction();
  const toggleRecording = () => run(async()=>{
    if (recording) {
      try {
        await recorder.stop();
        if (recorder.uri) patch({voiceUri:recorder.uri,voiceSeconds:Math.max(1,seconds)});
      } finally { await setAudioModeAsync({allowsRecording:false}); }
    } else {
      if (!(await requestRecordingPermissionsAsync()).granted) throw new Error('Microphone permission is required.');
      await setAudioModeAsync({allowsRecording:true});
      await recorder.prepareToRecordAsync();
      recorder.record();
    }
  });

  // --- Photos ---
  const addPhoto = () => {
    showAlert('Add photo', undefined, [
      { text: 'Take photo', onPress: () => pick('camera') },
      { text: 'Choose from gallery', onPress: () => pick('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const pick = async (source: 'camera' | 'library') => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return showAlert('Camera permission needed', 'Allow camera access in Settings to take a photo.');
    }
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled) patch({ photos: [...photos, result.assets[0].uri].slice(0, MAX_PHOTOS) });
  };

  const removePhoto = (uri: string) => patch({ photos: photos.filter((p) => p !== uri) });

  return (
    <RequestScreen
      step={2}
      stepName="Details"
      footer={
        <>
          <Button title="Continue" disabled={busy || recording} onPress={next} />
          <Button title="Skip" variant="text" disabled={busy || recording} onPress={next} />
        </>
      }>
      <AppText variant="title" style={styles.title}>
        Tell the mechanic more
      </AppText>
      <AppText variant="subtitle">Optional, but it helps them bring the right parts.</AppText>

      {/* voice */}
      <Pressable onPress={toggleRecording} disabled={busy} style={[styles.voice, recording && styles.voiceActive]}>
        <View style={styles.mic}>
          <Ionicons name="mic-outline" size={24} color={colors.text} />
        </View>
        <View style={styles.flex}>
          {recording ? (
            <>
              <AppText variant="heading">Listening… {clock(seconds)}</AppText>
              <AppText variant="caption">Tap to stop</AppText>
            </>
          ) : voiceSeconds > 0 ? (
            <>
              <AppText variant="heading">Voice note added · {clock(voiceSeconds)}</AppText>
              <AppText variant="caption">Tap to record again</AppText>
            </>
          ) : (
            <>
              <AppText variant="heading">Tap to describe by voice</AppText>
              <AppText variant="caption">Attach a voice note for your mechanic</AppText>
            </>
          )}
        </View>
      </Pressable>

      {voiceSeconds > 0 && !recording && <Button variant="text" title="Remove voice note"
        onPress={()=>patch({voiceSeconds:0,voiceUri:undefined})} />}
      {/* notes */}
      <AppText variant="label" style={styles.label}>
        Notes
      </AppText>
      <TextInput
        maxLength={950}
        multiline
        value={notes}
        onChangeText={(t) => patch({ notes: t })}
        placeholder={t("e.g. Car makes a clicking sound and won’t start.")}
        placeholderTextColor={colors.textPlaceholder}
        textAlignVertical="top"
        style={styles.notes}
      />

      {/* photos */}
      <AppText variant="label" style={styles.label}>
        Photos (optional)
      </AppText>
      <View style={styles.photos}>
        {Array.from({ length: MAX_PHOTOS }).map((_, i) => {
          const uri = photos[i];
          if (uri) {
            return (
              <View key={uri} style={styles.slot}>
                <Image source={{ uri }} style={styles.image} />
                <Pressable accessibilityLabel="Remove photo" onPress={() => removePhoto(uri)} style={styles.remove}>
                  <Ionicons name="close" size={14} color="#FFFFFF" />
                </Pressable>
              </View>
            );
          }
          if (i === photos.length) {
            return (
              <Pressable key={i} accessibilityLabel="Add photo" onPress={addPhoto} style={[styles.slot, styles.add]}>
                <Ionicons name="add" size={26} color={colors.textMuted} />
              </Pressable>
            );
          }
          return (
            <View key={i} style={[styles.slot, styles.empty]}>
              <Ionicons name="image-outline" size={22} color={colors.textPlaceholder} />
            </View>
          );
        })}
      </View>

      <Button title="Diagnose a photo or engine sound" variant="text" icon="camera-outline"
        disabled={recording} onPress={()=>router.push('/ai/diagnose')} />
    </RequestScreen>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  title: { marginBottom: 6 },
  voice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryTint,
  },
  voiceActive: { backgroundColor: colors.tabActive },
  mic: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { marginTop: spacing.xl, marginBottom: spacing.sm },
  notes: {
    minHeight: 76,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  photos: { flexDirection: 'row', gap: spacing.md },
  slot: { width: 80, height: 80, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  empty: { backgroundColor: colors.segmentTrack },
  add: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.textPlaceholder },
  image: { width: '100%', height: '100%' },
  remove: {
    position: 'absolute',
    top: 4,
    end: 4,
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ai: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryTint,
  },
  aiText: { color: colors.textMuted, marginTop: 2 },
});
