import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signOut, deleteUser } from 'firebase/auth';
import { auth, db, storage } from '@/src/config/firebase';
import {
  doc, deleteDoc, collection, query, where, getDocs, writeBatch,
} from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import { useLocation } from '@/src/context/LocationContext';
import { useProfile } from '@/src/context/ProfileContext';
import { seedTestUsers } from '@/src/utils/seedTestUsers';

export default function SettingsScreen() {
  // TODO: REMOVE BEFORE PRODUCTION — dev-only controls
  const { simulateAtResort, setSimulateAtResort } = useLocation();
  const { userProfile } = useProfile();
  const [seeding, setSeeding] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
      'Type DELETE to confirm — your account cannot be recovered.',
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
      // Firebase requires recent auth for account deletion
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
      Alert.alert('Done', '12 test users seeded to Firestore. Simulate on-mountain to see the Grid.');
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
        <Text style={styles.sub}>Off-Mountain</Text>

        {/* ── TODO: REMOVE BEFORE PRODUCTION — Dev Tools ─────────────── */}
        <View style={styles.devSection}>
          <Text style={styles.devSectionLabel}>⚠️ Dev Tools — Remove Before Production</Text>

          {/* Simulate on-mountain toggle */}
          <TouchableOpacity
            style={[styles.devButton, simulateAtResort && styles.devButtonActive]}
            onPress={() => setSimulateAtResort(!simulateAtResort)}
          >
            <Text style={[styles.devButtonText, simulateAtResort && styles.devButtonTextActive]}>
              {simulateAtResort ? '✓ Simulating On-Mountain (tap to disable)' : 'Simulate On-Mountain'}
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
