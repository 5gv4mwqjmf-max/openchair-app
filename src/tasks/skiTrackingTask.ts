/**
 * Background location task for ski stats tracking.
 *
 * This file MUST be imported at module scope (before any React renders)
 * so TaskManager.defineTask() runs before the app mounts.
 *
 * The task buffers raw GPS points into AsyncStorage. The SkiStatsContext
 * reads and processes them in the foreground, keeping algorithm logic out
 * of the background context.
 */

import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LocationObject } from 'expo-location';

export const SKI_TRACKING_TASK = 'openchair-ski-tracking';

/** AsyncStorage key for the raw GPS ring buffer. */
export const GPS_BUFFER_KEY = '@openchair_ski_gps_buffer';

/** Max points to keep in the buffer (~33 min at 10s intervals). */
const MAX_BUFFER = 200;

TaskManager.defineTask(SKI_TRACKING_TASK, async ({ data, error }) => {
  if (error) {
    if (__DEV__) console.warn('[SkiTracking] Task error:', error.message);
    return;
  }

  const { locations } = data as { locations: LocationObject[] };
  if (!locations?.length) return;

  try {
    const raw = await AsyncStorage.getItem(GPS_BUFFER_KEY);
    const existing: LocationObject[] = raw ? JSON.parse(raw) : [];
    const updated = [...existing, ...locations].slice(-MAX_BUFFER);
    await AsyncStorage.setItem(GPS_BUFFER_KEY, JSON.stringify(updated));
  } catch (e) {
    // Storage failure is non-critical — silently skip this batch
    if (__DEV__) console.warn('[SkiTracking] Failed to buffer GPS points:', e);
  }
});
