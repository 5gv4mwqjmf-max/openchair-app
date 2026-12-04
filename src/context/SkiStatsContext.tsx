/**
 * SkiStatsContext — manages the full lifecycle of a ski tracking session.
 *
 * Auto-lifecycle:
 *   - Starts automatically when locationState → 'at-resort' (after user opts in)
 *   - Stops automatically when locationState → 'off-mountain', shows Daily Summary
 *   - First-time: shows a prompt asking for background location before auto-starting
 *   - User can pause/resume via Settings (for lunch breaks etc.)
 *
 * Responsibilities:
 *   - Request background location permission
 *   - Start / stop the expo-location background task
 *   - Subscribe to the Barometer for accurate altitude
 *   - Poll AsyncStorage every 5 s to consume GPS points from the background task
 *   - Run the activity-detection algorithm and track runs / lifts in memory
 *   - Batch-write completed runs to Firestore every 5 minutes
 *   - Write the final session summary when tracking stops
 *   - Expose live DayStats and the current ActivityState to the UI
 */

import {
  createContext, useContext, useState, useEffect, useRef,
  useCallback, ReactNode,
} from 'react';
import * as Location from 'expo-location';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Barometer } from 'expo-sensors';
import type { LocationObject } from 'expo-location';
import {
  collection, doc, setDoc, writeBatch,
  serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from './AuthContext';
import { useLocation } from './LocationContext';

import {
  SKI_TRACKING_TASK,
  GPS_BUFFER_KEY,
} from '@/src/tasks/skiTrackingTask';

import {
  GPSPoint,
  RunSegment,
  DayStats,
  ActivityState,
  EMPTY_DAY_STATS,
  detectActivityState,
  detectRunBoundary,
  isValidRun,
  isValidLiftRide,
  computeRunSegment,
  mergeRunIntoDayStats,
  verticalDeltaMeters,
  pressureDeltaToMeters,
  matchNearestRun,
  matchNearestLift,
  matchNearestLodge,
} from '@/src/utils/skiStatsAlgorithm';
import { CRYSTAL_MOUNTAIN } from '@/src/data/crystalMountain';
import { RESORT_TRAIL_DATA, RESORTS } from '@/src/data/resorts';
import { useProfile } from '@/src/context/ProfileContext';

/**
 * Fallback only — a real session always resolves its resort from
 * LocationContext at start time. Trail matching uses that resort's data, not
 * Crystal's.
 */
const DEFAULT_RESORT_ID  = RESORTS[0]?.id ?? 'crystal-mountain-wa';
const POLL_INTERVAL_MS   = 5_000;
const FIRESTORE_SYNC_MS  = 5 * 60_000;

const TRACKING_ENABLED_KEY = 'ski_tracking_enabled';
const TRACKING_PROMPT_KEY  = 'ski_tracking_prompt_shown';

// ─── Types ────────────────────────────────────────────────────────────────────

interface SkiStatsContextValue {
  isTracking: boolean;
  trackingEnabled: boolean;     // user has opted in to auto-tracking
  trackingPaused: boolean;      // user explicitly paused (lunch break etc.)
  pauseTracking: () => Promise<void>;
  resumeTracking: () => Promise<void>;
  enableTracking: () => Promise<void>; // re-enable after declining initial prompt
  todayStats: DayStats;
  activityState: ActivityState;
  /** Name of the current run (while skiing), lift (while riding), or lodge (while stopped) */
  currentLocationName: string | null;
  showDailySummary: boolean;
  setShowDailySummary: (v: boolean) => void;
  finalStats: DayStats | null;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const SkiStatsContext = createContext<SkiStatsContextValue | null>(null);

export function SkiStatsProvider({ children }: { children: ReactNode }) {
  const { authState } = useAuth();
  const { currentResortId } = useLocation();
  const { userProfile } = useProfile();
  const { locationState } = useLocation();

  const [isTracking, setIsTracking]                   = useState(false);
  const [trackingEnabled, setTrackingEnabled]         = useState(true);   // default opt-in
  const [trackingPaused, setTrackingPaused]           = useState(false);
  const [todayStats, setTodayStats]                   = useState<DayStats>(EMPTY_DAY_STATS);
  const [activityState, setActivityState]             = useState<ActivityState>('UNKNOWN');
  const [currentLocationName, setCurrentLocationName] = useState<string | null>(null);
  const [showDailySummary, setShowDailySummary]       = useState(false);
  const [finalStats, setFinalStats]                   = useState<DayStats | null>(null);

  // ── Stable refs (shared with intervals / async callbacks) ────────────────

  const sessionIdRef         = useRef<string | null>(null);
  const sessionStartRef      = useRef<number>(0);
  const lastProcessedTsRef   = useRef(0);
  const recentPointsRef      = useRef<GPSPoint[]>([]);
  const currentStateRef      = useRef<ActivityState>('UNKNOWN');
  const stationaryStartRef   = useRef<number | null>(null);
  const currentRunPointsRef  = useRef<GPSPoint[]>([]);
  const currentLiftVertRef   = useRef(0);
  const pendingRunsRef       = useRef<RunSegment[]>([]);
  const dayStatsRef          = useRef<DayStats>(EMPTY_DAY_STATS);
  // Resort for the active session — trails, lifts and lodges differ per resort
  const resortIdRef          = useRef<string>(DEFAULT_RESORT_ID);
  const barometerRef         = useRef<{ pressure: number; altitude: number } | null>(null);
  const baroSubRef           = useRef<ReturnType<typeof Barometer.addListener> | null>(null);
  const pollTimerRef         = useRef<ReturnType<typeof setInterval> | null>(null);
  const syncTimerRef         = useRef<ReturnType<typeof setInterval> | null>(null);

  // Mirrors of state for use inside effects/callbacks without stale closures
  const isTrackingRef        = useRef(false);
  const trackingEnabledRef   = useRef(true);
  const trackingPausedRef    = useRef(false);
  const promptShownRef       = useRef(false);
  const locationStateRef     = useRef(locationState);

  // Keep refs in sync with state/props
  useEffect(() => { isTrackingRef.current = isTracking; },       [isTracking]);
  useEffect(() => { trackingEnabledRef.current = trackingEnabled; }, [trackingEnabled]);
  useEffect(() => { trackingPausedRef.current = trackingPaused; }, [trackingPaused]);
  useEffect(() => { locationStateRef.current = locationState; },  [locationState]);

  // Keep dayStatsRef in sync with state
  const updateDayStats = useCallback((updater: (prev: DayStats) => DayStats) => {
    setTodayStats((prev) => {
      const next = updater(prev);
      dayStatsRef.current = next;
      return next;
    });
  }, []);

  // ── Load persisted preferences on mount ──────────────────────────────────

  useEffect(() => {
    (async () => {
      const [enabled, shown] = await Promise.all([
        AsyncStorage.getItem(TRACKING_ENABLED_KEY),
        AsyncStorage.getItem(TRACKING_PROMPT_KEY),
      ]);
      // null = first time — stay true (default opt-in), pending the prompt
      if (enabled !== null) {
        const val = enabled === 'true';
        setTrackingEnabled(val);
        trackingEnabledRef.current = val;
      }
      if (shown !== null) {
        promptShownRef.current = shown === 'true';
      }
    })();
  }, []);

  // ── Barometer ─────────────────────────────────────────────────────────────

  async function startBarometer() {
    const available = await Barometer.isAvailableAsync().catch(() => false);
    if (!available) return;
    baroSubRef.current = Barometer.addListener(({ pressure }) => {
      if (barometerRef.current === null) {
        barometerRef.current = { pressure, altitude: 0 };
      } else {
        const deltaPressure = pressure - barometerRef.current.pressure;
        const deltaAlt = pressureDeltaToMeters(deltaPressure);
        barometerRef.current = {
          pressure,
          altitude: barometerRef.current.altitude + deltaAlt,
        };
      }
    });
    Barometer.setUpdateInterval(10_000);
  }

  function stopBarometer() {
    baroSubRef.current?.remove();
    baroSubRef.current = null;
    barometerRef.current = null;
  }

  // ── GPS point processing ──────────────────────────────────────────────────

  const processPoint = useCallback((loc: LocationObject) => {
    const baroAlt = barometerRef.current !== undefined
      ? (barometerRef.current?.altitude ?? undefined)
      : undefined;

    const point: GPSPoint = {
      latitude:  loc.coords.latitude,
      longitude: loc.coords.longitude,
      altitude:  loc.coords.altitude ?? 0,
      speed:     Math.max(0, loc.coords.speed ?? 0),
      timestamp: loc.timestamp,
      baroAltitude: baroAlt !== undefined
        ? (barometerRef.current!.altitude)
        : undefined,
    };

    const recent = recentPointsRef.current;
    const prev = recent.length > 0 ? recent[recent.length - 1] : null;

    if (point.speed < 0.5) {
      if (!stationaryStartRef.current) stationaryStartRef.current = point.timestamp;
    } else {
      stationaryStartRef.current = null;
    }

    const stationaryMs = stationaryStartRef.current
      ? point.timestamp - stationaryStartRef.current
      : 0;

    const newState = detectActivityState({
      current: point,
      previous: prev,
      stationaryDurationMs: stationaryMs,
      recentPoints: recent,
    });

    const boundary = detectRunBoundary(currentStateRef.current, newState, stationaryMs);

    if (boundary.action === 'start_run') {
      currentRunPointsRef.current = [point];
    } else if (boundary.action === 'end_run') {
      finaliseRun();
    } else if (boundary.action === 'start_lift') {
      currentLiftVertRef.current = 0;
    } else if (boundary.action === 'end_lift') {
      if (prev) {
        const ascent = verticalDeltaMeters(prev, point) * 3.281;
        if (isValidLiftRide(currentLiftVertRef.current + ascent)) {
          updateDayStats((s) => ({ ...s, totalLifts: s.totalLifts + 1 }));
        }
      }
    }

    if (newState === 'SKIING_RUN') {
      currentRunPointsRef.current.push(point);
    }

    if (newState === 'RIDING_LIFT' && prev) {
      const delta = verticalDeltaMeters(prev, point) * 3.281;
      if (delta > 0) currentLiftVertRef.current += delta;
    }

    currentStateRef.current = newState;
    setActivityState(newState);
    recentPointsRef.current = [...recent, point].slice(-10);

    // Lodge time — accumulate while the user sits still off a run/lift.
    // Gaps longer than 10 min are ignored so a suspended app or a lunch break
    // away from the app doesn't inflate the number.
    if (newState === 'AT_LODGE' && prev) {
      const minutes = (point.timestamp - prev.timestamp) / 60_000;
      if (minutes > 0 && minutes <= 10) {
        updateDayStats((s) => ({ ...s, lodgeTimeMinutes: s.lodgeTimeMinutes + minutes }));
      }
    }

    // Trail matching — identify which run/lift/lodge the user is at.
    // Uses the session's resort, falling back to the first registered resort.
    const trails = RESORT_TRAIL_DATA[resortIdRef.current] ?? CRYSTAL_MOUNTAIN;
    if (newState === 'SKIING_RUN') {
      const match = matchNearestRun(point, trails.runs);
      setCurrentLocationName(match?.run.name ?? null);
    } else if (newState === 'RIDING_LIFT') {
      const liftName = matchNearestLift(point, trails.lifts);
      setCurrentLocationName(liftName);
    } else if (newState === 'AT_LODGE') {
      const lodgeName = matchNearestLodge(point, trails.lodges);
      setCurrentLocationName(lodgeName ?? 'Lodge');
    } else {
      setCurrentLocationName(null);
    }
  }, [updateDayStats]);

  function finaliseRun() {
    const points = currentRunPointsRef.current;
    currentRunPointsRef.current = [];
    if (points.length < 2) return;

    const trails = RESORT_TRAIL_DATA[resortIdRef.current] ?? CRYSTAL_MOUNTAIN;
    const segment = computeRunSegment(points, trails.runs);
    if (!segment || !isValidRun(segment)) return;

    pendingRunsRef.current.push(segment);
    updateDayStats((s) => mergeRunIntoDayStats(s, segment));
  }

  // ── Buffer polling ────────────────────────────────────────────────────────

  const pollBuffer = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(GPS_BUFFER_KEY);
      if (!raw) return;

      const allPoints: LocationObject[] = JSON.parse(raw);

      // The buffer is a ring (MAX_BUFFER points, oldest dropped first), so it
      // must be consumed with a timestamp cursor. Index-based bookkeeping
      // silently stops returning new points once the ring is full.
      const cursor = lastProcessedTsRef.current;
      const newPoints = allPoints.filter((p) => (p.timestamp ?? 0) > cursor);
      if (newPoints.length === 0) return;

      for (const loc of newPoints) {
        processPoint(loc);
      }

      lastProcessedTsRef.current =
        newPoints[newPoints.length - 1].timestamp ?? cursor;
    } catch (e) {
      if (__DEV__) console.warn('[SkiStats] Poll error:', e);
    }
  }, [processPoint]);

  // ── Firestore batch sync ──────────────────────────────────────────────────

  const syncToFirestore = useCallback(async () => {
    const uid = authState?.uid;
    const sessionId = sessionIdRef.current;
    if (!uid || !sessionId || pendingRunsRef.current.length === 0) return;

    const runs = [...pendingRunsRef.current];
    pendingRunsRef.current = [];

    try {
      const batch = writeBatch(db);
      for (const run of runs) {
        const runRef = doc(
          collection(db, 'skiSessions', sessionId, 'runs'),
        );
        batch.set(runRef, {
          startTime:           Timestamp.fromMillis(run.startTime),
          endTime:             Timestamp.fromMillis(run.endTime),
          topSpeed:            Math.round(run.topSpeedMph * 10) / 10,
          verticalFeet:        Math.round(run.verticalFeet),
          distanceMiles:       Math.round(run.distanceMiles * 100) / 100,
          durationSeconds:     Math.round(run.durationSeconds),
          estimatedDifficulty: run.estimatedDifficulty,
          ...(run.runName ? { runName: run.runName } : {}),
        });
      }
      await batch.commit();
    } catch (e) {
      pendingRunsRef.current = [...runs, ...pendingRunsRef.current];
      if (__DEV__) console.warn('[SkiStats] Firestore sync failed:', e);
    }
  }, [authState?.uid]);

  // ── Internal start / stop (not in public API) ─────────────────────────────

  async function startTracking() {
    const uid = authState?.uid;
    if (!uid) return;

    const { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
    if (fgStatus !== 'granted') {
      Alert.alert(
        'Location Required',
        'OpenChair needs location access to track your ski stats.',
      );
      return;
    }

    await Location.requestBackgroundPermissionsAsync();
    // Background permission is best-effort — we continue either way.
    // If denied, the foreground task still runs while the app is open.

    // Resolve the resort once per session — it drives trail names, lift names
    // and the resortId stamped on the session document.
    resortIdRef.current =
      currentResortId ?? userProfile?.resortId ?? DEFAULT_RESORT_ID;

    await AsyncStorage.removeItem(GPS_BUFFER_KEY);
    lastProcessedTsRef.current  = 0;
    recentPointsRef.current     = [];
    currentRunPointsRef.current = [];
    currentStateRef.current     = 'UNKNOWN';
    stationaryStartRef.current  = null;
    pendingRunsRef.current      = [];
    dayStatsRef.current         = EMPTY_DAY_STATS;
    setTodayStats(EMPTY_DAY_STATS);
    setActivityState('UNKNOWN');

    const sessionId = `${uid}_${Date.now()}`;
    sessionIdRef.current    = sessionId;
    sessionStartRef.current = Date.now();

    await setDoc(doc(db, 'skiSessions', sessionId), {
      userId:    uid,
      resortId:  resortIdRef.current,
      date:      new Date().toISOString().split('T')[0],
      startTime: serverTimestamp(),
    }).catch((e) => { if (__DEV__) console.warn('[SkiStats] Session create failed:', e); });

    await startBarometer();

    const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(SKI_TRACKING_TASK)
      .catch(() => false);
    if (!alreadyRunning) {
      await Location.startLocationUpdatesAsync(SKI_TRACKING_TASK, {
        accuracy:          Location.Accuracy.High,
        timeInterval:      10_000,
        distanceInterval:  5,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: 'OpenChair is tracking your ski day',
          notificationBody:  'Recording your runs and stats',
          notificationColor: '#7EB6D9',
        },
      });
    }

    pollTimerRef.current = setInterval(pollBuffer, POLL_INTERVAL_MS);
    syncTimerRef.current = setInterval(syncToFirestore, FIRESTORE_SYNC_MS);

    setIsTracking(true);
    isTrackingRef.current = true;
  }

  async function stopTracking({ showSummary = true } = {}) {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (syncTimerRef.current) {
      clearInterval(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    const running = await Location.hasStartedLocationUpdatesAsync(SKI_TRACKING_TASK)
      .catch(() => false);
    if (running) {
      await Location.stopLocationUpdatesAsync(SKI_TRACKING_TASK).catch(() => {});
    }

    stopBarometer();
    await pollBuffer();
    finaliseRun();
    await syncToFirestore();

    const uid = authState?.uid;
    const sessionId = sessionIdRef.current;
    const stats = dayStatsRef.current;

    if (uid && sessionId) {
      await setDoc(
        doc(db, 'skiSessions', sessionId),
        {
          endTime:             serverTimestamp(),
          totalVerticalFeet:   Math.round(stats.totalVerticalFeet),
          totalDistanceMiles:  Math.round(stats.totalDistanceMiles * 100) / 100,
          maxSpeed:            Math.round(stats.maxSpeedMph * 10) / 10,
          totalRuns:           stats.totalRuns,
          totalLifts:          stats.totalLifts,
          skiTimeMinutes:      Math.round(stats.skiTimeMinutes),
          lodgeTimeMinutes:    Math.round(stats.lodgeTimeMinutes),
          longestRunFeet:      Math.round(stats.longestRunFeet),
          difficultyBreakdown: stats.difficultyBreakdown,
        },
        { merge: true },
      ).catch((e) => { if (__DEV__) console.warn('[SkiStats] Session summary write failed:', e); });
    }

    sessionIdRef.current = null;
    setFinalStats(stats);
    setIsTracking(false);
    isTrackingRef.current = false;
    setActivityState('UNKNOWN');

    if (showSummary && (stats.totalRuns > 0 || stats.totalVerticalFeet > 0)) {
      setShowDailySummary(true);
    }
  }

  // ── First-time prompt ─────────────────────────────────────────────────────

  async function showFirstTimePrompt() {
    // Mark as shown before displaying so re-renders don't re-trigger it
    promptShownRef.current = true;
    await AsyncStorage.setItem(TRACKING_PROMPT_KEY, 'true');

    Alert.alert(
      'Auto-Track Your Ski Day',
      'OpenChair can automatically track your stats while you\'re on the mountain — speed, vertical feet, runs, and more.\n\nAllow background location access?',
      [
        {
          text: 'Not Now',
          style: 'cancel',
          onPress: async () => {
            await AsyncStorage.setItem(TRACKING_ENABLED_KEY, 'false');
            setTrackingEnabled(false);
            trackingEnabledRef.current = false;
          },
        },
        {
          text: 'Allow',
          onPress: async () => {
            await AsyncStorage.setItem(TRACKING_ENABLED_KEY, 'true');
            setTrackingEnabled(true);
            trackingEnabledRef.current = true;
            await startTracking();
          },
        },
      ],
    );
  }

  // ── Auto-lifecycle: react to geofence transitions ─────────────────────────

  useEffect(() => {
    if (locationState === 'checking') return;

    if (locationState === 'at-resort') {
      if (!promptShownRef.current) {
        showFirstTimePrompt();
      } else if (
        trackingEnabledRef.current &&
        !trackingPausedRef.current &&
        !isTrackingRef.current
      ) {
        startTracking();
      }
    } else if (locationState === 'off-mountain') {
      if (isTrackingRef.current) {
        stopTracking({ showSummary: true });
      }
      // If paused, clear the pause flag — the ski day is over
      if (trackingPausedRef.current) {
        setTrackingPaused(false);
        trackingPausedRef.current = false;
      }
    }
  }, [locationState]);

  // ── Public pause / resume / enable ───────────────────────────────────────

  async function pauseTracking() {
    setTrackingPaused(true);
    trackingPausedRef.current = true;
    await stopTracking({ showSummary: false });
  }

  async function resumeTracking() {
    setTrackingPaused(false);
    trackingPausedRef.current = false;
    if (locationStateRef.current === 'at-resort') {
      await startTracking();
    }
  }

  async function enableTracking() {
    await AsyncStorage.setItem(TRACKING_ENABLED_KEY, 'true');
    setTrackingEnabled(true);
    trackingEnabledRef.current = true;
    // Auto-start immediately if currently at the resort and not already running
    if (locationStateRef.current === 'at-resort' && !isTrackingRef.current) {
      await startTracking();
    }
  }

  // ── Cleanup on unmount ───────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (syncTimerRef.current) clearInterval(syncTimerRef.current);
      baroSubRef.current?.remove();
    };
  }, []);

  return (
    <SkiStatsContext.Provider
      value={{
        isTracking,
        trackingEnabled,
        trackingPaused,
        pauseTracking,
        resumeTracking,
        enableTracking,
        todayStats,
        activityState,
        currentLocationName,
        showDailySummary,
        setShowDailySummary,
        finalStats,
      }}
    >
      {children}
    </SkiStatsContext.Provider>
  );
}

export function useSkiStats(): SkiStatsContextValue {
  const ctx = useContext(SkiStatsContext);
  if (!ctx) throw new Error('useSkiStats must be used inside SkiStatsProvider');
  return ctx;
}
