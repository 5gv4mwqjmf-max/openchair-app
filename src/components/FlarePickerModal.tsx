/**
 * FlarePickerModal — bottom sheet for selecting and sending a Flare.
 *
 * Client responsibilities:
 *   1. Guard: flaresRemaining > 0
 *   2. Guard: no existing pending flare from me to this person
 *   3. Write: new flare doc (status = 'pending') + decrement flaresRemaining
 *   4. Listen: onSnapshot on the new flare doc — when status becomes 'matched'
 *      (set by the onFlareMatch Cloud Function), call onMatch(chatId, targetName)
 *
 * Match detection, reciprocal-flare checking, and chat creation are all handled
 * server-side by the onFlareMatch Cloud Function so they can't be manipulated
 * client-side. The Cloud Function also writes `chatId` onto the matched flare doc,
 * which the listener below reads to hand off to the parent's MatchModal.
 *
 * Required Firestore composite index (flares collection):
 *   fromUserId ASC  |  toUserId ASC  |  status ASC
 */

import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import {
  collection, doc, query, where, limit,
  getDocs, writeBatch, serverTimestamp, increment,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useProfile, UserProfile } from '@/src/context/ProfileContext';

const RESORT_ID = 'crystal-mountain-wa';

// ─── Preset flares ────────────────────────────────────────────────────────────

interface FlarePreset { type: string; emoji: string; label: string }

const PRESETS: FlarePreset[] = [
  { type: 'chairlift',    emoji: '🚡', label: 'Chairlift partner?' },
  { type: 'apres',        emoji: '🍻', label: 'Après-ski drinks?' },
  { type: 'steep',        emoji: '🏔',  label: 'Something steep?' },
  { type: 'cruisegreens', emoji: '🌲', label: 'Cruise some greens?' },
  { type: 'hitthepark',   emoji: '🛢',  label: 'Hit the park?' },
];

