import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import * as Location from 'expo-location';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from './AuthContext';
import { detectResort } from '@/src/data/resorts';

const CHECK_INTERVAL_MS = 60_000;       // Re-check GPS every 60 seconds
const WRITE_THROTTLE_MS = 5 * 60_000;  // Write isAtResort to Firestore at most once per 5 min

export type LocationState = 'checking' | 'at-resort' | 'off-mountain' | 'permission-denied';

interface LocationContextValue {
  locationState: LocationState;
  /** ID of the resort the user is currently at, or null if off-mountain. */
  currentResortId: string | null;
}

const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const { authState } = useAuth();
  const [locationState, setLocationState] = useState<LocationState>('checking');
  const [currentResortId, setCurrentResortId] = useState<string | null>(null);
  const lastWriteRef = useRef<number>(0);
  const intervalRef  = useRef<ReturnType<typeof setInterval> | null>(null);

  async function checkLocation() {
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationState('permission-denied');
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      // Coordinates live only in memory — never written to Firestore
      const { latitude, longitude } = position.coords;
      const resort = detectResort(latitude, longitude);

      setLocationState(resort ? 'at-resort' : 'off-mountain');
      setCurrentResortId(resort?.id ?? null);

      // Throttled Firestore write: update isAtResort at most once per 5 min.
      // resortId is the user's home/last resort and is deliberately NOT cleared
      // when they leave — the Upcoming board queries on it, so nulling it out
      // made every returning user disappear from the planning board.
      if (authState) {
        const now = Date.now();
        if (now - lastWriteRef.current >= WRITE_THROTTLE_MS) {
          lastWriteRef.current = now;
          await updateDoc(doc(db, 'users', authState.uid), {
            isAtResort: !!resort,
            ...(resort ? { resortId: resort.id } : {}),
            lastSeenAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // GPS failure → default to off-mountain. Never assume the user is at the resort.
      setLocationState((prev) => (prev === 'checking' ? 'off-mountain' : prev));
    }
  }

  async function requestAndCheck() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setLocationState('permission-denied');
      return;
    }
    await checkLocation();
  }

  useEffect(() => {
    if (!authState) {
      // Not signed in — no location needed, treat as off-mountain
      setLocationState('off-mountain');
      return;
    }

    setLocationState('checking');
    requestAndCheck();
    intervalRef.current = setInterval(checkLocation, CHECK_INTERVAL_MS);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [authState?.uid]);

  return (
    <LocationContext.Provider value={{ locationState, currentResortId }}>
      {children}
    </LocationContext.Provider>
  );
}

export function useLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside LocationProvider');
  return ctx;
}
