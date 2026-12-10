import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import Ionicons from '@expo/vector-icons/Ionicons';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';

// Format timestamp to short time string
const formatTime = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

// Individual message bubble
function MessageBubble({ message, isMe, senderName, recipientImage }) {
  return (
    <View style={[bubbleStyles.wrapper, isMe ? bubbleStyles.wrapperRight : bubbleStyles.wrapperLeft]}>
      {!isMe && (
        <View style={bubbleStyles.avatar}>
          {recipientImage ? (
            <Image source={{ uri: recipientImage }} style={bubbleStyles.avatarImage} />
          ) : (
            <Text style={bubbleStyles.avatarInitial}>{senderName?.charAt(0)?.toUpperCase() || '?'}</Text>
          )}
        </View>
      )}
      <View style={[bubbleStyles.bubble, isMe ? bubbleStyles.bubbleMe : bubbleStyles.bubbleOther]}>
        <Text style={[bubbleStyles.senderName, isMe && bubbleStyles.senderNameMe]}>{senderName}</Text>
        <Text style={[bubbleStyles.text, isMe ? bubbleStyles.textMe : bubbleStyles.textOther]}>
          {message.text}
        </Text>
        <View style={bubbleStyles.timeRow}>
          <Text style={[bubbleStyles.time, isMe && { color: 'rgba(255,255,255,0.6)' }]}>
            {formatTime(message.createdAt)}
          </Text>
          {isMe && (
            <Ionicons
              name={message.pending ? 'time-outline' : message.isRead ? 'checkmark-done' : 'checkmark'}
              size={12}
              color="rgba(255,255,255,0.6)"
              style={{ marginLeft: 4 }}
            />
          )}
        </View>
      </View>
    </View>
  );
}

const bubbleStyles = StyleSheet.create({
  wrapper: { flexDirection: 'row', marginVertical: 3, alignItems: 'flex-end' },
  wrapperRight: { justifyContent: 'flex-end' },
  wrapperLeft: { justifyContent: 'flex-start' },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#3B82F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 6,
    marginBottom: 4,
  },
  avatarImage: { width: '100%', height: '100%', borderRadius: 14 },
  avatarInitial: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  bubble: {
    maxWidth: '75%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMe: {
    backgroundColor: '#F97316',
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    backgroundColor: '#1E293B',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  text: { fontSize: 14, lineHeight: 20 },
  senderName: { color: '#93C5FD', fontSize: 10, fontWeight: '700', marginBottom: 3 },
  senderNameMe: { color: 'rgba(255,255,255,0.82)' },
  textMe: { color: '#FFF', fontWeight: '500' },
  textOther: { color: '#E2E8F0' },
  timeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  time: { fontSize: 10, color: '#64748B' },
});

