import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Switch, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signOut } from 'firebase/auth';
import { auth, db } from '@/src/config/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useProfile } from '@/src/context/ProfileContext';
import { deleteAccount, describeDeleteError } from '@/src/utils/deleteAccount';
import { useSkiStats } from '@/src/context/SkiStatsContext';

export default function SettingsScreen() {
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
    if (!auth.currentUser) return;
    setDeleting(true);

    try {
      // Server-side purge: profile, photos, sessions, flares, chats, blocks,
      // reports, then the Auth account. Clients are denied all of these writes
      // by firestore.rules, so this cannot be done locally.
      await deleteAccount();
      // Auth state change makes RootRedirect return to the welcome screen.
    } catch (e: unknown) {
      setDeleting(false);
      if (__DEV__) console.warn('[Settings] account deletion failed:', e);
      Alert.alert('Error', describeDeleteError(e));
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

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>

        <Text style={styles.heading}>Settings</Text>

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
