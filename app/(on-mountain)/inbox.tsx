/**
 * Inbox — On-Mountain
 *
 * Lists all active matched chats. Tapping opens an ephemeral chat modal.
 * Each chat supports mutual live location sharing via Firebase Realtime DB.
 *
 * Location sharing flow:
 *   1. User taps "Share Location" toggle → their sharingStatus set to true
 *   2. Other user sees "[Name] wants to share locations" banner
 *   3. When both share → "View Map" button appears in header
 *   4. Either user taps "Stop Sharing" → their node deleted
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import {
  collection, query, where, orderBy, limit,
  onSnapshot, addDoc, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from '@/src/context/AuthContext';
import { useProfile } from '@/src/context/ProfileContext';
import { useLiveLocation } from '@/src/hooks/useLiveLocation';
import LiveMapModal from '@/src/components/LiveMapModal';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ParticipantInfo {
  displayName: string;
  photo: string;
}

interface ChatDoc {
  id: string;
  participants:     string[];
  participantInfo:  Record<string, ParticipantInfo>;
  matchedFlareText: string;
  resortId:         string;
  createdAt:        Timestamp | null;
  lastActivity:     Timestamp | null;
}

interface MessageDoc {
  id:        string;
  senderId:  string;
  text:      string;
  createdAt: Timestamp | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timeAgo(ts: Timestamp | null): string {
  if (!ts) return '';
  const seconds = Math.floor((Date.now() - ts.toMillis()) / 1000);
  if (seconds < 60)    return 'Just now';
  if (seconds < 3600)  return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// ─── Chat Modal ───────────────────────────────────────────────────────────────

interface ChatModalProps {
  chat:       ChatDoc;
  currentUid: string;
  onClose:    () => void;
}

function ChatModal({ chat, currentUid, onClose }: ChatModalProps) {
  const { userProfile } = useProfile();
  // Rules only allow message creation while the sender is at a resort.
  const canSend = userProfile?.isAtResort === true;
  const [messages, setMessages] = useState<MessageDoc[]>([]);
  const [text,     setText]     = useState('');
  const [sending,  setSending]  = useState(false);
  const [showMap,  setShowMap]  = useState(false);
  const listRef = useRef<FlatList<MessageDoc>>(null);

  const otherUid  = chat.participants.find((id) => id !== currentUid) ?? '';
  const otherInfo = chat.participantInfo?.[otherUid] ?? { displayName: 'Unknown', photo: '' };

  // ── Live location ──────────────────────────────────────────────────────────

  const {
    mySharing,
    otherSharing,
    myPosition,
    otherPosition,
    enableSharing,
    disableSharing,
  } = useLiveLocation(chat.id, currentUid, otherUid);

  const bothSharing = mySharing && otherSharing;

  // ── Toggle location sharing ────────────────────────────────────────────────

  const handleToggleSharing = useCallback(async (value: boolean) => {
    try {
      if (value) {
        await enableSharing();
      } else {
        await disableSharing();
        setShowMap(false);
      }
    } catch (err: any) {
      if (err?.message === 'Location permission denied') {
        Alert.alert(
          'Location Access Needed',
          'Please allow location access in Settings to share your position.',
        );
      } else {
        if (__DEV__) console.error('[ChatModal] toggle sharing error:', err);
        Alert.alert('Error', 'Could not update location sharing. Try again.');
      }
    }
  }, [enableSharing, disableSharing]);

  const handleStopSharing = useCallback(async () => {
    setShowMap(false);
    await disableSharing();
  }, [disableSharing]);

  // ── Load messages (real-time) ──────────────────────────────────────────────

  useEffect(() => {
    const q = query(
      collection(db, 'chats', chat.id, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const unsub = onSnapshot(q, (snap) => {
      setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() } as MessageDoc)));
    });
    return () => unsub();
  }, [chat.id]);

  // ── Send message ──────────────────────────────────────────────────────────

  async function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setText('');
    setSending(true);
    try {
      // lastActivity is bumped server-side by the onMessageCreated function —
      // clients cannot write chat documents (see firestore.rules).
      await addDoc(collection(db, 'chats', chat.id, 'messages'), {
        senderId:  currentUid,
        text:      trimmed,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (__DEV__) console.error('Send message error:', err);
      setText(trimmed);
      Alert.alert('Error', 'Failed to send. Please try again.');
    } finally {
      setSending(false);
    }
  }

  // ── Message bubble ────────────────────────────────────────────────────────

  function renderMessage({ item }: { item: MessageDoc }) {
    const isMe = item.senderId === currentUid;
    return (
      <View style={[chatStyles.bubbleRow, isMe && chatStyles.bubbleRowMe]}>
        <View style={[chatStyles.bubble, isMe ? chatStyles.bubbleMe : chatStyles.bubbleThem]}>
          <Text style={[chatStyles.bubbleText, isMe && chatStyles.bubbleTextMe]}>
            {item.text}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <>
      <Modal visible animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={chatStyles.container} edges={['top']}>

          {/* ── Header ──────────────────────────────────────────────────── */}
          <View style={chatStyles.header}>
            <TouchableOpacity onPress={onClose} style={chatStyles.backBtn}>
              <Text style={chatStyles.backBtnText}>‹ Back</Text>
            </TouchableOpacity>

            <View style={chatStyles.headerCenter}>
              {otherInfo.photo ? (
                <Image
                  source={{ uri: otherInfo.photo }}
                  style={chatStyles.headerAvatar}
                  contentFit="cover"
                />
              ) : (
                <View style={[chatStyles.headerAvatar, chatStyles.headerAvatarPlaceholder]}>
                  <Text style={chatStyles.headerAvatarInitial}>
                    {otherInfo.displayName[0] ?? '?'}
                  </Text>
                </View>
              )}
              <Text style={chatStyles.headerName}>{otherInfo.displayName}</Text>
            </View>

            {/* View Map button — only when both sharing */}
            {bothSharing ? (
              <TouchableOpacity
                style={chatStyles.viewMapBtn}
                onPress={() => setShowMap(true)}
                activeOpacity={0.8}
              >
                <Text style={chatStyles.viewMapText}>Map</Text>
              </TouchableOpacity>
            ) : (
              <View style={chatStyles.headerRight} />
            )}
          </View>

          {/* ── Location sharing toggle ──────────────────────────────── */}
          <View style={chatStyles.locationRow}>
            <Text style={chatStyles.locationLabel}>
              {mySharing ? 'Sharing location' : 'Share location'}
            </Text>
            <Switch
              value={mySharing}
              onValueChange={handleToggleSharing}
              trackColor={{ false: '#E0E6EA', true: '#A8D5F5' }}
              thumbColor={mySharing ? '#7EB6D9' : '#B2BEC3'}
              ios_backgroundColor="#E0E6EA"
            />
          </View>

          {/* ── Location sharing status banners ──────────────────────── */}
          {!mySharing && otherSharing && (
            <View style={chatStyles.locationBanner}>
              <Text style={chatStyles.locationBannerText}>
                📍 {otherInfo.displayName} wants to share locations. Enable yours to see the map.
              </Text>
            </View>
          )}
          {mySharing && !otherSharing && (
            <View style={chatStyles.locationBannerPending}>
              <Text style={chatStyles.locationBannerText}>
                Waiting for {otherInfo.displayName} to enable sharing…
              </Text>
            </View>
          )}
          {bothSharing && (
            <View style={chatStyles.locationBannerActive}>
              <Text style={chatStyles.locationBannerText}>
                Both sharing — tap Map to find each other
              </Text>
            </View>
          )}

          {/* ── Ephemeral banner ─────────────────────────────────────── */}
          <View style={chatStyles.ephemeralbanner}>
            <Text style={chatStyles.ephemeralText}>
              ⏱  Chat stays alive while you're both on the mountain
            </Text>
          </View>

          {/* ── Matched flare context ────────────────────────────────── */}
          <View style={chatStyles.flareContext}>
            <Text style={chatStyles.flareContextText}>
              🔥 Matched on: <Text style={chatStyles.flareLabel}>{chat.matchedFlareText}</Text>
            </Text>
          </View>

          {/* ── Messages ─────────────────────────────────────────────── */}
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={0}
          >
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              renderItem={renderMessage}
              inverted
              contentContainerStyle={chatStyles.messagesList}
              showsVerticalScrollIndicator={false}
              removeClippedSubviews
              ListEmptyComponent={
                <View style={chatStyles.emptyMessages}>
                  <Text style={chatStyles.emptyMessagesText}>
                    Say hi! ✌️ You matched on "{chat.matchedFlareText}"
                  </Text>
                </View>
              }
            />

            {/* Input bar */}
            {!canSend && (
              <Text style={chatStyles.offMountainNote}>
                You can read this chat anywhere. To send messages, be at the mountain.
              </Text>
            )}
            <View style={chatStyles.inputBar}>
              <TextInput
                style={[chatStyles.textInput, !canSend && chatStyles.textInputDisabled]}
                value={text}
                onChangeText={setText}
                placeholder={canSend ? 'Say something…' : 'Messaging opens on the mountain'}
                placeholderTextColor="#B2BEC3"
                multiline
                maxLength={500}
                returnKeyType="default"
                editable={canSend}
              />
              <TouchableOpacity
                style={[chatStyles.sendBtn, (!canSend || !text.trim() || sending) && chatStyles.sendBtnDisabled]}
                onPress={handleSend}
                disabled={!canSend || !text.trim() || sending}
                activeOpacity={0.8}
              >
                {sending
                  ? <ActivityIndicator color="#FFFFFF" size="small" />
                  : <Text style={chatStyles.sendBtnText}>Send</Text>}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>

        </SafeAreaView>
      </Modal>

      {/* ── Live Map Modal ───────────────────────────────────────────────── */}
      <LiveMapModal
        visible={showMap && bothSharing}
        onClose={() => setShowMap(false)}
        onStopSharing={handleStopSharing}
        myPosition={myPosition}
        otherPosition={otherPosition}
        otherName={otherInfo.displayName}
        otherPhoto={otherInfo.photo}
      />
    </>
  );
}