export default function ChatScreen({ route, navigation }) {
  const { user, userRole, token } = useAuth();
  const { startCall, joinRequest } = useSocket();
  const routeParams = route?.params || {};
  const request = routeParams.request || routeParams.requestData || {};
  const requestId = routeParams.requestId || request.id || request._id;
  const currentRole = (user?.role || userRole || 'DRIVER').toUpperCase();
  const ownName = user?.fullName?.trim() || '';
  const nameCandidates = currentRole === 'DRIVER'
    ? [
      routeParams.mechanicName,
      routeParams.mechanicFullName,
      routeParams.recipientName,
      routeParams.mechanic?.fullName,
      routeParams.assignedMechanic?.fullName,
      request.mechanic?.fullName,
      request.assignedMechanic?.fullName,
      request.mechanicFullName,
      request.mechanicName,
    ]
    : [
      routeParams.driverName,
      routeParams.customerName,
      routeParams.recipientName,
      routeParams.driver?.fullName,
      routeParams.customer?.fullName,
      request.driverName,
      request.customerName,
      request.driver?.fullName,
      request.customer?.fullName,
    ];
  const recipientName = nameCandidates
    .find((name) => typeof name === 'string'
      && name.trim()
      && !name.includes('@')
      && name.trim().toLowerCase() !== ownName.toLowerCase())?.trim()
    || (currentRole === 'DRIVER' ? 'Assigned service provider' : 'Customer');
  const recipient = currentRole === 'DRIVER'
    ? routeParams.mechanic || routeParams.assignedMechanic || request.mechanic || request.assignedMechanic || {}
    : routeParams.driver || routeParams.customer || request.driver || request.customer || {};
  const recipientImage = [
    routeParams.recipientImage,
    routeParams.recipientPhoto,
    routeParams.recipientAvatar,
    routeParams.profileImage,
    recipient.profileImage,
    recipient.avatarUrl,
    recipient.photoUrl,
    recipient.imageUrl,
  ].find((image) => typeof image === 'string' && image.trim()) || null;

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loadingMessages, setLoadingMessages] = useState(Boolean(requestId));
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [isListening, setIsListening] = useState(false);

  const flatListRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    if (requestId) joinRequest(requestId);
  }, [joinRequest, requestId]);

  const scrollToBottom = () => {
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const fetchMessages = useCallback(async ({ silent = false } = {}) => {
    if (!requestId || !token) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    if (!silent) {
      setLoadingMessages(true);
    }

    try {
      const response = await fetch(`${API_URL}/chat/${encodeURIComponent(requestId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Unable to load chat messages.');
      }
      setChatError('');
      if (Array.isArray(data.messages)) {
        const hasUnreadIncomingMessages = data.messages.some(
          (message) => !message.isRead && message.senderId !== user?.id
        );
        setMessages((prev) => {
          const pendingLocal = prev.filter((msg) => msg.pending);
          return [...data.messages, ...pendingLocal];
        });

        if (hasUnreadIncomingMessages) {
          try {
            const readResponse = await fetch(
              `${API_URL}/chat/${encodeURIComponent(requestId)}/read`,
              {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${token}` },
              }
            );
            const readData = await readResponse.json().catch(() => ({}));
            if (!readResponse.ok) {
              throw new Error(readData.message || 'Unable to mark messages as read.');
            }

            setMessages((currentMessages) =>
              currentMessages.map((message) =>
                message.senderId !== user?.id ? { ...message, isRead: true } : message
              )
            );
          } catch (error) {
            setChatError(error.message || 'Unable to mark messages as read.');
          }
        }
      }
    } catch (error) {
      if (!silent) {
        setChatError(error.message || 'Unable to load messages. Check your connection.');
      }
    } finally {
      if (!silent) {
        setLoadingMessages(false);
      }
    }
  }, [requestId, token]);

  useEffect(() => {
    fetchMessages();
    if (!requestId || !token) return undefined;

    const intervalId = setInterval(() => {
      fetchMessages({ silent: true });
    }, 4000);

    return () => clearInterval(intervalId);
  }, [fetchMessages, requestId, token]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const SpeechRecognition = typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

    if (!SpeechRecognition) {
      Alert.alert(
        'Voice input unavailable',
        'Voice input is supported in Chrome and Edge on the web.'
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join('');
      setInputText((currentText) => `${currentText}${currentText ? ' ' : ''}${transcript}`);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const sendMessage = async () => {
    const text = inputText.trim();
    if (!text || sending) return;
    if (!requestId) {
      setChatError('Open chat from a service request to send a message.');
      return;
    }
    if (!token) {
      setChatError('You must be signed in to send messages.');
      return;
    }

    const tempId = 'local-' + Date.now();
    const optimisticMsg = {
      id: tempId,
      requestId,
      senderId: user?.id || 'local-user',
      senderRole: currentRole,
      text,
      createdAt: new Date().toISOString(),
      isRead: false,
      pending: true,
    };

    setChatError('');
    setMessages((prev) => [...prev, optimisticMsg]);
    setInputText('');
    setSending(true);

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ requestId, text }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to send message.');
      }

      const savedMsg = data.chatMessage || (
        data.message && typeof data.message === 'object' ? data.message : null
      );
      if (savedMsg) {
        setMessages((prev) => prev.map((msg) => (msg.id === tempId ? savedMsg : msg)));
      } else {
        setMessages((prev) =>
          prev.map((msg) => (msg.id === tempId ? { ...msg, pending: false } : msg))
        );
      }
    } catch (error) {
      setMessages((prev) => prev.filter((msg) => msg.id !== tempId));
      setInputText(text);
      const errMsg = error.message || 'Unable to send message. Check your connection and try again.';
      setChatError(errMsg);
      Alert.alert('Message Not Sent', errMsg);
    } finally {
      setSending(false);
    }
  };

  const callRecipient = () => {
    const targetUserId = currentRole === 'DRIVER'
      ? recipient.id || recipient._id || request.mechanicId || request.mechanic?.id
      : recipient.id || recipient._id || request.driverId || request.driver?.id;
    const result = startCall(requestId, targetUserId, recipientName);
    if (!result.success) {
      setChatError(result.message);
      if (Platform.OS !== 'web') Alert.alert('Call unavailable', result.message);
      return;
    }
    navigation.navigate('Call');
  };

  const quickReplies = ['On my way!', 'Thank you 🙏', 'How long?', 'I am here'];

  return (
    <ScreenWrapper useSafeArea={false}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <View style={styles.headerMeta}>
          <View style={styles.headerAvatar}>
            {recipientImage ? (
              <Image source={{ uri: recipientImage }} style={styles.headerAvatarImage} />
            ) : (
              <Text style={styles.headerAvatarInitial}>{recipientName.charAt(0).toUpperCase()}</Text>
            )}
          </View>
          <View>
            <Text style={styles.headerName}>{recipientName}</Text>
            <Text style={styles.headerStatus}>
              {requestId ? `Service request ${requestId}` : 'Service participant'}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          style={styles.callBtn}
          onPress={callRecipient}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Call ${recipientName}`}
        >
          <Ionicons name="call" size={20} color="#10B981" />
        </TouchableOpacity>
      </View>

      {!!chatError && (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={18} color="#FCA5A5" />
          <Text style={styles.errorBannerText}>{chatError}</Text>
          <TouchableOpacity onPress={() => fetchMessages()} style={styles.retryChip}>
            <Text style={styles.retryChipText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        {/* Messages */}
        {loadingMessages ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#F97316" />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messageList}
            showsVerticalScrollIndicator={false}
            onLayout={scrollToBottom}
            renderItem={({ item }) => {
              const isMe = item.senderRole
                ? item.senderRole.toUpperCase() === currentRole
                : item.senderId === (user?.id || 'local-user');
              return (
                <MessageBubble
                  message={item}
                  isMe={isMe}
                  senderName={isMe ? ownName || 'You' : recipientName}
                  recipientImage={isMe ? null : recipientImage}
                />
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyChat}>
                <Ionicons name="chatbubbles-outline" size={48} color="#334155" />
                <Text style={styles.emptyChatText}>
                  {requestId ? 'No messages yet. Say hi!' : 'Open chat from a service request to start a conversation.'}
                </Text>
              </View>
            }
          />
        )}

        {/* Quick Replies */}
        <View style={styles.quickRepliesRow}>
          {quickReplies.map((reply) => (
            <TouchableOpacity
              key={reply}
              style={styles.quickReplyChip}
              onPress={() => {
                setInputText(reply);
                inputRef.current?.focus();
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.quickReplyText}>{reply}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Input Bar */}
        <View style={styles.inputBar}>
          <TextInput
            ref={inputRef}
            style={styles.textInput}
            placeholder="Type a message..."
            placeholderTextColor="#475569"
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={sendMessage}
          />
          <TouchableOpacity
            style={[styles.voiceBtn, isListening && styles.voiceBtnActive]}
            onPress={toggleVoiceInput}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={isListening ? 'Stop voice input' : 'Start voice input'}
          >
            <Ionicons name={isListening ? 'mic' : 'mic-outline'} size={20} color={isListening ? '#FFF' : '#F97316'} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.sendBtn, (!inputText.trim() || sending) && styles.sendBtnDisabled]}
            onPress={sendMessage}
            disabled={!inputText.trim() || sending}
            activeOpacity={0.8}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Ionicons name="send" size={20} color="#FFF" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 56 : 16,
    paddingBottom: 14,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  backBtn: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginRight: 10,
  },
  headerMeta: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  headerAvatarImage: { width: '100%', height: '100%', borderRadius: 20 },
  headerAvatarInitial: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  headerName: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  headerStatus: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 1,
  },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(16,185,129,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(239, 68, 68, 0.35)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  errorBannerText: {
    flex: 1,
    color: '#FCA5A5',
    fontSize: 12,
  },
  retryChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
  },
  retryChipText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messageList: {
    padding: 16,
    paddingBottom: 8,
  },
  emptyChat: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyChatText: {
    color: '#475569',
    fontSize: 14,
    marginTop: 12,
    textAlign: 'center',
  },
  quickRepliesRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 6,
    flexWrap: 'nowrap',
  },
  quickReplyChip: {
    backgroundColor: 'rgba(249,115,22,0.1)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.25)',
  },
  quickReplyText: {
    color: '#F97316',
    fontSize: 12,
    fontWeight: '600',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    paddingBottom: Platform.OS === 'ios' ? 24 : 10,
  },
  textInput: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 14,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginRight: 10,
  },
  voiceBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(249,115,22,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.25)',
    marginRight: 8,
  },
  voiceBtnActive: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F97316',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#F97316',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  sendBtnDisabled: {
    backgroundColor: '#334155',
    shadowOpacity: 0,
    elevation: 0,
  },
});