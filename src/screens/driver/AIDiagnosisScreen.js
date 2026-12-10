import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { Header } from '../../components/Header';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { colors, spacing, borderRadius } from '../../theme/theme';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

const LANGUAGES = [
  { code: 'en', label: 'English', locale: 'en-US' },
  { code: 'ur', label: 'اردو', locale: 'ur-PK' },
];

function SectionTitle({ icon, title, color = colors.primary }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Ionicons name={icon} size={19} color={color} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function LanguageSelector({ value, onChange }) {
  return (
    <View style={styles.languageRow}>
      {LANGUAGES.map((language) => {
        const selected = language.code === value;
        return (
          <TouchableOpacity
            key={language.code}
            style={[styles.languageChip, selected && styles.languageChipSelected]}
            onPress={() => onChange(language.code)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.languageText, selected && styles.languageTextSelected]}>
              {language.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function DiagnosisResultCard({ result, onRequestMechanic, onListen }) {
  const severityColor = {
    Low: colors.success,
    Medium: colors.warning,
    High: colors.error,
  }[result.severity] || colors.warning;

  return (
    <Card style={styles.resultCard}>
      <View style={styles.aiBadge}>
        <Ionicons name="sparkles" size={15} color={colors.success} />
        <Text style={styles.aiBadgeText}>
          AI DIAGNOSIS • {result.confidence ? `${result.confidence}% CONFIDENCE` : 'VERIFIED'}
        </Text>
      </View>

      <View style={styles.resultBlock}>
        <Text style={styles.resultLabel}>Detected Vehicle Problem</Text>
        <Text style={styles.resultValue}>{result.issue}</Text>
      </View>

      <View style={styles.resultBlock}>
        <Text style={styles.resultLabel}>Symptoms & Indicators</Text>
        <Text style={styles.resultValue}>{result.symptoms}</Text>
      </View>

      <View style={styles.severityRow}>
        <Text style={styles.resultLabel}>Severity Level</Text>
        <View style={[styles.severityBadge, { backgroundColor: `${severityColor}20` }]}>
          <Text style={[styles.severityText, { color: severityColor }]}>{result.severity}</Text>
        </View>
      </View>

      {result.estimatedCost ? (
        <View style={styles.severityRow}>
          <Text style={styles.resultLabel}>Estimated Repair Cost</Text>
          <Text style={styles.costText}>{result.estimatedCost}</Text>
        </View>
      ) : null}

      <View style={styles.resultBlock}>
        <Text style={styles.resultLabel}>Immediate Safety Action</Text>
        <Text style={styles.resultValue}>{result.action}</Text>
      </View>

      <View style={styles.resultBlock}>
        <Text style={styles.resultLabel}>Recommended Service</Text>
        <Text style={styles.resultValue}>
          {result.recommendedService ? `${result.recommendedService} — ` : ''}
          {result.mechanic}
        </Text>
      </View>

      <View style={styles.summaryBox}>
        <Text style={styles.resultLabel}>AI Summary</Text>
        <Text style={styles.resultValue}>{result.summary}</Text>
      </View>

      <Button
        title="Listen to Diagnosis"
        onPress={onListen}
        variant="outline"
        style={styles.fullButton}
        icon={<Ionicons name="volume-high-outline" size={18} color={colors.primary} />}
      />
      <Button
        title={`Request ${result.recommendedService || 'Mechanic'} Now`}
        onPress={onRequestMechanic}
        style={[styles.fullButton, styles.requestButton]}
        icon={<Ionicons name="construct-outline" size={18} color="#FFFFFF" />}
      />
    </Card>
  );
}

export default function AIDiagnosisScreen({ navigation }) {
  const { token } = useAuth();
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState('image');
  const [imageUri, setImageUri] = useState(null);
  const [audioUri, setAudioUri] = useState(null);
  const [recordingDurationSeconds, setRecordingDurationSeconds] = useState(0);
  const [result, setResult] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [recordingNotice, setRecordingNotice] = useState('');
  const [problemText, setProblemText] = useState('');
  const [inputLanguage, setInputLanguage] = useState('en');
  const [outputLanguage, setOutputLanguage] = useState('en');
  const [recognizing, setRecognizing] = useState(false);
  const [recognitionAvailable, setRecognitionAvailable] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechPaused, setSpeechPaused] = useState(false);
  const [ttsMessage, setTtsMessage] = useState('');

  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const recordingStartedAt = useRef(null);
  const recordingTimer = useRef(null);
  const recordingSecondsRef = useRef(0);
  const completedDurationLabel = useRef('0:00');
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  recorderRef.current = recorder;
  const recorderState = useAudioRecorderState(recorder);
  const player = useAudioPlayer(audioUri);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => {
    if (Platform.OS === 'web') {
      setRecognitionAvailable(Boolean(
        globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition
      ));
    }

    return () => {
      if (recordingTimer.current) clearInterval(recordingTimer.current);
      if (recognitionRef.current) recognitionRef.current.stop();
      Speech.stop();
      if (recorderRef.current?.isRecording) recorderRef.current.stop().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (playerStatus.error) setRecordingNotice(playerStatus.error);
  }, [playerStatus.error]);

  const clearResult = () => {
    setResult(null);
    setErrorMessage('');
  };

  const acceptImage = (asset) => {
    if (!asset?.uri) {
      setErrorMessage('The selected image could not be opened. Please choose another image.');
      return;
    }
    setImageUri(asset.uri);
    clearResult();
  };

  const chooseImage = async (source) => {
    setErrorMessage('');
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        setErrorMessage(
          source === 'camera'
            ? 'Camera permission is needed to capture an image.'
            : 'Gallery permission is needed to select an image.'
        );
        return;
      }

      const picker = source === 'camera'
        ? ImagePicker.launchCameraAsync
        : ImagePicker.launchImageLibraryAsync;
      const selection = await picker({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (!selection.canceled) acceptImage(selection.assets?.[0]);
    } catch (error) {
      setErrorMessage(error.message || 'Image selection is not available on this device.');
    }
  };

  const analyze = async (source) => {
    if (source === 'image' && !imageUri && !problemText.trim()) {
      setErrorMessage('Capture/select an image or describe symptoms before running AI analysis.');
      return;
    }
    if (source === 'sound' && !audioUri && !problemText.trim()) {
      setErrorMessage('Record an engine sound or describe symptoms before running AI analysis.');
      return;
    }

    setErrorMessage('');
    setResult(null);
    setAnalyzing(true);

    try {
      const formData = new FormData();
      formData.append('mode', source);
      formData.append('symptoms', problemText.trim());

      if (source === 'image' && imageUri) {
        if (Platform.OS === 'web') {
          const blobRes = await fetch(imageUri);
          const blob = await blobRes.blob();
          formData.append('image', blob, 'vehicle_fault.jpg');
        } else {
          formData.append('image', {
            uri: imageUri,
            name: 'vehicle_fault.jpg',
            type: 'image/jpeg',
          });
        }
      }

      if (source === 'sound' && audioUri) {
        if (Platform.OS === 'web') {
          const blobRes = await fetch(audioUri);
          const blob = await blobRes.blob();
          formData.append('audio', blob, 'engine_sound.m4a');
        } else {
          formData.append('audio', {
            uri: audioUri,
            name: 'engine_sound.m4a',
            type: 'audio/m4a',
          });
        }
      }

      const response = await fetch(`${API_URL}/ai/diagnose`, {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok || !data.diagnosis) {
        throw new Error(data.message || 'AI diagnosis service could not process the request.');
      }

      setResult(data.diagnosis);
    } catch (error) {
      console.error('AI Diagnosis error:', error);
      setErrorMessage(error.message || 'Network error while contacting AI Diagnosis service.');
    } finally {
      setAnalyzing(false);
    }
  };

  const startRecording = async () => {
    setErrorMessage('');
    setRecordingNotice('');
    setAudioUri(null);
    setRecordingDurationSeconds(0);
    recordingSecondsRef.current = 0;
    completedDurationLabel.current = '0:00';
    clearResult();
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setRecordingNotice('Microphone permission denied. Allow microphone access in settings.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      recordingStartedAt.current = Date.now();
      recordingTimer.current = setInterval(() => {
        if (recordingStartedAt.current) {
          const seconds = Math.floor((Date.now() - recordingStartedAt.current) / 1000);
          recordingSecondsRef.current = seconds;
          setRecordingDurationSeconds(seconds);
        }
      }, 250);
      setRecordingNotice('Recording engine sound…');
    } catch (error) {
      setRecordingNotice(error.message || 'Audio recording is unavailable.');
    }
  };

  const stopRecording = async () => {
    try {
      const elapsedSeconds = recordingStartedAt.current
        ? Math.floor((Date.now() - recordingStartedAt.current) / 1000)
        : 0;
      const completedDuration = Math.max(
        recordingSecondsRef.current,
        Math.floor((recorderState.durationMillis || 0) / 1000),
        elapsedSeconds
      );
      recordingSecondsRef.current = completedDuration;
      setRecordingDurationSeconds(completedDuration);
      completedDurationLabel.current = formatDuration(completedDuration);
      if (recordingTimer.current) clearInterval(recordingTimer.current);
      recordingTimer.current = null;
      recordingStartedAt.current = null;
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) {
        setRecordingNotice('No audio recording was created. Please try again.');
        return;
      }
      setAudioUri(uri);
      setRecordingNotice('Recording ready for AI analysis.');
    } catch (error) {
      setRecordingNotice(error.message || 'Could not stop the recording.');
    }
  };

  const discardRecording = async () => {
    try {
      if (recorderState.isRecording) await recorder.stop();
      if (recordingTimer.current) clearInterval(recordingTimer.current);
      recordingTimer.current = null;
      recordingStartedAt.current = null;
      player.pause();
      setAudioUri(null);
      setRecordingDurationSeconds(0);
      recordingSecondsRef.current = 0;
      completedDurationLabel.current = '0:00';
      setRecordingNotice('');
      clearResult();
    } catch (error) {
      setRecordingNotice(error.message || 'Could not remove the recording.');
    }
  };

  const toggleAudioPlayback = async () => {
    if (!audioUri) return;
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (playerStatus.playing) {
        player.pause();
      } else {
        if (playerStatus.didJustFinish) await player.seekTo(0);
        player.play();
      }
    } catch (error) {
      setRecordingNotice(error.message || 'Audio playback is unavailable.');
    }
  };

  const startSpeechRecognition = () => {
    setErrorMessage('');
    if (Platform.OS !== 'web') {
      setErrorMessage('Speech-to-text is web-only; type your vehicle symptoms below.');
      return;
    }
    const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    if (!Recognition) {
      setErrorMessage('Speech recognition is not supported in this browser.');
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.lang = LANGUAGES.find((item) => item.code === inputLanguage)?.locale || 'en-US';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((item) => item[0]?.transcript || '')
          .join(' ')
          .trim();
        if (transcript) {
          setProblemText((current) => [current.trim(), transcript].filter(Boolean).join(' '));
        }
      };
      recognition.onerror = (event) => {
        setErrorMessage(`Speech recognition failed (${event.error || 'unknown'}).`);
        setRecognizing(false);
      };
      recognition.onend = () => {
        setRecognizing(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      recognition.start();
      setRecognizing(true);
    } catch (error) {
      setRecognizing(false);
      setErrorMessage(error.message || 'Could not start speech recognition.');
    }
  };

  const stopSpeechRecognition = () => {
    recognitionRef.current?.stop();
    setRecognizing(false);
  };

  const listenToDiagnosis = async () => {
    if (!result) return;
    setTtsMessage('');
    const selectedLanguage = LANGUAGES.find((item) => item.code === outputLanguage);
    const speechText = result.speech?.[outputLanguage] || result.summary;
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const voice = voices.find((item) =>
        item.language?.toLowerCase().startsWith(outputLanguage)
      );
      Speech.speak(speechText, {
        language: selectedLanguage?.locale || 'en-US',
        ...(voice ? { voice: voice.identifier } : {}),
        onStart: () => { setIsSpeaking(true); setSpeechPaused(false); },
        onPause: () => setSpeechPaused(true),
        onResume: () => setSpeechPaused(false),
        onDone: () => { setIsSpeaking(false); setSpeechPaused(false); },
        onStopped: () => { setIsSpeaking(false); setSpeechPaused(false); },
        onError: (error) => {
          setIsSpeaking(false);
          setSpeechPaused(false);
          setTtsMessage(error.message || 'Text-to-speech failed.');
        },
      });
    } catch (error) {
      setTtsMessage(error.message || 'Text-to-speech is not available.');
    }
  };

  const toggleSpeechPause = async () => {
    try {
      if (speechPaused) {
        await Speech.resume();
        setSpeechPaused(false);
      } else {
        await Speech.pause();
        setSpeechPaused(true);
      }
    } catch (error) {
      setTtsMessage(error.message || 'Speech pause controls are unavailable.');
    }
  };

  const stopSpeech = async () => {
    await Speech.stop();
    setIsSpeaking(false);
    setSpeechPaused(false);
  };

  const requestMechanic = () => {
    if (result) {
      navigation.navigate('CreateRequest', {
        serviceType: result.recommendedService || 'Flat Tire',
        diagnosisSummary: `${result.issue}: ${result.summary}`,
      });
    }
  };

  const formatDuration = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const recordingDurationLabel = recorderState.isRecording
    ? formatDuration(recordingDurationSeconds)
    : audioUri && playerStatus.duration > 0
      ? formatDuration(Math.floor(playerStatus.duration))
      : audioUri && completedDurationLabel.current !== '0:00'
        ? completedDurationLabel.current
        : '0:00';

  return (
    <ScreenWrapper useSafeArea>
      <Header title="AI Vehicle Diagnosis" showBack />
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          Upload a photo of a dashboard warning or damaged part, or record engine audio for multimodal AI fault diagnosis.
        </Text>

        <View style={[styles.modeGrid, width > 620 && styles.modeGridWide]}>
          <TouchableOpacity
            style={[styles.modeCard, mode === 'image' && styles.modeCardActive]}
            onPress={() => { setMode('image'); setErrorMessage(''); }}
            activeOpacity={0.8}
          >
            <View style={[styles.modeIcon, mode === 'image' && styles.modeIconActive]}>
              <Ionicons name="images-outline" size={22} color={mode === 'image' ? '#FFFFFF' : colors.primary} />
            </View>
            <Text style={styles.modeTitle}>Image-Based Diagnosis</Text>
            <Text style={styles.modeDescription}>Analyze warning lights, tires, battery, or engine leaks</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeCard, mode === 'sound' && styles.modeCardActive]}
            onPress={() => { setMode('sound'); setErrorMessage(''); }}
            activeOpacity={0.8}
          >
            <View style={[styles.modeIcon, mode === 'sound' && styles.modeIconActive]}>
              <Ionicons name="musical-notes-outline" size={22} color={mode === 'sound' ? '#FFFFFF' : colors.primary} />
            </View>
            <Text style={styles.modeTitle}>Engine Sound Diagnosis</Text>
            <Text style={styles.modeDescription}>Analyze engine knocking, belt squeal, or starter clicks</Text>
          </TouchableOpacity>
        </View>

        <Card style={styles.inputCard}>
          <SectionTitle
            icon={mode === 'image' ? 'camera-outline' : 'mic-outline'}
            title={mode === 'image' ? 'Image-Based Diagnosis' : 'Engine Sound Diagnosis'}
          />

          {mode === 'image' ? (
            <>
              {imageUri ? (
                <View style={styles.imagePreviewWrap}>
                  <Image source={{ uri: imageUri }} style={styles.imagePreview} resizeMode="cover" />
                  <TouchableOpacity
                    style={styles.removeImageButton}
                    onPress={() => { setImageUri(null); clearResult(); }}
                  >
                    <Ionicons name="close" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                  <Text style={styles.previewLabel}>Image ready for AI analysis</Text>
                </View>
              ) : (
                <View style={styles.emptyMedia}>
                  <Ionicons name="image-outline" size={34} color="#64748B" />
                  <Text style={styles.emptyMediaTitle}>No image selected</Text>
                  <Text style={styles.emptyMediaText}>Capture a photo or choose one from your gallery.</Text>
                </View>
              )}
              <View style={styles.actionRow}>
                <Button
                  title="Take Photo"
                  onPress={() => chooseImage('camera')}
                  variant="outline"
                  style={styles.flexButton}
                  icon={<Ionicons name="camera-outline" size={18} color={colors.primary} />}
                />
                <Button
                  title="Choose Image"
                  onPress={() => chooseImage('gallery')}
                  variant="secondary"
                  style={styles.flexButton}
                  icon={<Ionicons name="images-outline" size={18} color={colors.text} />}
                />
              </View>
              <Button
                title="Run AI Image Diagnosis"
                onPress={() => analyze('image')}
                isLoading={analyzing && mode === 'image'}
                disabled={(!imageUri && !problemText.trim()) || analyzing}
                style={styles.fullButton}
              />
            </>
          ) : (
            <>
              <View style={[styles.emptyMedia, recorderState.isRecording && styles.recordingPanel]}>
                <View style={[styles.recordingIcon, recorderState.isRecording && styles.recordingIconActive]}>
                  <Ionicons
                    name={recorderState.isRecording ? 'radio' : 'mic-outline'}
                    size={28}
                    color={recorderState.isRecording ? '#FFFFFF' : colors.primary}
                  />
                </View>
                <Text style={styles.emptyMediaTitle}>
                  {recorderState.isRecording ? 'Recording engine sound' : audioUri ? 'Recording ready' : 'No recording yet'}
                </Text>
                <Text style={styles.durationText}>{recordingDurationLabel}</Text>
              </View>
              {recordingNotice ? <Text style={styles.noticeText}>{recordingNotice}</Text> : null}
              <View style={styles.actionRow}>
                {recorderState.isRecording ? (
                  <Button
                    title="Stop Recording"
                    onPress={stopRecording}
                    variant="danger"
                    style={styles.flexButton}
                    icon={<Ionicons name="stop-circle-outline" size={18} color="#FFFFFF" />}
                  />
                ) : (
                  <Button
                    title={audioUri ? 'Record Again' : 'Start Recording'}
                    onPress={startRecording}
                    variant="primary"
                    style={styles.flexButton}
                    icon={<Ionicons name="mic-outline" size={18} color="#FFFFFF" />}
                  />
                )}
                {audioUri && !recorderState.isRecording ? (
                  <Button
                    title={playerStatus.playing ? 'Pause' : 'Play'}
                    onPress={toggleAudioPlayback}
                    variant="outline"
                    style={styles.flexButton}
                    icon={<Ionicons name={playerStatus.playing ? 'pause' : 'play'} size={18} color={colors.primary} />}
                  />
                ) : null}
                {audioUri && !recorderState.isRecording ? (
                  <TouchableOpacity style={styles.deleteAudioButton} onPress={discardRecording}>
                    <Ionicons name="trash-outline" size={19} color={colors.error} />
                  </TouchableOpacity>
                ) : null}
              </View>
              <Button
                title="Run AI Audio Diagnosis"
                onPress={() => analyze('sound')}
                isLoading={analyzing && mode === 'sound'}
                disabled={(!audioUri && !problemText.trim()) || analyzing || recorderState.isRecording}
                style={styles.fullButton}
              />
            </>
          )}
        </Card>

        <Card style={styles.symptomsCard}>
          <SectionTitle icon="chatbox-ellipses-outline" title="Additional Symptoms (Optional)" color={colors.secondary} />
          
          <TextInput
            style={styles.symptomInput}
            placeholder="Describe warning lights, smoke, tire issue, or starting trouble..."
            placeholderTextColor="#64748B"
            value={problemText}
            onChangeText={setProblemText}
            multiline
            textAlignVertical="top"
          />
          {Platform.OS === 'web' && recognitionAvailable ? (
            <View style={styles.actionRow}>
              <Button
                title={recognizing ? 'Stop Listening' : 'Speak Symptoms'}
                onPress={recognizing ? stopSpeechRecognition : startSpeechRecognition}
                variant="outline"
                style={styles.flexButton}
                icon={<Ionicons name={recognizing ? 'stop' : 'mic-outline'} size={17} color={colors.primary} />}
              />
            </View>
          ) : null}
        </Card>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Ionicons name="warning-outline" size={19} color={colors.error} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {analyzing ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingTitle}>Analyzing vehicle diagnostics with AI…</Text>
            <Text style={styles.helperText}>Running multimodal fault classification and severity scoring.</Text>
          </Card>
        ) : null}

        {result && !analyzing ? (
          <View style={styles.resultSection}>
            <SectionTitle icon="document-text-outline" title="AI Diagnosis Report" />
            <DiagnosisResultCard
              result={result}
              onListen={listenToDiagnosis}
              onRequestMechanic={requestMechanic}
            />
            <Card style={styles.ttsCard}>
              <View style={styles.ttsHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ttsTitle}>Bilingual Voice Readout (EN / اردو)</Text>
                  <Text style={styles.helperText}>Listen to safety instructions in English or Urdu.</Text>
                </View>
                {isSpeaking ? (
                  <View style={styles.speakingBadge}>
                    <View style={styles.speakingDot} />
                    <Text style={styles.speakingText}>Speaking</Text>
                  </View>
                ) : null}
              </View>
              <LanguageSelector value={outputLanguage} onChange={setOutputLanguage} />
              <View style={styles.ttsControls}>
                <TouchableOpacity style={styles.ttsControl} onPress={listenToDiagnosis}>
                  <Ionicons name="play" size={20} color={colors.primary} />
                  <Text style={styles.ttsControlText}>Play</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.ttsControl, Platform.OS === 'android' && styles.disabledControl]}
                  onPress={toggleSpeechPause}
                  disabled={!isSpeaking || Platform.OS === 'android'}
                >
                  <Ionicons name={speechPaused ? 'play' : 'pause'} size={20} color={colors.secondary} />
                  <Text style={styles.ttsControlText}>{speechPaused ? 'Resume' : 'Pause'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.ttsControl, !isSpeaking && styles.disabledControl]}
                  onPress={stopSpeech}
                  disabled={!isSpeaking}
                >
                  <Ionicons name="stop" size={20} color={isSpeaking ? colors.error : '#475569'} />
                  <Text style={styles.ttsControlText}>Stop</Text>
                </TouchableOpacity>
              </View>
              {ttsMessage ? <Text style={styles.noticeText}>{ttsMessage}</Text> : null}
            </Card>
          </View>
        ) : null}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 820, alignSelf: 'center', padding: spacing.md, paddingBottom: spacing.xl },
  intro: { color: colors.textMuted, fontSize: 15, lineHeight: 22, marginBottom: spacing.md },
  modeGrid: { gap: spacing.sm, marginBottom: spacing.md },
  modeGridWide: { flexDirection: 'row' },
  modeCard: { flex: 1, backgroundColor: colors.card, borderRadius: borderRadius.lg, borderWidth: 1, borderColor: colors.cardBorder, padding: spacing.md },
  modeCardActive: { borderColor: colors.primary, backgroundColor: 'rgba(249,115,22,0.08)' },
  modeIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: 'rgba(249,115,22,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  modeIconActive: { backgroundColor: colors.primary },
  modeTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  modeDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 5 },
  inputCard: { padding: spacing.md, marginBottom: spacing.md },
  symptomsCard: { padding: spacing.md, marginBottom: spacing.md },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.md },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 },
  emptyMedia: { minHeight: 150, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: borderRadius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', padding: spacing.md, marginBottom: spacing.md },
  emptyMediaTitle: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: spacing.sm, textAlign: 'center' },
  emptyMediaText: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: spacing.xs },
  imagePreviewWrap: { position: 'relative', marginBottom: spacing.md },
  imagePreview: { width: '100%', height: 230, borderRadius: borderRadius.md, backgroundColor: colors.background },
  removeImageButton: { position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,23,42,0.82)' },
  previewLabel: { color: colors.success, fontSize: 12, fontWeight: '600', marginTop: spacing.xs },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  flexButton: { flex: 1, minWidth: 0 },
  fullButton: { width: '100%', marginTop: spacing.sm },
  requestButton: { marginTop: spacing.sm },
  recordingPanel: { borderColor: 'rgba(239,68,68,0.45)', backgroundColor: 'rgba(239,68,68,0.06)' },
  recordingIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(249,115,22,0.13)', alignItems: 'center', justifyContent: 'center' },
  recordingIconActive: { backgroundColor: colors.error },
  durationText: { color: colors.textMuted, fontSize: 13, fontVariant: ['tabular-nums'], marginTop: 7 },
  noticeText: { color: '#FBBF24', fontSize: 12, lineHeight: 18, marginBottom: spacing.sm },
  deleteAudioButton: { width: 46, height: 46, borderRadius: borderRadius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(239,68,68,0.1)' },
  helperText: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginBottom: spacing.sm },
  languageRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  languageChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: borderRadius.round, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(255,255,255,0.03)' },
  languageChipSelected: { borderColor: colors.secondary, backgroundColor: 'rgba(59,130,246,0.18)' },
  languageText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  languageTextSelected: { color: '#BFDBFE' },
  symptomInput: { minHeight: 90, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: borderRadius.md, borderWidth: 1, borderColor: colors.border, color: colors.text, padding: spacing.md, fontSize: 14, lineHeight: 20, marginBottom: spacing.sm },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.3)', borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md, marginBottom: spacing.md },
  errorText: { color: '#FCA5A5', fontSize: 13, lineHeight: 19, flex: 1 },
  loadingCard: { alignItems: 'center', padding: spacing.lg, marginBottom: spacing.md },
  loadingTitle: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.xs },
  resultSection: { marginTop: spacing.sm, marginBottom: spacing.md },
  resultCard: { padding: spacing.md, borderColor: 'rgba(16,185,129,0.4)', marginBottom: spacing.md },
  aiBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', backgroundColor: 'rgba(16,185,129,0.14)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: borderRadius.round, marginBottom: spacing.md },
  aiBadgeText: { color: colors.success, fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  resultBlock: { marginBottom: spacing.md },
  resultLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  resultValue: { color: colors.text, fontSize: 14, lineHeight: 20 },
  severityRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  severityBadge: { borderRadius: borderRadius.round, paddingHorizontal: 11, paddingVertical: 5 },
  severityText: { fontSize: 12, fontWeight: '800' },
  costText: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  summaryBox: { backgroundColor: 'rgba(59,130,246,0.08)', borderRadius: borderRadius.md, padding: spacing.md, marginBottom: spacing.sm },
  ttsCard: { padding: spacing.md },
  ttsHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  ttsTitle: { color: colors.text, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  speakingBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(16,185,129,0.12)', borderRadius: borderRadius.round, paddingHorizontal: 9, paddingVertical: 6 },
  speakingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  speakingText: { color: colors.success, fontSize: 11, fontWeight: '700' },
  ttsControls: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  ttsControl: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: colors.border, borderRadius: borderRadius.md },
  disabledControl: { opacity: 0.5 },
  ttsControlText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
});