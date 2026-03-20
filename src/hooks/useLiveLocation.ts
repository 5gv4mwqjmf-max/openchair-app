/**
 * useLiveLocation
 *
 * Manages mutual location sharing between two matched users via Firebase
 * Realtime Database. GPS is polled only when sharing is active.
 *
 * Data path: liveLocations/{chatId}/{userId}
 * Status path: liveLocations/{chatId}/sharingStatus/{uid}
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { ref, set, remove, onValue, off, DataSnapshot } from 'firebase/database';
import * as Location from 'expo-location';
import { rtdb } from '@/src/config/firebase';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LivePosition {
  latitude:     number;
  longitude:    number;
  altitude:     number;
  heading:      number;
  speed:        number;
  snappedTo:    string;
  locationType: string;
  timestamp:    number;
}

export interface UseLiveLocationReturn {
  mySharing:     boolean;
  otherSharing:  boolean;
  myPosition:    LivePosition | null;
  otherPosition: LivePosition | null;
  enableSharing:  () => Promise<void>;
  disableSharing: () => Promise<void>;
}

// ─── Crystal Mountain known POIs ─────────────────────────────────────────────
// Approximate coordinates for snapping. Trail overlay comes in a later phase.

interface POI {
  name:         string;
  locationType: string;
  lat:          number;
  lng:          number;
  radiusMeters: number;
}

const CRYSTAL_POIS: POI[] = [
  { name: 'Summit House',        locationType: 'lodge', lat: 46.9284, lng: -121.4750, radiusMeters: 80 },
  { name: 'Base Lodge',          locationType: 'lodge', lat: 46.9237, lng: -121.5012, radiusMeters: 100 },
  { name: 'Bullwheel Bar',       locationType: 'lodge', lat: 46.9295, lng: -121.4898, radiusMeters: 60 },
  { name: 'Chinook Pass Grill',  locationType: 'lodge', lat: 46.9301, lng: -121.4912, radiusMeters: 60 },
];

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function snapPosition(lat: number, lng: number): { snappedTo: string; locationType: string } {
  for (const poi of CRYSTAL_POIS) {
    if (haversineMeters(lat, lng, poi.lat, poi.lng) <= poi.radiusMeters) {
      return { snappedTo: poi.name, locationType: poi.locationType };
    }
  }
  return { snappedTo: 'On the mountain', locationType: 'other' };
}

// ─── Adaptive polling interval ────────────────────────────────────────────────

function getPollingInterval(speed: number, stationarySeconds: number): number {
  if (speed > 3)              return 10_000; // Skiing / riding
  if (stationarySeconds > 120) return 60_000; // Stationary at lodge etc.
  return 20_000;                               // Walking / slow on lift
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useLiveLocation(
  chatId:     string,
  currentUid: string,
  otherUid:   string,
): UseLiveLocationReturn {
  const [mySharing,     setMySharing]     = useState(false);
  const [otherSharing,  setOtherSharing]  = useState(false);
  const [myPosition,    setMyPosition]    = useState<LivePosition | null>(null);
  const [otherPosition, setOtherPosition] = useState<LivePosition | null>(null);

  // Refs to avoid stale closures in cleanup
  const pollingTimerRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mySharingRef      = useRef(false);
  const stationarySecRef  = useRef(0);
  const lastSpeedRef      = useRef(0);

  // ── Listen: my sharing status ─────────────────────────────────────────────

  useEffect(() => {
    const myStatusRef = ref(rtdb, `liveLocations/${chatId}/sharingStatus/${currentUid}`);
    const handler = (snap: DataSnapshot) => setMySharing(snap.val() === true);
    onValue(myStatusRef, handler);
    return () => off(myStatusRef, 'value', handler);
  }, [chatId, currentUid]);

  // ── Listen: other user's sharing status ──────────────────────────────────

  useEffect(() => {
    const otherStatusRef = ref(rtdb, `liveLocations/${chatId}/sharingStatus/${otherUid}`);
    const handler = (snap: DataSnapshot) => setOtherSharing(snap.val() === true);
    onValue(otherStatusRef, handler);
    return () => off(otherStatusRef, 'value', handler);
  }, [chatId, otherUid]);

  // ── Listen: other user's position ─────────────────────────────────────────

  useEffect(() => {
    const otherPosRef = ref(rtdb, `liveLocations/${chatId}/${otherUid}`);
    const handler = (snap: DataSnapshot) => {
      const data = snap.val() as LivePosition | null;
      setOtherPosition(data);
    };
    onValue(otherPosRef, handler);
    return () => off(otherPosRef, 'value', handler);
  }, [chatId, otherUid]);

  // ── GPS polling ───────────────────────────────────────────────────────────

  const scheduleNextPoll = useCallback(
    (interval: number, pollFn: () => Promise<void>) => {
      pollingTimerRef.current = setTimeout(async () => {
        if (!mySharingRef.current) return;
        await pollFn();
      }, interval);
    },
    [],
  );

  const stopPolling = useCallback(() => {
    if (pollingTimerRef.current !== null) {
      clearTimeout(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
  }, []);

  const startPolling = useCallback(async () => {
    const poll = async () => {
      if (!mySharingRef.current) return;

      try {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const { latitude, longitude, altitude, heading, speed } = loc.coords;
        const safeSpeed = speed ?? 0;

        // Track stationary time for adaptive interval
        if (safeSpeed < 0.5) {
          stationarySecRef.current += lastSpeedRef.current < 0.5 ? 10 : 0;
        } else {
          stationarySecRef.current = 0;
        }
        lastSpeedRef.current = safeSpeed;

        const { snappedTo, locationType } = snapPosition(latitude, longitude);
        const position: LivePosition = {
          latitude,
          longitude,
          altitude:     altitude  ?? 0,
          heading:      heading   ?? 0,
          speed:        safeSpeed,
          snappedTo,
          locationType,
          timestamp: Date.now(),
        };

        setMyPosition(position);
        // Overwrite — never append
        await set(ref(rtdb, `liveLocations/${chatId}/${currentUid}`), position);

        const interval = getPollingInterval(safeSpeed, stationarySecRef.current);
        scheduleNextPoll(interval, poll);
      } catch (err) {
        if (__DEV__) console.error('[LiveLocation] GPS poll error:', err);
        // Back off and retry
        scheduleNextPoll(15_000, poll);
      }
    };

    await poll();
  }, [chatId, currentUid, scheduleNextPoll]);

  // ── Public API ────────────────────────────────────────────────────────────

  const enableSharing = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Location permission denied');
    }
    mySharingRef.current = true;
    stationarySecRef.current = 0;
    await set(ref(rtdb, `liveLocations/${chatId}/sharingStatus/${currentUid}`), true);
    await startPolling();
  }, [chatId, currentUid, startPolling]);

  const disableSharing = useCallback(async () => {
    mySharingRef.current = false;
    stopPolling();
    setMyPosition(null);
    // Delete position node and mark status false
    await Promise.all([
      remove(ref(rtdb, `liveLocations/${chatId}/${currentUid}`)),
      set(ref(rtdb, `liveLocations/${chatId}/sharingStatus/${currentUid}`), false),
    ]);
  }, [chatId, currentUid, stopPolling]);

  // ── Cleanup on unmount ────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      stopPolling();
      if (mySharingRef.current) {
        // Best-effort fire-and-forget on unmount
        remove(ref(rtdb, `liveLocations/${chatId}/${currentUid}`)).catch(() => {});
        set(ref(rtdb, `liveLocations/${chatId}/sharingStatus/${currentUid}`), false).catch(() => {});
      }
    };
  }, [chatId, currentUid, stopPolling]);

  return {
    mySharing,
    otherSharing,
    myPosition,
    otherPosition,
    enableSharing,
    disableSharing,
  };
}
