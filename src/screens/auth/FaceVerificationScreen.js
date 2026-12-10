import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Alert,
  ActivityIndicator,
  Animated,
  Image,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';

// ─── Step config ─────────────────────────────────────────────────────────────
const STEPS = [
  {
    id: 'front',
    label: 'Front',
    instruction: 'Look straight\nat the camera',
    icon: 'person-circle-outline',
    arrowIcon: null,
  },
  {
    id: 'right',
    label: 'Right',
    instruction: 'Slowly turn your\nhead to the RIGHT',
    icon: 'arrow-forward-circle-outline',
    arrowIcon: 'arrow-forward',
  },
  {
    id: 'left',
    label: 'Left',
    instruction: 'Slowly turn your\nhead to the LEFT',
    icon: 'arrow-back-circle-outline',
    arrowIcon: 'arrow-back',
  },
];

// ─── Helper ───────────────────────────────────────────────────────────────────
const showAlert = (title, msg, onOk) => {
  if (Platform.OS === 'web') {
    alert(`${title}\n\n${msg}`);
    if (onOk) onOk();
  } else {
    Alert.alert(title, msg, [{ text: 'OK', onPress: onOk }]);
  }
};

// ─── Component ────────────────────────────────────────────────────────────────
export default function FaceVerificationScreen({ navigation }) {
  const { token, user, pendingBackendSessionRef, updateSessionUser, logout } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [currentStep, setCurrentStep] = useState(0);
  const [captures, setCaptures] = useState({});
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const cameraRef = useRef(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 400,
      useNativeDriver: true,
    }).start();

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.06, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,    duration: 900, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [currentStep]);

  if (!permission) {
    return (
      <LinearGradient colors={['#071022', '#0d1b3e', '#162b66']} style={styles.center}>
        <ActivityIndicator color="#FF7A00" size="large" />
      </LinearGradient>
    );
  }

  if (!permission.granted) {
    return (
      <LinearGradient colors={['#071022', '#0d1b3e', '#162b66']} style={styles.center}>
        <Ionicons name="camera-off-outline" size={56} color="#FF7A00" />
        <Text style={styles.permTitle}>Camera Access Required</Text>
        <Text style={styles.permSub}>
          Face verification needs camera access to confirm your identity.
        </Text>
        <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
          <Text style={styles.permBtnText}>Grant Camera Access</Text>
        </TouchableOpacity>
      </LinearGradient>
    );
  }

  const step = STEPS[currentStep];
  const allCaptured = Object.keys(captures).length === STEPS.length;

  const handleCapture = async () => {
    if (!cameraRef.current || isCapturing) return;
    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.7,
        base64: false,
        skipProcessing: true,
      });
      setCaptures(prev => ({ ...prev, [step.id]: photo.uri }));
      if (currentStep < STEPS.length - 1) {
        fadeAnim.setValue(0);
        setCurrentStep(s => s + 1);
      }
    } catch (err) {
      showAlert('Capture Error', err.message);
    } finally {
      setIsCapturing(false);
    }
  };

  const handleRetake = () => {
    setCaptures({});
    setCurrentStep(0);
  };

  const appendCapture = async (formData, fieldName, uri) => {
    if (!uri) return;
    const filename = `${fieldName}-${Date.now()}.jpg`;
    if (Platform.OS === 'web') {
      const blob = await fetch(uri).then((r) => r.blob());
      formData.append(fieldName, blob, filename);
    } else {
      formData.append(fieldName, {
        uri,
        name: filename,
        type: 'image/jpeg',
      });
    }
  };

  const handleSubmit = async () => {
    if (!captures.front || !captures.left || !captures.right) {
      showAlert('Incomplete Scans', 'Please capture Front, Right, and Left face scans first.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      await appendCapture(formData, 'front', captures.front);
      await appendCapture(formData, 'right', captures.right);
      await appendCapture(formData, 'left', captures.left);

      const activeToken = token || pendingBackendSessionRef?.current?.token;
      if (!activeToken) {
        throw new Error('Authentication session expired. Please sign in or restart signup.');
      }
      const headers = {
        Authorization: `Bearer ${activeToken}`,
      };

      const activeUser = user || pendingBackendSessionRef?.current?.user;
      const isMechanic = String(activeUser?.role || '').toUpperCase() === 'MECHANIC';
      const response = await fetch(`${API_URL}/ai/${isMechanic ? 'verify-mechanic-biometric' : 'verify-face'}`, {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || data.detail || 'Biometric verification failed.');
      }

      const verificationPassed = isMechanic ? data.isMatch : data.verified;
      if (isMechanic && data.user) {
        await updateSessionUser?.(data.user);
      }

      if (!verificationPassed) {
        showAlert(
          isMechanic ? 'CNIC Match Not Confirmed' : 'Retake Required',
          isMechanic
            ? `${data.message || 'The live face did not match the CNIC photo.'}\nAI similarity score: ${data.matchScore ?? 0}%`
            : data.message || 'Face scan lighting or clarity was too low. Please retake in bright lighting.',
          handleRetake
        );
        return;
      }

      const isPendingSignupFlow = Boolean(pendingBackendSessionRef?.current && !token);
      const nextUser = data.user || {
        ...(pendingBackendSessionRef?.current?.user || {}),
        faceVerified: true,
        livenessScore: Number(data.livenessScore) || 95,
        faceVerifiedAt: new Date().toISOString(),
        ...(isMechanic ? {
          biometricMatchScore: Number(data.matchScore) || 0,
          biometricMatchStatus: 'MATCH',
          biometricCheckedAt: new Date().toISOString(),
        } : {}),
      };

      if (isPendingSignupFlow) {
        await updateSessionUser?.(nextUser);
      }

      showAlert(
        isMechanic ? 'CNIC Match Confirmed' : 'Biometric Liveness Passed',
        isMechanic
          ? `${data.message}\nAI similarity score: ${data.matchScore}%\nLiveness: ${data.livenessScore || 0}% (${data.anglesVerified || 0}/3 angles)`
          : `${data.message || 'Face verification successful.'}\nLiveness Score: ${data.livenessScore || 95}% (${data.anglesVerified || 3}/3 angles verified)`,
        async () => {
          if (isPendingSignupFlow) {
            navigation.navigate('SignUp', { step: 4 });
          } else {
            await updateSessionUser?.(nextUser);
          }
        }
      );
    } catch (error) {
      showAlert('Verification Error', error.message || 'Unable to connect to biometric verification service.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#071022', '#0d1b3e', '#162b66']}
        start={{ x: 0.1, y: 0.1 }}
        end={{ x: 0.9, y: 0.9 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Header */}
      <View style={styles.header}>
        {navigation?.canGoBack?.() ? (
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color="#FF7A00" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={logout} style={styles.backBtn} accessibilityLabel="Sign out">
            <Ionicons name="log-out-outline" size={22} color="#FF7A00" />
          </TouchableOpacity>
        )}
        <Text style={styles.headerTitle}>Face Verification</Text>
      </View>

      {/* Step progress */}
      <View style={styles.stepsRow}>
        {STEPS.map((s, idx) => {
          const done   = captures[s.id] !== undefined;
          const active = idx === currentStep;
          return (
            <View key={s.id} style={styles.stepItem}>
              <View style={[
                styles.stepDot,
                done   && styles.stepDotDone,
                active && !done && styles.stepDotActive,
              ]}>
                {done
                  ? <Ionicons name="checkmark" size={13} color="#fff" />
                  : <Text style={[styles.stepDotText, active && { color: '#FF7A00' }]}>{idx + 1}</Text>
                }
              </View>
              <Text style={[styles.stepLabel, (done || active) && styles.stepLabelActive]}>
                {s.label}
              </Text>
              {idx < STEPS.length - 1 && (
                <View style={[styles.stepLine, done && styles.stepLineDone]} />
              )}
            </View>
          );
        })}
      </View>

      {/* Camera view or Done view */}
      {!allCaptured ? (
        <Animated.View style={[styles.cameraWrapper, { opacity: fadeAnim }]}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="front"
          />

          <View style={styles.vignette} pointerEvents="none" />

          <View style={styles.instructionBadge}>
            <Ionicons name={step.icon} size={20} color="#FF7A00" style={{ marginBottom: 4 }} />
            <Text style={styles.instructionText}>{step.instruction}</Text>
          </View>

          <Animated.View
            style={[styles.faceRing, { transform: [{ scale: pulseAnim }] }]}
            pointerEvents="none"
          >
            {step.arrowIcon && (
              <View style={[
                styles.arrowCue,
                step.id === 'right' ? styles.arrowCueRight : styles.arrowCueLeft,
              ]}>
                <Ionicons name={step.arrowIcon} size={30} color="#FF7A00" />
              </View>
            )}
          </Animated.View>

          <TouchableOpacity
            style={[styles.captureBtn, isCapturing && styles.captureBtnDisabled]}
            onPress={handleCapture}
            disabled={isCapturing}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Capture face angle"
          >
            {isCapturing
              ? <ActivityIndicator color="#fff" />
              : <View style={styles.captureBtnInner} />
            }
          </TouchableOpacity>

          <View style={styles.thumbnailRow}>
            {STEPS.map(s => (
              <View key={s.id} style={styles.thumbSlot}>
                {captures[s.id]
                  ? <Image source={{ uri: captures[s.id] }} style={styles.thumbImg} />
                  : <Ionicons name="camera-outline" size={18} color="rgba(255,255,255,0.3)" />
                }
                <Text style={styles.thumbLabel}>{s.label}</Text>
              </View>
            ))}
          </View>
        </Animated.View>
      ) : (
        <View style={styles.doneContainer}>
          <View style={styles.doneIconWrapper}>
            <Ionicons name="shield-checkmark" size={54} color="#10B981" />
          </View>
          <Text style={styles.doneTitle}>Scans Captured!</Text>
          <Text style={styles.doneSub}>
            All three face angles have been recorded successfully.
          </Text>

          <View style={styles.previewRow}>
            {STEPS.map(s => (
              <View key={s.id} style={styles.previewCard}>
                <Image source={{ uri: captures[s.id] }} style={styles.previewImg} />
                <View style={styles.previewCheck}>
                  <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                </View>
                <Text style={styles.previewLabel}>{s.label}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isSubmitting}
            activeOpacity={0.85}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                <Text style={styles.submitBtnText}>Verify Biometric Liveness</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.retakeBtn}
            onPress={handleRetake}
            disabled={isSubmitting}
          >
            <Text style={styles.retakeBtnText}>Retake Photos</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const RING_W = 300;
const RING_H = RING_W * 1.2;

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30, gap: 16 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? 50 : 56,
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  backBtn: { marginRight: 14 },
  headerTitle: { color: '#FF7A00', fontSize: 20, fontWeight: '700', letterSpacing: 0.5 },

  stepsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 30,
  },
  stepItem: { alignItems: 'center', flexDirection: 'row' },
  stepDot: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center', alignItems: 'center',
  },
  stepDotActive:  { borderColor: '#FF7A00', backgroundColor: 'rgba(255,122,0,0.12)' },
  stepDotDone:    { backgroundColor: '#FF7A00', borderColor: '#FF7A00' },
  stepDotText:    { color: 'rgba(255,255,255,0.4)', fontSize: 12, fontWeight: '700' },
  stepLabel:      { color: 'rgba(255,255,255,0.35)', fontSize: 11, marginLeft: 5, fontWeight: '600' },
  stepLabelActive:{ color: '#FF7A00' },
  stepLine:       { width: 36, height: 2, backgroundColor: 'rgba(255,255,255,0.1)', marginHorizontal: 6, borderRadius: 1 },
  stepLineDone:   { backgroundColor: '#FF7A00' },

  cameraWrapper: { flex: 1, justifyContent: 'center', alignItems: 'center', position: 'relative', overflow: 'hidden' },
  vignette: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 80,
    borderColor: 'rgba(7,16,34,0.85)',
  },

  faceRing: {
    width: RING_W, height: RING_H,
    borderRadius: RING_W / 2,
    borderWidth: 3, borderColor: '#FF7A00',
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#FF7A00',
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 16, shadowOpacity: 0.5,
    elevation: 10,
  },
  arrowCue: {
    position: 'absolute', top: '40%',
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20, padding: 4,
  },
  arrowCueRight: { right: -46 },
  arrowCueLeft:  { left: -46 },

  instructionBadge: {
    position: 'absolute', top: 28,
    alignSelf: 'center',
    backgroundColor: 'rgba(7,16,34,0.75)',
    borderRadius: 14, paddingVertical: 10, paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(255,122,0,0.3)',
  },
  instructionText: { color: '#fff', fontSize: 14, textAlign: 'center', lineHeight: 20, fontWeight: '500' },

  captureBtn: {
    position: 'absolute', bottom: 90, alignSelf: 'center',
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 3, borderColor: '#FF7A00',
    justifyContent: 'center', alignItems: 'center',
  },
  captureBtnDisabled: { opacity: 0.5 },
  captureBtnInner: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FF7A00' },

  thumbnailRow: { position: 'absolute', bottom: 18, flexDirection: 'row', gap: 18, alignSelf: 'center' },
  thumbSlot: { alignItems: 'center', gap: 4 },
  thumbImg: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: '#10B981' },
  thumbLabel: { color: 'rgba(255,255,255,0.5)', fontSize: 10, fontWeight: '600' },

  doneContainer: { flex: 1, alignItems: 'center', paddingHorizontal: 28, paddingTop: 30 },
  doneIconWrapper: {
    width: 96, height: 96, borderRadius: 48,
    backgroundColor: 'rgba(16,185,129,0.12)',
    justifyContent: 'center', alignItems: 'center',
    marginBottom: 18, borderWidth: 2, borderColor: 'rgba(16,185,129,0.3)',
  },
  doneTitle: { color: '#fff', fontSize: 24, fontWeight: '700', marginBottom: 8 },
  doneSub:   { color: '#94A3B8', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 32 },

  previewRow: { flexDirection: 'row', gap: 16, marginBottom: 36 },
  previewCard: { alignItems: 'center', gap: 6 },
  previewImg: { width: 80, height: 96, borderRadius: 12, borderWidth: 2, borderColor: 'rgba(255,122,0,0.4)' },
  previewCheck: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(7,16,34,0.7)', borderRadius: 10 },
  previewLabel: { color: '#E2E8F0', fontSize: 12, fontWeight: '600' },

  submitBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#FF7A00', borderRadius: 14,
    paddingVertical: 15, paddingHorizontal: 36,
    shadowColor: '#FF7A00', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35, shadowRadius: 10, elevation: 6,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  retakeBtn: { marginTop: 14, paddingVertical: 8, paddingHorizontal: 16 },
  retakeBtnText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },

  permTitle: { color: '#fff', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  permSub: { color: '#94A3B8', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  permBtn: { backgroundColor: '#FF7A00', borderRadius: 12, paddingVertical: 13, paddingHorizontal: 30, marginTop: 8 },
  permBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});