const chatStyles = StyleSheet.create({
  offMountainNote: {
    fontSize: 12,
    color: '#636E72',
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  textInputDisabled: {
    opacity: 0.6,
  },
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EDF0F2',
    backgroundColor: '#FFFFFF',
  },
  backBtn:     { width: 60 },
  backBtnText: { fontSize: 17, color: '#7EB6D9', fontWeight: '500' },
  headerCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EDF0F2',
  },
  headerAvatarPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  headerAvatarInitial: { fontSize: 14, color: '#B2BEC3' },
  headerName:  { fontSize: 17, fontWeight: '600', color: '#2D3436' },
  headerRight: { width: 60 },

  viewMapBtn: {
    backgroundColor: '#7EB6D9',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    width: 60,
    alignItems: 'center',
  },
  viewMapText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },

  // Location toggle row
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EDF0F2',
  },
  locationLabel: { fontSize: 14, color: '#2D3436', fontWeight: '500' },

  // Location sharing banners
  locationBanner: {
    backgroundColor: '#EDF5FB',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#D4E8F5',
  },
  locationBannerPending: {
    backgroundColor: '#FFF8F6',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#FAE0DA',
  },
  locationBannerActive: {
    backgroundColor: '#F0FBF4',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#C6EDD5',
  },
  locationBannerText: {
    fontSize: 12,
    color: '#3A7CA5',
    textAlign: 'center',
    fontWeight: '500',
  },

  // Ephemeral / context banners
  ephemeralbanner: {
    backgroundColor: '#EDF5FB',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#D4E8F5',
  },
  ephemeralText: {
    fontSize: 12,
    color: '#3A7CA5',
    textAlign: 'center',
    fontWeight: '500',
  },
  flareContext: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: '#FFF8F6',
    borderBottomWidth: 1,
    borderBottomColor: '#FAE0DA',
  },
  flareContextText: { fontSize: 13, color: '#636E72', textAlign: 'center' },
  flareLabel:       { fontWeight: '600', color: '#C55A44' },

  // Messages list
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexGrow: 1,
  },
  emptyMessages: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyMessagesText: {
    fontSize: 15,
    color: '#B2BEC3',
    textAlign: 'center',
  },

  // Bubbles
  bubbleRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: 8,
  },
  bubbleRowMe: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '75%',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMe:   { backgroundColor: '#7EB6D9', borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: '#F0F2F5', borderBottomLeftRadius: 4 },
  bubbleText:   { fontSize: 15, color: '#2D3436', lineHeight: 21 },
  bubbleTextMe: { color: '#FFFFFF' },

  // Input bar
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 10,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EDF0F2',
    gap: 10,
  },
  textInput: {
    flex: 1,
    backgroundColor: '#F0F2F5',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: '#2D3436',
    maxHeight: 100,
  },
  sendBtn: {
    backgroundColor: '#7EB6D9',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
});

