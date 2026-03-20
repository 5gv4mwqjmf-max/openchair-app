import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import * as Location from 'expo-location';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from './AuthContext';

// Crystal Mountain, WA bounding box
const BOUNDS = {
  north: 46.9400,
  south: 46.9200,
  east: -121.4600,
  west: -121.5000,
};

const CHECK_INTERVAL_MS  = 60_000;        // Re-check GPS every 60 seconds
const WRITE_THROTTLE_MS  = 5 * 60_000;   // Write isAtResort to Firestore at most once per 5 min

function isInsideBounds(lat: number, lng: number): boolean {
  return (
    lat >= BOUNDS.south &&
    lat <= BOUNDS.north &&
    lng >= BOUNDS.west &&
    lng <= BOUNDS.east
  );
}

export type LocationState = 'checking' | 'at-resort' | 'off-mountain' | 'permission-denied';

interface LocationContextValue {
  locationState: LocationState;
  // TODO: REMOVE BEFORE PRODUCTION — dev-only simulation toggle
  simulateAtResort: boolean;
  setSimulateAtResort: (value: boolean) => void;
}

const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const { authState } = useAuth();
  const [gpsState, setGpsState]           = useState<LocationState>('checking');
  // TODO: REMOVE BEFORE PRODUCTION — dev-only flag
  const [simulateAtResort, setSimulateAtResort] = useState(false);
  const lastWriteRef  = useRef<number>(0);
  const intervalRef   = useRef<ReturnType<typeof setInterval> | null>(null);

  // Simulation overrides GPS. Also writes isAtResort to Firestore so security rules allow
  // flare creation during dev testing. TODO: REMOVE Firestore write before production.
  const locationState: LocationState = simulateAtResort ? 'at-resort' : gpsState;

  async function checkLocation() {
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsState('permission-denied');
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      // Coordinates live only in memory — never written to Firestore
      const { latitude, longitude } = position.coords;
      const atResort = isInsideBounds(latitude, longitude);
      setGpsState(atResort ? 'at-resort' : 'off-mountain');

      // Throttled Firestore write: update isAtResort at most once per 5 minutes
      // Never writes when in simulation mode — simulation is dev-only and local-only
      if (authState && !simulateAtResort) {
        const now = Date.now();
        if (now - lastWriteRef.current >= WRITE_THROTTLE_MS) {
          lastWriteRef.current = now;
          await updateDoc(doc(db, 'users', authState.uid), {
            isAtResort: atResort,
            lastSeenAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // GPS failure → default to off-mountain. Never assume the user is at the resort.
      setGpsState((prev) => (prev === 'checking' ? 'off-mountain' : prev));
    }
  }

  async function requestAndCheck() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setGpsState('permission-denied');
      return;
    }
    await checkLocation();
  }

  // TODO: REMOVE BEFORE PRODUCTION — write isAtResort to Firestore when simulation toggles
  // so the security rules (which check isAtResort server-side) allow flare creation in dev.
  useEffect(() => {
    if (!authState?.uid) return;
    updateDoc(doc(db, 'users', authState.uid), {
      isAtResort: simulateAtResort,
      lastSeenAt: serverTimestamp(),
    }).catch((err) => { if (__DEV__) console.warn('simulateAtResort Firestore write failed:', err); });
  }, [simulateAtResort, authState?.uid]);

  useEffect(() => {
    if (!authState) {
      // Not signed in — no location needed, treat as off-mountain
      setGpsState('off-mountain');
      return;
    }

    setGpsState('checking');
    requestAndCheck();
    intervalRef.current = setInterval(checkLocation, CHECK_INTERVAL_MS);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [authState?.uid]);

  return (
    <LocationContext.Provider value={{ locationState, simulateAtResort, setSimulateAtResort }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside LocationProvider');
  return ctx;
}