/** Human-readable label for a flare type (used in chat preview & match modal). */
export const FLARE_LABELS: Record<string, string> = {
  chairlift:    'Chairlift partner?',
  apres:        'Après-ski drinks?',
  steep:        'Something steep?',
  cruisegreens: 'Cruise some greens?',
  hitthepark:   'Hit the park?',
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface FlarePickerModalProps {
  visible:  boolean;
  target:   UserProfile;
  mode:     'dating' | 'buddy';
  senderId: string;
  onClose:  () => void;
  /** Called when the Cloud Function detects a mutual match; parent shows MatchModal. */
  onMatch:  (chatId: string, targetName: string) => void;
  /** 'upcoming' allows sending from off-mountain via the Upcoming board */
  source?:  string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function FlarePickerModal({
  visible, target, mode, senderId, onClose, onMatch, source,
}: FlarePickerModalProps) {
  const { userProfile } = useProfile();

  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [customInput,  setCustomInput]  = useState('');
  const [sending,      setSending]      = useState(false);

  // Holds the active match-listener cleanup function so we can cancel it on unmount
  const matchListenerRef = useRef<(() => void) | null>(null);
  const matchTimerRef    = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clean up any lingering match listener when the component unmounts
  useEffect(() => {
    return () => {
      matchListenerRef.current?.();
      if (matchTimerRef.current) clearTimeout(matchTimerRef.current);
    };
  }, []);

  function reset() {
    setSelectedType(null);
    setCustomInput('');
    setSending(false);
  }

  function handleClose() { reset(); onClose(); }

  async function handleSend() {
    if (!selectedType || !userProfile) return;

    const isCustom   = selectedType === 'custom';
    const customText = isCustom ? customInput.trim() : undefined;

    if (isCustom && !customText) {
      Alert.alert('Add your message', 'Please write your custom Flare.'); return;
    }
    if (customText && customText.length > 50) {
      Alert.alert('Too long', 'Keep it to 50 characters or less.'); return;
    }
    if ((userProfile.flaresRemaining ?? 0) <= 0) {
      Alert.alert("No Flares left", "You've used all 10 Flares for today. Come back tomorrow!"); return;
    }

    setSending(true);
    try {
      // ── 0. Block check — prevent flares to/from blocked users ─────────────
      const [blockedByMe, blockedMe] = await Promise.all([
        getDocs(query(
          collection(db, 'blocks'),
          where('blockerUserId', '==', senderId),
          where('blockedUserId', '==', target.id),
          limit(1),
        )),
        getDocs(query(
          collection(db, 'blocks'),
          where('blockerUserId', '==', target.id),
          where('blockedUserId', '==', senderId),
          limit(1),
        )),
      ]);
      if (!blockedByMe.empty || !blockedMe.empty) {
        Alert.alert('Cannot Send Flare', 'This user is not available.');
        return;
      }

      // ── 1. Duplicate check (client-side UX guard) ──────────────────────────
      const dupSnap = await getDocs(query(
        collection(db, 'flares'),
        where('fromUserId', '==', senderId),
        where('toUserId',   '==', target.id),
        where('status',     '==', 'pending'),
        limit(1),
      ));
      if (!dupSnap.empty) {
        Alert.alert('Already flared', `You already have a Flare pending with ${target.displayName}.`);
        return;
      }

      // ── 2. Write new flare (pending) + decrement flaresRemaining ──────────
      //    Match detection, reciprocal check, and chat creation are handled
      //    server-side by the onFlareMatch Cloud Function.
      const batch       = writeBatch(db);
      const newFlareRef = doc(collection(db, 'flares'));

      batch.set(newFlareRef, {
        fromUserId: senderId,
        toUserId:   target.id,
        mode,
        type: selectedType,
        ...(customText ? { customText } : {}),
        ...(source ? { source } : {}),
        resortId:  RESORT_ID,
        createdAt: serverTimestamp(),
        status:    'pending',
      });

      batch.update(doc(db, 'users', senderId), {
        flaresRemaining: increment(-1),
      });

      await batch.commit();

      // ── 3. Set up match listener on the new flare doc ─────────────────────
      //    The onFlareMatch Cloud Function will set status='matched' and chatId
      //    when a reciprocal flare is detected.
      const capturedTargetName = target.displayName;

      const unsub = onSnapshot(
        newFlareRef,
        (snap) => {
          const data = snap.data();
          if (data?.status === 'matched' && data?.chatId) {
            // Match confirmed by Cloud Function — notify parent
            unsub();
            if (matchTimerRef.current) clearTimeout(matchTimerRef.current);
            matchListenerRef.current = null;
            onMatch(data.chatId as string, capturedTargetName);
          }
        },
        (err) => {
          // Listener error (e.g. permission revoked) — clean up silently
          if (__DEV__) console.warn('FlarePickerModal match listener error:', err);
          matchListenerRef.current = null;
        },
      );

      matchListenerRef.current = unsub;

      // Auto-cancel listener after 24 h (flare expiry window)
      matchTimerRef.current = setTimeout(() => {
        unsub();
        matchListenerRef.current = null;
      }, 24 * 60 * 60 * 1000);

      reset();
      Alert.alert(
        'Flare sent! 🔥',
        `${target.displayName} will see your Flare. If they send one back, it's a match!`,
      );
      onClose();

    } catch (err) {
      if (__DEV__) console.error('sendFlare error:', err);
      Alert.alert('Error', 'Failed to send Flare. Please try again.');
    } finally {
      setSending(false);
    }
  }

  const remaining = userProfile?.flaresRemaining ?? 0;
  const canSend   = !!selectedType && !sending && remaining > 0;

  return (
    <Modal visible={visible} transparent animationType="slide">
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Backdrop */}
        <TouchableOpacity style={styles.backdrop} onPress={handleClose} activeOpacity={1} />

        <View style={styles.sheet}>
          <View style={styles.handle} />

          {/* Header */}
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.sheetTitle}>Send a Flare</Text>
              <Text style={styles.sheetSubtitle}>to {target.displayName}</Text>
            </View>
            <View style={[
              styles.remainingBadge,
              remaining <= 2 && styles.remainingBadgeLow,
            ]}>
              <Text style={[
                styles.remainingText,
                remaining <= 2 && styles.remainingTextLow,
              ]}>
                {remaining} left today
              </Text>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Preset pills */}
            <View style={styles.pillGrid}>
              {PRESETS.map((preset) => {
                const active = selectedType === preset.type;
                return (
                  <TouchableOpacity
                    key={preset.type}
                    style={[styles.pill, active && styles.pillActive]}
                    onPress={() => { setSelectedType(preset.type); setCustomInput(''); }}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>
                      {preset.emoji}  {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {/* Custom option */}
              <TouchableOpacity
                style={[styles.pill, selectedType === 'custom' && styles.pillActive]}
                onPress={() => setSelectedType('custom')}
                activeOpacity={0.75}
              >
                <Text style={[styles.pillText, selectedType === 'custom' && styles.pillTextActive]}>
                  ✏️  Custom...
                </Text>
              </TouchableOpacity>
            </View>

            {/* Custom text input */}
            {selectedType === 'custom' && (
              <View style={styles.customWrap}>
                <TextInput
                  style={styles.customInput}
                  placeholder="Write your Flare… (50 chars max)"
                  placeholderTextColor="#B2BEC3"
                  value={customInput}
                  onChangeText={(t) => setCustomInput(t.slice(0, 50))}
                  maxLength={50}
                  autoFocus
                  returnKeyType="done"
                />
                <Text style={styles.charCount}>{customInput.length}/50</Text>
              </View>
            )}
          </ScrollView>

          {/* Send button */}
          <TouchableOpacity
            style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
            onPress={handleSend}
            disabled={!canSend}
            activeOpacity={0.85}
          >
            {sending
              ? <ActivityIndicator color="#FFFFFF" />
              : <Text style={styles.sendButtonText}>Send Flare  🔥</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  sheet: {
    backgroundColor: '#F8F9FA',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingBottom: 40,
    paddingTop: 12,
    maxHeight: '78%',
  },
  handle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: '#DDE1E4',
    alignSelf: 'center',
    marginBottom: 18,
  },

  // Header
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  sheetTitle:    { fontSize: 20, fontWeight: '700', color: '#2D3436', letterSpacing: -0.2 },
  sheetSubtitle: { fontSize: 14, color: '#636E72', marginTop: 2 },
  remainingBadge: {
    backgroundColor: '#EDF5FB',
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 10,
  },
  remainingBadgeLow: { backgroundColor: '#FFF3E0' },
  remainingText:    { fontSize: 12, color: '#3A7CA5', fontWeight: '600' },
  remainingTextLow: { color: '#E65100' },

  // Pills
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  pill: {
    paddingHorizontal: 16, paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: '#F0F2F5',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  pillActive: {
    backgroundColor: '#FDEEE9',
    borderColor: '#F4A896',
  },
  pillText:       { fontSize: 14, fontWeight: '500', color: '#636E72' },
  pillTextActive: { color: '#C55A44', fontWeight: '600' },

  // Custom input
  customWrap: { marginBottom: 8 },
  customInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16, paddingVertical: 13,
    fontSize: 15,
    color: '#2D3436',
    borderWidth: 1.5,
    borderColor: '#F4A896',
  },
  charCount: {
    fontSize: 12, color: '#B2BEC3',
    textAlign: 'right', marginTop: 4, marginRight: 4,
  },

  // Send button
  sendButton: {
    backgroundColor: '#F4A896',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
    shadowColor: '#F4A896',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 3,
  },
  sendButtonDisabled: { opacity: 0.5, shadowOpacity: 0 },
  sendButtonText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.2 },
});
