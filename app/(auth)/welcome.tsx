import { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Alert, TouchableOpacity, Linking } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { OAuthProvider, signInWithCredential, signInAnonymously } from 'firebase/auth';
import { auth } from '@/src/config/firebase';

export default function WelcomeScreen() {
  const [loading, setLoading] = useState(false);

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
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code !== 'ERR_REQUEST_CANCELED') {
        Alert.alert('Sign in failed', 'Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleDevSignIn() {
    setLoading(true);
    try {
      await signInAnonymously(auth);
    } catch {
      Alert.alert('Sign in failed', 'Could not sign in anonymously.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.logo}>🚡</Text>
        <Text style={styles.title}>OpenChair</Text>
        <Text style={styles.subtitle}>
          Meet skiers & riders{'\n'}at Crystal Mountain and Stevens Pass
        </Text>
      </View>

      <View style={styles.footer}>
        {loading ? (
          <ActivityIndicator size="large" color="#7EB6D9" />
        ) : (
          <>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={14}
              style={styles.appleButton}
              onPress={handleAppleSignIn}
            />
            {__DEV__ && (
              <TouchableOpacity style={styles.devButton} onPress={handleDevSignIn}>
                <Text style={styles.devButtonText}>Dev: Sign in anonymously</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        <Text style={styles.disclaimer}>
          By signing in you agree to our{' '}
          <Text
            style={styles.disclaimerLink}
            onPress={() => Linking.openURL('https://openchair.app/terms')}
          >
            Terms of Service
          </Text>
          {' '}and{' '}
          <Text
            style={styles.disclaimerLink}
            onPress={() => Linking.openURL('https://openchair.app/privacy')}
          >
            Privacy Policy
          </Text>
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
  devButton: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#DDE1E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  devButtonText: {
    fontSize: 14,
    color: '#636E72',
    fontWeight: '500',
  },
  disclaimer: {
    fontSize: 12,
    color: '#B2BEC3',
    textAlign: 'center',
    lineHeight: 18,
  },
  disclaimerLink: {
    color: '#7EB6D9',
    fontWeight: '500',
  },
});
