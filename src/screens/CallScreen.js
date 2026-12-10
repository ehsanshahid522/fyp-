import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AudioModule,
  RecordingPresets,
  createAudioPlayer,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import { ScreenWrapper } from '../components/ScreenWrapper';
import { Header } from '../components/Header';
import { useSocket } from '../context/SocketContext';

const CHUNK_INTERVAL_MS = 1400;

function formatDuration(seconds) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export default function CallScreen({ navigation }) {
  const { call, endCall, clearCall, sendAudioChunk, socket } = useSocket();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const callRef = useRef(call);
  const endCallRef = useRef(endCall);
  const chunksRef = useRef([]);
  const playbackActiveRef = useRef(false);
  const recordingRef = useRef(false);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const [duration, setDuration] = useState(0);
  const [audioError, setAudioError] = useState('');

  useEffect(() => {
    callRef.current = call;
    endCallRef.current = endCall;
  }, [call, endCall]);

  useEffect(() => () => {
    const activeCall = callRef.current;
    if (activeCall && !['ended', 'rejected', 'timeout', 'error'].includes(activeCall.status)) {
      endCallRef.current();
    }
  }, []);

  useEffect(() => {
    if (call?.status !== 'connected') return undefined;
    const timer = setInterval(() => {
      setDuration(Math.floor((Date.now() - call.startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [call?.status, call?.startedAt]);

  useEffect(() => {
    if (!call?.requestId || !socket?.connected) return;
    socket.emit('request:join', { requestId: call.requestId });
  }, [call?.requestId, socket]);

  useEffect(() => {
    let active = true;
    const startRecording = async () => {
      if (Platform.OS === 'web' || call?.status !== 'connected' || muted) return;
      try {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) {
          setAudioError('Microphone access is required to send call audio.');
          return;
        }
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          shouldRouteThroughEarpiece: !speaker,
          interruptionMode: 'doNotMix',
        });
        recordingRef.current = true;
        while (active && recordingRef.current && !muted) {
          await recorder.prepareToRecordAsync();
          recorder.record();
          await new Promise((resolve) => setTimeout(resolve, CHUNK_INTERVAL_MS));
          if (!active || !recordingRef.current) break;
          await recorder.stop();
          const uri = recorder.uri;
          if (uri) {
            const base64 = await FileSystem.readAsStringAsync(uri, {
              encoding: FileSystem.EncodingType.Base64,
            });
            sendAudioChunk({ base64, extension: Platform.OS === 'web' ? 'webm' : 'm4a' });
          }
        }
      } catch (error) {
        recordingRef.current = false;
        if (active) setAudioError(error.message || 'Call audio could not be recorded.');
      }
    };

    startRecording();
    return () => {
      active = false;
      recordingRef.current = false;
      if (recorder.isRecording) recorder.stop().catch(() => {});
    };
  }, [call?.status, muted, speaker, recorder, sendAudioChunk]);

  useEffect(() => {
    if (Platform.OS === 'web' || !call?.requestId) return undefined;
    const player = createAudioPlayer(null);
    let active = true;

    const playNext = async () => {
      if (!active || playbackActiveRef.current || chunksRef.current.length === 0) return;
      playbackActiveRef.current = true;
      const { base64, extension } = chunksRef.current.shift();
      try {
        const uri = `${FileSystem.cacheDirectory}call-${Date.now()}.${extension}`;
        await FileSystem.writeAsStringAsync(uri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        player.replace({ uri });
        player.play();
      } catch (error) {
        playbackActiveRef.current = false;
        setAudioError(error.message || 'Received call audio could not be played.');
        playNext();
      }
    };

    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish) {
        playbackActiveRef.current = false;
        playNext();
      }
    });
    const receiveChunk = (chunk) => {
      if (chunk.requestId !== call.requestId) return;
      chunksRef.current.push(chunk);
      playNext();
    };
    socket?.on('call:audio-chunk', receiveChunk);

    return () => {
      active = false;
      socket?.off('call:audio-chunk', receiveChunk);
      subscription.remove();
      player.remove();
      chunksRef.current = [];
    };
  }, [call?.requestId, socket]);

  useEffect(() => () => {
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true })
      .catch((error) => console.warn('Could not restore call audio mode:', error.message));
  }, []);

  const finishCall = () => {
    if (call?.status !== 'ended' && call?.status !== 'rejected') endCall();
    clearCall();
    navigation.goBack();
  };

  if (!call) {
    return (
      <ScreenWrapper>
        <Header title="Voice call" showBack />
        <View style={styles.center}>
          <Text style={styles.subheading}>There is no active call.</Text>
        </View>
      </ScreenWrapper>
    );
  }

  const statusText = call.status === 'ringing'
    ? 'Ringing...'
    : call.status === 'connecting'
      ? 'Connecting...'
      : call.status === 'connected'
        ? formatDuration(duration)
        : call.status === 'rejected'
          ? 'Call declined'
          : call.status === 'timeout'
            ? 'No answer'
            : call.status === 'error'
              ? call.message || 'Call failed'
              : 'Call ended';
  const isConnected = call.status === 'connected';
  const canHangUp = ['ringing', 'connecting', 'connected'].includes(call.status);

  return (
    <ScreenWrapper>
      <Header title="Voice call" />
      <View style={styles.container}>
        <View style={styles.avatar}>
          <Ionicons name="person" size={54} color="#E2E8F0" />
        </View>
        <Text style={styles.name}>{call.peerName || call.callerName || 'Roadside assistance'}</Text>
        <Text style={styles.subheading}>{statusText}</Text>
        {call.status === 'ringing' && <ActivityIndicator color="#34D399" style={styles.spinner} />}
        {!!audioError && <Text style={styles.error}>{audioError}</Text>}
        {Platform.OS === 'web' && (
          <Text style={styles.error}>Microphone audio is available in the Expo Go mobile app.</Text>
        )}
        {isConnected && (
          <View style={styles.controls}>
            <TouchableOpacity
              style={[styles.control, muted && styles.controlActive]}
              onPress={() => setMuted((value) => !value)}
              accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
            >
              <Ionicons name={muted ? 'mic-off' : 'mic'} size={23} color="#FFFFFF" />
              <Text style={styles.controlLabel}>{muted ? 'Unmute' : 'Mute'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.control, speaker && styles.controlActive]}
              onPress={() => setSpeaker((value) => !value)}
              accessibilityLabel={speaker ? 'Use earpiece' : 'Use speaker'}
            >
              <Ionicons name={speaker ? 'volume-high' : 'ear'} size={23} color="#FFFFFF" />
              <Text style={styles.controlLabel}>{speaker ? 'Speaker' : 'Earpiece'}</Text>
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity
          style={[styles.endButton, canHangUp && styles.hangupButton]}
          onPress={finishCall}
          accessibilityRole="button"
          accessibilityLabel={canHangUp ? 'End call' : 'Close call'}
        >
          <Ionicons
            name={canHangUp ? 'call' : 'checkmark'}
            size={24}
            color="#FFFFFF"
          />
          <Text style={styles.endText}>
            {canHangUp ? 'End call' : 'Done'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, backgroundColor: '#0B1220' },
  avatar: { width: 126, height: 126, borderRadius: 63, backgroundColor: '#1E293B', justifyContent: 'center', alignItems: 'center' },
  name: { color: '#F8FAFC', fontSize: 25, fontWeight: '700', marginTop: 24 },
  subheading: { color: '#94A3B8', fontSize: 16, marginTop: 10 },
  spinner: { marginTop: 20 },
  error: { color: '#FCA5A5', textAlign: 'center', marginTop: 16 },
  controls: { flexDirection: 'row', gap: 24, marginTop: 44 },
  control: { width: 82, height: 82, borderRadius: 41, backgroundColor: '#334155', alignItems: 'center', justifyContent: 'center' },
  controlActive: { backgroundColor: '#0F766E' },
  controlLabel: { color: '#FFFFFF', fontSize: 11, marginTop: 5 },
  endButton: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 30, paddingVertical: 15, borderRadius: 30, backgroundColor: '#334155', marginTop: 54 },
  hangupButton: { backgroundColor: '#DC2626' },
  endText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
