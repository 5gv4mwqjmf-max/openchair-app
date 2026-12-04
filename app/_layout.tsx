import { useEffect } from 'react';
import { useRouter, useSegments, Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

// Background location task — must be imported at module scope before any renders
import '@/src/tasks/skiTrackingTask';

import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { ProfileProvider, useProfile } from '@/src/context/ProfileContext';
import { LocationProvider, useLocation } from '@/src/context/LocationContext';
import { AppProvider } from '@/src/context/AppContext';
import { SkiStatsProvider } from '@/src/context/SkiStatsContext';

function RootRedirect() {
  const { authState } = useAuth();
  const { userProfile } = useProfile();
  const { locationState } = useLocation();
  const segments = useSegments();
  const router = useRouter();

  // Navigation decision — runs whenever auth/profile/location state changes
  useEffect(() => {
    if (authState === undefined) return;            // Firebase auth still resolving
    if (authState && userProfile === undefined) return; // Firestore profile still loading

    const inAuth = segments[0] === '(auth)';
    const inOffMountain = segments[0] === '(off-mountain)';
    const inOnMountain = segments[0] === '(on-mountain)';
    // Typed routes narrow `segments` to a single-element tuple; the runtime
    // value is a string[] (group, screen).
    const screenSegment = (segments as string[])[1];

    if (!authState) {
      if (!inAuth) router.replace('/(auth)/welcome');
    } else if (!userProfile) {
      if (!(inAuth && screenSegment === 'create-profile')) {
        router.replace('/(auth)/create-profile');
      }
    } else if (locationState === 'checking') {
      // Keep waiting — don't redirect until we know location
    } else if (locationState === 'at-resort') {
      if (!inOnMountain) router.replace('/(on-mountain)/grid');
    } else {
      // off-mountain or permission-denied → same experience
      if (!inOffMountain) router.replace('/(off-mountain)/upcoming');
    }
  }, [authState, userProfile, locationState]);

  return <Slot />;
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <ProfileProvider>
        <LocationProvider>
          <SkiStatsProvider>
            <AppProvider>
              <RootRedirect />
              <StatusBar style="dark" />
            </AppProvider>
          </SkiStatsProvider>
        </LocationProvider>
      </ProfileProvider>
    </AuthProvider>
  );
}
