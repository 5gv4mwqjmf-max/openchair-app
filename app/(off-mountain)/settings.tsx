import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signOut } from 'firebase/auth';
import { auth } from '@/src/config/firebase';
import { useProfile } from '@/src/context/ProfileContext';
import { deleteAccount, describeDeleteError } from '@/src/utils/deleteAccount';

export default function SettingsScreen() {
  const { userProfile } = useProfile();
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
