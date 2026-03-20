import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from '@/src/context/AuthContext';
import { UserProfile } from '@/src/context/ProfileContext';
import { SnowStatBadge } from './SnowStatBadge';
import { ProfileStatsBar } from './ProfileStatsBar';

interface ProfilePreviewModalProps {
  profile: UserProfile;
  visible: boolean;
  onClose: () => void;
  /** When true, shows the Flare button (on-mountain only) */
  showFlareButton?: boolean;
  onSendFlare?: () => void;
}

const REPORT_REASONS = ['Fake / spam', 'Inappropriate photos', 'Harassment', 'Underage', 'Other'];

export function ProfilePreviewModal({
  profile,
  visible,
  onClose,
  showFlareButton = false,
  onSendFlare,
}: ProfilePreviewModalProps) {
  const { authState } = useAuth();

  function handleMoreOptions() {
    Alert.alert(profile.displayName, undefined, [
      {
        text: 'Report User',
        onPress: showReportOptions,
      },
      {
        text: 'Block User',
        style: 'destructive',
        onPress: confirmBlock,
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function showReportOptions() {
    Alert.alert('Report User', 'Why are you reporting this profile?', [
      ...REPORT_REASONS.map((reason) => ({
        text: reason,
        onPress: () => submitReport(reason),
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  function confirmBlock() {
    Alert.alert(
      `Block ${profile.displayName}?`,
      'They won\'t be able to see your profile or send you Flares. They won\'t be notified.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: submitBlock },
      ],
    );
  }

  async function submitBlock() {
    const myUid = authState?.uid;
    if (!myUid) return;
    try {
      await addDoc(collection(db, 'blocks'), {
        blockerUserId: myUid,
        blockedUserId: profile.id,
        createdAt: serverTimestamp(),
      });
      onClose();
    } catch {
      Alert.alert('Error', 'Could not block this user. Please try again.');
    }
  }

  async function submitReport(reason: string) {
    const myUid = authState?.uid;
    if (!myUid) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterUserId: myUid,
        reportedUserId: profile.id,
        reason,
        createdAt: serverTimestamp(),
        status: 'pending',
      });
      Alert.alert('Report Sent', 'Thank you. Our team will review this report.');
    } catch {
      Alert.alert('Error', 'Could not submit the report. Please try again.');
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container}>

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerHandle} />
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={handleMoreOptions} style={styles.moreButton}>
              <Text style={styles.moreText}>⋯</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

          {/* Primary photo */}
          {profile.photos?.[0] ? (
            <Image
              source={{ uri: profile.photos[0] }}
              style={styles.primaryPhoto}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <View style={[styles.primaryPhoto, styles.photoPlaceholder]}>
              <Text style={styles.photoPlaceholderInitial}>
                {profile.displayName?.[0] ?? '?'}
              </Text>
            </View>
          )}

          {/* Additional photos */}
          {profile.photos?.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.additionalPhotosRow}
            >
              {profile.photos.slice(1).map((uri, i) => (
                <Image
                  key={i}
                  source={{ uri }}
                  style={styles.additionalPhoto}
                  contentFit="cover"
                  transition={200}
                />
              ))}
            </ScrollView>
          )}

          {/* Name & Age */}
          <View style={styles.nameSection}>
            <Text style={styles.nameText}>
              {profile.displayName}, {profile.age}
            </Text>
          </View>

          {/* Snow Stats */}
          <View style={styles.statsSection}>
            <Text style={styles.statsTitle}>Snow Stats</Text>
            <View style={styles.badgeRow}>
              <SnowStatBadge type="sport"      value={profile.sport} />
              <SnowStatBadge type="stance"     value={profile.stance} />
              <SnowStatBadge type="vibe"       value={profile.vibe} />
              <SnowStatBadge type="level"      value={profile.level} />
              <SnowStatBadge type="lookingFor" value={profile.lookingFor} />
            </View>
          </View>

          {/* Season stats — only when user has opted in */}
          {profile.seasonStats?.showOnProfile && (
            <View style={styles.statsBarWrapper}>
              <ProfileStatsBar stats={profile.seasonStats} />
            </View>
          )}

          {/* Off-mountain lock indicator */}
          {!showFlareButton && (
            <View style={styles.lockBanner}>
              <Text style={styles.lockText}>
                🔒  Get to Crystal Mountain to send a Flare
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Flare button — on-mountain only */}
        {showFlareButton && (
          <View style={styles.flareFooter}>
            <TouchableOpacity style={styles.flareButton} onPress={onSendFlare}>
              <Text style={styles.flareButtonText}>🔥  Send a Flare</Text>
            </TouchableOpacity>
          </View>
        )}

      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    alignItems: 'center',
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  headerHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DDE1E4',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  moreButton: {
    padding: 4,
  },
  moreText: {
    fontSize: 22,
    color: '#B2BEC3',
    letterSpacing: 2,
  },
  closeButton: {},
  closeText: {
    fontSize: 16,
    color: '#7EB6D9',
    fontWeight: '600',
  },
  scroll: {
    paddingBottom: 32,
  },

  // Photos
  primaryPhoto: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  photoPlaceholder: {
    backgroundColor: '#EDF0F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPlaceholderInitial: {
    fontSize: 64,
    color: '#B2BEC3',
  },
  additionalPhotosRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  additionalPhoto: {
    width: 120,
    height: 160,
    borderRadius: 12,
  },

  // Name
  nameSection: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 4,
  },
  nameText: {
    fontSize: 26,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },

  // Stats
  statsSection: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  statsTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#636E72',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  // Season stats bar
  statsBarWrapper: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },

  // Lock banner
  lockBanner: {
    marginHorizontal: 20,
    marginTop: 28,
    backgroundColor: '#EDF5FB',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  lockText: {
    fontSize: 14,
    color: '#5A8FA8',
    textAlign: 'center',
  },

  // Flare footer
  flareFooter: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    paddingTop: 8,
  },
  flareButton: {
    backgroundColor: '#F4A896',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: '#F4A896',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 3,
  },
  flareButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
