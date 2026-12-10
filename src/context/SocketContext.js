import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { io } from 'socket.io-client';
import { API_URL } from '../config/api.config';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);
const serverUrl = API_URL.replace(/\/api\/?$/, '');

export function SocketProvider({ children, navigationRef }) {
  const { token } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [call, setCall] = useState(null);
  const [incomingVisible, setIncomingVisible] = useState(false);

  useEffect(() => {
    if (!token) {
      setSocket(null);
      setConnected(false);
      setCall(null);
      return undefined;
    }

    const connection = io(serverUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
    });
    setSocket(connection);
    connection.on('connect', () => setConnected(true));
    connection.on('disconnect', () => setConnected(false));
    connection.on('call:incoming', (incomingCall) => {
      setCall({ ...incomingCall, status: 'ringing', incoming: true });
      setIncomingVisible(true);
    });
    connection.on('call:ringing', (ringingCall) => {
      setCall((current) => ({ ...current, ...ringingCall, status: 'ringing', incoming: false }));
    });
    connection.on('call:accepted', ({ requestId, peerId }) => {
      setCall((current) => current?.requestId === requestId
        ? { ...current, peerId, status: 'connected', startedAt: Date.now() }
        : current);
    });
    connection.on('call:rejected', () => {
      setCall((current) => current ? { ...current, status: 'rejected' } : current);
    });
    connection.on('call:timeout', () => {
      setCall((current) => current ? { ...current, status: 'timeout' } : current);
    });
    connection.on('call:ended', () => {
      setIncomingVisible(false);
      setCall((current) => current ? { ...current, status: 'ended' } : current);
    });
    connection.on('call:error', ({ message } = {}) => {
      setCall((current) => ({
        ...(current || {}),
        status: 'error',
        message: message || 'Unable to start this call.',
      }));
    });

    return () => {
      connection.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [token]);

  const joinRequest = useCallback((requestId) => {
    if (socket?.connected && requestId) socket.emit('request:join', { requestId: String(requestId) });
  }, [socket, connected]);

  const startCall = useCallback((requestId, targetUserId, peerName) => {
    if (!socket?.connected) {
      return { success: false, message: 'Connecting to the call service. Please try again.' };
    }
    if (!requestId || !targetUserId) {
      return { success: false, message: 'The service request does not include the other participant.' };
    }
    socket.emit('call:initiate', { requestId: String(requestId), targetUserId: String(targetUserId) });
    setCall({
      requestId: String(requestId),
      peerId: String(targetUserId),
      peerName: peerName || 'Roadside assistance participant',
      status: 'ringing',
      incoming: false,
    });
    return { success: true };
  }, [socket]);

  const acceptCall = useCallback(() => {
    if (!call?.requestId || !socket?.connected) return;
    socket.emit('call:accept', { requestId: call.requestId });
    setIncomingVisible(false);
    setCall((current) => current ? { ...current, status: 'connecting' } : current);
    if (navigationRef?.isReady()) {
      navigationRef.navigate('Call');
    }
  }, [call, navigationRef, socket]);

  const rejectCall = useCallback(() => {
    if (call?.requestId) socket?.emit('call:reject', { requestId: call.requestId });
    setIncomingVisible(false);
    setCall(null);
  }, [call, socket]);

  const endCall = useCallback(() => {
    if (call?.requestId) socket?.emit('call:end', { requestId: call.requestId });
    setIncomingVisible(false);
    setCall((current) => current ? { ...current, status: 'ended' } : null);
  }, [call, socket]);

  const sendAudioChunk = useCallback((payload) => {
    if (socket?.connected && call?.status === 'connected') {
      socket.emit('call:audio-chunk', { requestId: call.requestId, ...payload });
    }
  }, [call, socket]);

  const value = useMemo(() => ({
    socket,
    connected,
    call,
    joinRequest,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    sendAudioChunk,
    clearCall: () => setCall(null),
  }), [socket, connected, call, joinRequest, startCall, acceptCall, rejectCall, endCall, sendAudioChunk]);

  return (
    <SocketContext.Provider value={value}>
      {children}
      <Modal
        visible={incomingVisible}
        transparent
        animationType="fade"
        onRequestClose={rejectCall}
      >
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <Text style={styles.icon}>☎</Text>
            <Text style={styles.title}>Incoming call</Text>
            <Text style={styles.caller}>{call?.callerName || 'Roadside assistance participant'}</Text>
            <Text style={styles.request}>Service request {call?.requestId}</Text>
            <View style={styles.actions}>
              <TouchableOpacity style={[styles.button, styles.reject]} onPress={rejectCall}>
                <Text style={styles.buttonText}>Reject</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.button, styles.accept]} onPress={acceptCall}>
                <Text style={styles.buttonText}>Accept</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) throw new Error('useSocket must be used within a SocketProvider.');
  return context;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(2, 6, 23, 0.78)' },
  modalCard: { alignItems: 'center', padding: 26, borderRadius: 22, backgroundColor: '#111827' },
  icon: { color: '#34D399', fontSize: 44, marginBottom: 8 },
  title: { color: '#F8FAFC', fontSize: 23, fontWeight: '700' },
  caller: { color: '#E2E8F0', fontSize: 17, marginTop: 16 },
  request: { color: '#94A3B8', fontSize: 13, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 14, marginTop: 28 },
  button: { minWidth: 120, paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  reject: { backgroundColor: '#DC2626' },
  accept: { backgroundColor: '#059669' },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