// ─── Inbox list item ──────────────────────────────────────────────────────────

interface InboxItemProps {
  chat:       ChatDoc;
  currentUid: string;
  onPress:    () => void;
}

function InboxItem({ chat, currentUid, onPress }: InboxItemProps) {
  const otherUid  = chat.participants.find((id) => id !== currentUid) ?? '';
  const otherInfo = chat.participantInfo?.[otherUid] ?? { displayName: 'Unknown', photo: '' };

  return (
    <TouchableOpacity style={itemStyles.row} onPress={onPress} activeOpacity={0.8}>
      <View style={itemStyles.avatarWrap}>
        {otherInfo.photo ? (
          <Image
            source={{ uri: otherInfo.photo }}
            style={itemStyles.avatar}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <View style={[itemStyles.avatar, itemStyles.avatarPlaceholder]}>
            <Text style={itemStyles.avatarInitial}>{otherInfo.displayName[0] ?? '?'}</Text>
          </View>
        )}
        <View style={itemStyles.activeDot} />
      </View>

      <View style={itemStyles.info}>
        <Text style={itemStyles.name}>{otherInfo.displayName}</Text>
        <Text style={itemStyles.flareText} numberOfLines={1}>
          🔥 {chat.matchedFlareText}
        </Text>
      </View>

      <Text style={itemStyles.time}>{timeAgo(chat.lastActivity)}</Text>
    </TouchableOpacity>
  );
}

const itemStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F5',
  },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EDF0F2',
  },
  avatarPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 22, color: '#B2BEC3' },
  activeDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#81C9A3',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  info: { flex: 1, gap: 3 },
  name: { fontSize: 16, fontWeight: '600', color: '#2D3436' },
  flareText: { fontSize: 13, color: '#636E72' },
  time: { fontSize: 12, color: '#B2BEC3' },
});

// ─── Inbox screen ─────────────────────────────────────────────────────────────

export default function InboxScreen() {
  const { authState } = useAuth();

  const [chats,     setChats]     = useState<ChatDoc[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [activeChat, setActiveChat] = useState<ChatDoc | null>(null);

  useEffect(() => {
    if (!authState?.uid) return;

    // Chats persist (no isActive field) — newest activity first.
    // Index: chats.participants (array) + chats.lastActivity (desc).
    const q = query(
      collection(db, 'chats'),
      where('participants', 'array-contains', authState.uid),
      orderBy('lastActivity', 'desc'),
      limit(50),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setChats(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatDoc)));
        setLoading(false);
      },
      (err) => {
        if (__DEV__) console.error('Inbox listener error:', err);
        setLoading(false);
      },
    );

    return () => unsub();
  }, [authState?.uid]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>

      <View style={styles.header}>
        <Text style={styles.headerTitle}>Inbox</Text>
        {!loading && chats.length > 0 && (
          <Text style={styles.countText}>
            {chats.length} {chats.length === 1 ? 'match' : 'matches'}
          </Text>
        )}
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loader} color="#7EB6D9" size="large" />
      ) : chats.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>💬</Text>
          <Text style={styles.emptyTitle}>No matches yet</Text>
          <Text style={styles.emptySubtitle}>
            When you and someone else send each other a Flare, you'll appear here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={chats}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <InboxItem
              chat={item}
              currentUid={authState!.uid}
              onPress={() => setActiveChat(item)}
            />
          )}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
        />
      )}

      {activeChat && (
        <ChatModal
          chat={activeChat}
          currentUid={authState!.uid}
          onClose={() => setActiveChat(null)}
        />
      )}

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EDF0F2',
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },
  countText: {
    fontSize: 13,
    color: '#81C9A3',
    fontWeight: '600',
  },
  loader: { marginTop: 60 },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyEmoji:    { fontSize: 52 },
  emptyTitle:    { fontSize: 20, fontWeight: '700', color: '#2D3436' },
  emptySubtitle: { fontSize: 15, color: '#636E72', textAlign: 'center', lineHeight: 22 },
});
