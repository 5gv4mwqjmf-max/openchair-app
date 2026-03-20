import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Switch, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signOut, deleteUser } from 'firebase/auth';
import { auth, db, storage } from '@/src/config/firebase';
import {
  doc, updateDoc, deleteDoc, collection, query, where, getDocs, writeBatch,
} from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import { useLocation } from '@/src/context/LocationContext';
import { useProfile } from '@/src/context/ProfileContext';
import { useSkiStats } from '@/src/context/SkiStatsContext';
import { seedTestUsers } from '@/src/utils/seedTestUsers';

export default function SettingsScreen() {
  // TODO: REMOVE BEFORE PRODUCTION — dev-only controls
  const { simulateAtResort, setSimulateAtResort } = useLocation();
  const [seeding, setSeeding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { userProfile } = useProfile();
  const {
    isTracking, trackingEnabled, trackingPaused,
    pauseTracking, resumeTracking, enableTracking,
  } = useSkiStats();
  const showOnProfile = userProfile?.seasonStats?.showOnProfile ?? false;

  function handleDeleteAccount() {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your profile, photos, and all data. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete My Account',
          style: 'destructive',
          onPress: confirmDeleteAccount,
        },
      ],
    );
  }

  function confirmDeleteAccount() {
    Alert.alert(
      'Are you absolutely sure?',
      'Your account cannot be recovered after deletion.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, delete everything',
          style: 'destructive',
          onPress: executeDeleteAccount,
        },
      ],
    );
  }

  async function executeDeleteAccount() {
    const user = auth.currentUser;
    if (!user) return;
    const uid = user.uid;
    setDeleting(true);

    try {
      // 1. Delete profile photos from Storage
      const photos: string[] = userProfile?.photos ?? [];
      await Promise.allSettled(
        photos.map((url) => {
          try {
            const path = decodeURIComponent(url.split('/o/')[1]?.split('?')[0] ?? '');
            if (!path) return Promise.resolve();
            return deleteObject(ref(storage, path));
          } catch {
            return Promise.resolve();
          }
        }),
      );

      // 2. Delete blocks created by this user
      const blocksSnap = await getDocs(
        query(collection(db, 'blocks'), where('blockerUserId', '==', uid)),
      );
      const batch = writeBatch(db);
      blocksSnap.docs.forEach((d) => batch.delete(d.ref));

      // 3. Delete user Firestore document
      batch.delete(doc(db, 'users', uid));
      await batch.commit();

      // 4. Delete Firebase Auth account (must be last — loses access after this)
      await deleteUser(user);
      // RootRedirect will navigate to WelcomeScreen on auth state change
    } catch (e: unknown) {
      setDeleting(false);
      const msg = e instanceof Error ? e.message : 'Unknown error';
      if (msg.includes('requires-recent-login')) {
        Alert.alert(
          'Re-authentication Required',
          'For security, please sign out and sign back in before deleting your account.',
        );
      } else {
        Alert.alert('Error', 'Could not delete account. Please try again.');
      }
    }
  }

  async function handleToggleShowOnProfile(value: boolean) {
    const uid = userProfile?.id;
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), {
      'seasonStats.showOnProfile': value,
    }).catch((e) => { if (__DEV__) console.warn('[Settings] Failed to update showOnProfile:', e); });
  }

  async function handleSignOut() {
    Alert.alert('Sign Out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await signOut(auth);
          // RootRedirect handles navigation back to WelcomeScreen
        },
      },
    ]);
  }

  // TODO: REMOVE BEFORE PRODUCTION
  async function handleSeedUsers() {
    setSeeding(true);
    try {
      await seedTestUsers();
      Alert.alert('Done', '12 test users seeded. The Grid will update automatically.');
    } catch {
      Alert.alert('Error', 'Failed to seed users. Check your Firestore connection.');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>

        <Text style={styles.heading}>Settings</Text>
        <Text style={styles.sub}>On-Mountain</Text>

        {/* ── Ski Tracking ────────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Ski Tracking</Text>

          {/* Battery / active indicator */}
          {isTracking && (
            <View style={styles.batteryRow}>
              <View style={styles.activePulseDot} />
              <Text style={styles.batteryText}>Tracking is active — using background GPS</Text>
            </View>
          )}

          {/* Enable tracking (user declined initial prompt) */}
          {!trackingEnabled && (
            <TouchableOpacity
              style={styles.settingRow}
              onPress={enableTracking}
              activeOpacity={0.8}
            >
              <View style={styles.settingInfo}>
                <Text style={styles.settingTitle}>Enable Ski Stats</Text>
                <Text style={styles.settingDesc}>
                  Automatically track speed, vertical, and runs
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {/* Pause / Resume (when tracking is enabled) */}
          {trackingEnabled && (
            <TouchableOpacity
              style={[styles.settingRow, trackingPaused && styles.settingRowPaused]}
              onPress={trackingPaused ? resumeTracking : pauseTracking}
              activeOpacity={0.8}
            >
              <View style={styles.settingInfo}>
                <Text style={styles.settingTitle}>
                  {trackingPaused ? 'Resume Tracking' : 'Pause Tracking'}
                </Text>
                <Text style={styles.settingDesc}>
                  {trackingPaused
                    ? 'Tracking is paused — tap to resume'
                    : 'Pause for lunch or a break'}
                </Text>
              </View>
              {isTracking && !trackingPaused && <View style={styles.activeDot} />}
            </TouchableOpacity>
          )}

          {/* Show stats on profile */}
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Show Stats on Profile</Text>
              <Text style={styles.settingDesc}>Let others see your season stats</Text>
            </View>
            <Switch
              value={showOnProfile}
              onValueChange={handleToggleShowOnProfile}
              trackColor={{ false: '#DDE1E4', true: '#7EB6D9' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* ── TODO: REMOVE BEFORE PRODUCTION — Dev Tools ─────────────── */}
        <View style={styles.devSection}>
          <Text style={styles.devSectionLabel}>⚠️ Dev Tools — Remove Before Production</Text>

          {/* Simulate off-mountain (disable simulation) */}
          <TouchableOpacity
            style={[styles.devButton, !simulateAtResort && styles.devButtonActive]}
            onPress={() => setSimulateAtResort(false)}
            disabled={!simulateAtResort}
          >
            <Text style={[styles.devButtonText, !simulateAtResort && styles.devButtonTextActive]}>
              {simulateAtResort ? 'Go Back Off-Mountain' : '✓ Using Real GPS'}
            </Text>
          </TouchableOpacity>

          {/* Seed test users */}
          <TouchableOpacity
            style={[styles.devButton, seeding && styles.devButtonDisabled]}
            onPress={handleSeedUsers}
            disabled={seeding}
          >
            {seeding
              ? <ActivityIndicator color="#636E72" size="small" />
              : <Text style={styles.devButtonText}>Seed Test Users (12)</Text>}
          </TouchableOpacity>
        </View>

        {/* Legal links */}
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => Linking.openURL('https://openchair.app/privacy')}>
            <Text style={styles.legalLink}>Privacy Policy</Text>
          </TouchableOpacity>
          <Text style={styles.legalDivider}>·</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://openchair.app/terms')}>
            <Text style={styles.legalLink}>Terms of Service</Text>
          </TouchableOpacity>
        </View>

        {/* Sign out */}
        <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        {/* Delete account */}
        <TouchableOpacity
          style={[styles.deleteButton, deleting && styles.deleteButtonDisabled]}
          onPress={handleDeleteAccount}
          disabled={deleting}
        >
          {deleting
            ? <ActivityIndicator color="#B71C1C" size="small" />
            : <Text style={styles.deleteText}>Delete Account</Text>}
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  scroll: {
    padding: 24,
    gap: 16,
    alignItems: 'flex-start',
  },
  heading: { fontSize: 26, fontWeight: '700', color: '#2D3436', letterSpacing: -0.3 },
  sub:     { fontSize: 15, color: '#636E72' },

  // Dev section
  devSection: {
    width: '100%',
    marginTop: 8,
    backgroundColor: '#FFF8E1',
    borderRadius: 14,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FFE082',
  },
  devSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F57F17',
    marginBottom: 4,
  },
  devButton: {
    backgroundColor: '#F5F5F5',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  devButtonActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#81C9A3',
  },
  devButtonDisabled: { opacity: 0.5 },
  devButtonText: {
    fontSize: 14,
    color: '#636E72',
    fontWeight: '500',
  },
  devButtonTextActive: {
    color: '#2E7D32',
    fontWeight: '600',
  },

  // Ski tracking section
  section: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#636E72',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EDF0F2',
  },
  settingRowActive: {
    backgroundColor: '#F0FAF5',
  },
  settingRowPaused: {
    backgroundColor: '#FFF8E1',
  },
  batteryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: '#F0FAF5',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EDF0F2',
  },
  activePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#81C9A3',
  },
  batteryText: {
    fontSize: 12,
    color: '#2E7D32',
    fontWeight: '500',
  },
  settingInfo: {
    flex: 1,
    marginRight: 12,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2D3436',
    marginBottom: 2,
  },
  settingDesc: {
    fontSize: 13,
    color: '#B2BEC3',
  },
  activeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#81C9A3',
  },

  signOutButton: {
    marginTop: 8,
    width: '100%',
    paddingVertical: 14,
    backgroundColor: '#E57373',
    borderRadius: 14,
    alignItems: 'center',
  },
  signOutText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  deleteButton: {
    width: '100%',
    paddingVertical: 14,
    backgroundColor: 'transparent',
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#EF9A9A',
  },
  deleteButtonDisabled: { opacity: 0.5 },
  deleteText: { fontSize: 15, fontWeight: '600', color: '#C62828' },

  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  legalLink: { fontSize: 13, color: '#7EB6D9', fontWeight: '500' },
  legalDivider: { fontSize: 13, color: '#B2BEC3' },
});
