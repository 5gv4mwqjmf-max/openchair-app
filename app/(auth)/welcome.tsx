import { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Alert, TouchableOpacity } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { OAuthProvider, signInWithCredential, signInAnonymously } from 'firebase/auth';
import { auth } from '@/src/config/firebase';

export default function WelcomeScreen() {
  const [loading, setLoading] = useState(false);

  // TODO: REMOVE BEFORE PRODUCTION — dev-only anonymous auth for simulator testing
  async function handleDevSignIn() {
    setLoading(true);
    try {
      await signInAnonymously(auth);
    } catch (error) {
      Alert.alert('Dev sign in failed', 'Could not sign in anonymously.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAppleSignIn() {
    setLoading(true);
    try {
      const appleCredential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      const provider = new OAuthProvider('apple.com');
      const firebaseCredential = provider.credential({
        idToken: appleCredential.identityToken!,
      });

      await signInWithCredential(auth, firebaseCredential);
      // onAuthStateChanged in AuthContext picks up the new user →
      // RootRedirect handles navigation automatically
    } catch (error: any) {
      if (error?.code !== 'ERR_REQUEST_CANCELED') {
        Alert.alert('Sign in failed', 'Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.logo}>⛷</Text>
        <Text style={styles.title}>OpenChair</Text>
        <Text style={styles.subtitle}>
          Find your ski partner{'\n'}at Crystal Mountain
        </Text>
      </View>

      <View style={styles.footer}>
        {loading ? (
          <ActivityIndicator size="large" color="#7EB6D9" />
        ) : (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={14}
            style={styles.appleButton}
            onPress={handleAppleSignIn}
          />
        )}
        {/* TODO: REMOVE BEFORE PRODUCTION — dev-only button for simulator testing */}
        <TouchableOpacity onPress={handleDevSignIn} style={styles.devButton}>
          <Text style={styles.devButtonText}>Dev Sign In (Testing Only)</Text>
        </TouchableOpacity>

        <Text style={styles.disclaimer}>
          By signing in you agree to our Terms of Service
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingTop: 120,
    paddingBottom: 56,
  },
  hero: {
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    fontSize: 64,
    marginBottom: 8,
  },
  title: {
    fontSize: 48,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 18,
    color: '#636E72',
    textAlign: 'center',
    lineHeight: 28,
  },
  footer: {
    gap: 16,
    alignItems: 'center',
  },
  appleButton: {
    width: '100%',
    height: 52,
  },
  disclaimer: {
    fontSize: 12,
    color: '#636E72',
    textAlign: 'center',
  },
  devButton: {
    paddingVertical: 8,
  },
  devButtonText: {
    fontSize: 13,
    color: '#B2BEC3',
    textAlign: 'center',
  },
});
