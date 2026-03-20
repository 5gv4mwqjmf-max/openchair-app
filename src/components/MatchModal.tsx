/**
 * MatchModal — celebrates a mutual Flare match.
 *
 * Shown when both users have sent each other a Flare.
 * Offers a "Start Chatting" CTA that routes to the Inbox tab.
 */

import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Image } from 'expo-image';

interface MatchModalProps {
  visible:      boolean;
  targetName:   string;
  targetPhoto?: string;
  onClose:      () => void;
  /** Called when the user taps "Start Chatting" — parent should navigate to Inbox. */
  onGoToInbox:  () => void;
}

export function MatchModal({
  visible, targetName, targetPhoto, onClose, onGoToInbox,
}: MatchModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.card}>

          {/* Celebration header */}
          <Text style={styles.fireEmoji}>🔥🔥🔥</Text>
          <Text style={styles.title}>It's a Match!</Text>
          <Text style={styles.subtitle}>
            You and {targetName} both flared each other.{'\n'}Start chatting before you lose each other on the mountain!
          </Text>

          {/* Target photo or initial */}
          {targetPhoto ? (
            <Image
              source={{ uri: targetPhoto }}
              style={styles.avatar}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Text style={styles.avatarInitial}>{targetName[0] ?? '?'}</Text>
            </View>
          )}

          {/* CTAs */}
          <TouchableOpacity
            style={styles.chatButton}
            onPress={onGoToInbox}
            activeOpacity={0.85}
          >
            <Text style={styles.chatButtonText}>Start Chatting  💬</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dismissButton}
            onPress={onClose}
            activeOpacity={0.7}
          >
            <Text style={styles.dismissText}>Maybe later</Text>
          </TouchableOpacity>

        </View>
      </View>
    </Modal>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 28,
    paddingVertical: 36,
    alignItems: 'center',
    width: '100%',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 10,
  },

  fireEmoji: {
    fontSize: 36,
    letterSpacing: 4,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#2D3436',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 15,
    color: '#636E72',
    textAlign: 'center',
    lineHeight: 22,
  },

  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginTop: 8,
    marginBottom: 4,
    borderWidth: 3,
    borderColor: '#F4A896',
  },
  avatarPlaceholder: {
    backgroundColor: '#EDF0F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 40,
    color: '#B2BEC3',
  },

  chatButton: {
    width: '100%',
    backgroundColor: '#F4A896',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#F4A896',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 3,
  },
  chatButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },

  dismissButton: {
    paddingVertical: 8,
  },
  dismissText: {
    fontSize: 14,
    color: '#B2BEC3',
  },
});
