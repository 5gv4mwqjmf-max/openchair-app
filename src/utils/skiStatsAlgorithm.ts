/**
 * Ski Stats Algorithm — pure functions, no side effects.
 *
 * All state detection, speed smoothing, run boundary detection,
 * stats aggregation, and trail-matching live here so they're testable
 * and usable from both the foreground context and background task.
 */

import type { TrailRun, TrailLift, TrailLodge, LatLng } from '@/src/data/crystalMountain';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ActivityState =
  | 'RIDING_LIFT'
  | 'SKIING_RUN'
  | 'AT_LODGE'
  | 'TRAVERSING'
  | 'UNKNOWN';

export interface GPSPoint {
  latitude: number;
  longitude: number;
  altitude: number;          // meters (GPS)
  speed: number;             // m/s (GPS)
  timestamp: number;         // ms since epoch
  baroAltitude?: number;     // meters (barometer, preferred if available)
}

export interface RunSegment {
  startTime: number;
  endTime: number;
  points: GPSPoint[];
  topSpeedMph: number;
  verticalFeet: number;
  distanceMiles: number;
  durationSeconds: number;
  estimatedDifficulty: 'green' | 'blue' | 'black';
  /** Matched trail name from Crystal Mountain data (undefined if no match) */
  runName?: string;
}

export interface DayStats {
  maxSpeedMph: number;
  totalVerticalFeet: number;
  totalRuns: number;
  totalLifts: number;
  totalDistanceMiles: number;
  skiTimeMinutes: number;
  lodgeTimeMinutes: number;
  longestRunFeet: number;
  difficultyBreakdown: { green: number; blue: number; black: number };
  /** Name of the most recently completed run */
  lastRunName?: string;
}

export const EMPTY_DAY_STATS: DayStats = {
  maxSpeedMph: 0,
  totalVerticalFeet: 0,
  totalRuns: 0,
  totalLifts: 0,
  totalDistanceMiles: 0,
  skiTimeMinutes: 0,
  lodgeTimeMinutes: 0,
  longestRunFeet: 0,
  difficultyBreakdown: { green: 0, blue: 0, black: 0 },
};

// ─── Constants ────────────────────────────────────────────────────────────────

const MAX_SPEED_MPH       = 85;    // Cap — anything higher is GPS noise
const MIN_RUN_VERTICAL_FT = 100;   // Minimum vertical to count as a run
const MIN_RUN_SECONDS     = 20;    // Minimum duration to count as a run
const MIN_LIFT_VERTICAL_FT = 200;  // Minimum ascent to count as a lift ride
const STATIONARY_THRESHOLD_MS = 30_000;  // 30s stationary → run ends
const LODGE_THRESHOLD_MS = 120_000;      // 2 min stationary → AT_LODGE

// Barometric altitude conversion at Crystal Mountain elevation (~1500m avg)
// dh (meters) ≈ (p1 - p2) * 9.0 for small pressure deltas (hPa)
const BARO_METERS_PER_HPA = 9.0;

// ─── Speed ────────────────────────────────────────────────────────────────────

/** 3-point moving average of speed, converted to mph, capped at MAX_SPEED_MPH. */
export function calculateSmoothedSpeedMph(points: GPSPoint[]): number {
  const window = points.slice(-3);
  if (window.length === 0) return 0;
  const avgMs = window.reduce((sum, p) => sum + Math.max(0, p.speed), 0) / window.length;
  const mph = avgMs * 2.237;
  return Math.min(mph, MAX_SPEED_MPH);
}

// ─── Altitude / Vertical ──────────────────────────────────────────────────────

/**
 * Compute vertical delta (meters) between two points.
 * Prefers barometric altitude for accuracy; falls back to GPS.
 */
export function verticalDeltaMeters(from: GPSPoint, to: GPSPoint): number {
  if (to.baroAltitude !== undefined && from.baroAltitude !== undefined) {
    return to.baroAltitude - from.baroAltitude;
  }
  return to.altitude - from.altitude;
}

/** Convert a pressure delta (hPa) to altitude delta (meters). Positive = ascent. */
export function pressureDeltaToMeters(pressureDeltaHpa: number): number {
  // pressure decreases as altitude increases → negate
  return -pressureDeltaHpa * BARO_METERS_PER_HPA;
}

// ─── Distance ─────────────────────────────────────────────────────────────────

/** Haversine distance between two lat/lng points in miles. */
export function distanceMiles(a: GPSPoint, b: GPSPoint): number {
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const c =
    2 * Math.asin(Math.sqrt(
      sinLat * sinLat +
      Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinLon * sinLon,
    ));
  return R * c;
}

function toRad(deg: number) { return (deg * Math.PI) / 180; }

// ─── Activity State Detection ─────────────────────────────────────────────────

export interface StateDetectionInput {
  current: GPSPoint;
  previous: GPSPoint | null;
  stationaryDurationMs: number;  // how long we've been < 0.5 m/s
  recentPoints: GPSPoint[];      // last ~10 points for smoothed speed
}

export function detectActivityState(input: StateDetectionInput): ActivityState {
  const { current, previous, stationaryDurationMs, recentPoints } = input;

  const smoothedSpeedMs = calculateSmoothedSpeedMph([...recentPoints, current]) / 2.237;

  // Vertical rate (m/s) — positive = ascending, negative = descending
  let verticalRate = 0;
  if (previous) {
    const dt = Math.max(1, (current.timestamp - previous.timestamp) / 1000);
    verticalRate = verticalDeltaMeters(previous, current) / dt;
  }

  // Stationary for > 2 minutes → lodge/break
  if (smoothedSpeedMs < 0.5 && stationaryDurationMs >= LODGE_THRESHOLD_MS) {
    return 'AT_LODGE';
  }

  // Ascending at noticeable vertical rate and low horizontal speed → lift
  if (verticalRate > 0.25 && smoothedSpeedMs < 6) {
    return 'RIDING_LIFT';
  }

  // Descending with meaningful speed → skiing
  if (verticalRate < -0.4 && smoothedSpeedMs > 1.5) {
    return 'SKIING_RUN';
  }

  // Moving but mostly flat → traversing
  if (smoothedSpeedMs > 0.8 && Math.abs(verticalRate) < 0.4) {
    return 'TRAVERSING';
  }

  return 'UNKNOWN';
}

// ─── Run Boundary Detection ───────────────────────────────────────────────────

export interface RunBoundaryResult {
  action: 'continue' | 'start_run' | 'end_run' | 'start_lift' | 'end_lift';
}

export function detectRunBoundary(
  prevState: ActivityState,
  nextState: ActivityState,
  stationaryDurationMs: number,
): RunBoundaryResult {
  // Run starts on: LIFT→SKI or TRAVERSE→SKI or UNKNOWN→SKI
  if (nextState === 'SKIING_RUN' && prevState !== 'SKIING_RUN') {
    return { action: 'start_run' };
  }

  // Run ends on: SKI→anything else, OR prolonged stationary mid-run
  if (
    prevState === 'SKIING_RUN' &&
    (nextState !== 'SKIING_RUN' || stationaryDurationMs > STATIONARY_THRESHOLD_MS)
  ) {
    return { action: 'end_run' };
  }

  // Lift starts
  if (nextState === 'RIDING_LIFT' && prevState !== 'RIDING_LIFT') {
    return { action: 'start_lift' };
  }

  // Lift ends
  if (prevState === 'RIDING_LIFT' && nextState !== 'RIDING_LIFT') {
    return { action: 'end_lift' };
  }

  return { action: 'continue' };
}

// ─── Run Validation ───────────────────────────────────────────────────────────

/** Returns true if a completed run meets minimum thresholds to be recorded. */
export function isValidRun(run: Partial<RunSegment>): boolean {
  return (
    (run.verticalFeet ?? 0) >= MIN_RUN_VERTICAL_FT &&
    (run.durationSeconds ?? 0) >= MIN_RUN_SECONDS
  );
}

/** Returns true if a lift ride meets the minimum ascent threshold. */
export function isValidLiftRide(verticalFeet: number): boolean {
  return verticalFeet >= MIN_LIFT_VERTICAL_FT;
}

// ─── Run Stats Computation ────────────────────────────────────────────────────

// ─── Trail Matching ───────────────────────────────────────────────────────────

/** Max distance (miles) to consider a GPS point "on" a trail. */
const TRAIL_MATCH_RADIUS_MI = 0.12;

/**
 * Returns the closest point on line segment AB to point P,
 * clamped to the segment endpoints.
 */
function nearestPointOnSegment(
  p: LatLng,
  a: LatLng,
  b: LatLng,
): LatLng {
  const dx = b.lat - a.lat;
  const dy = b.lng - a.lng;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return a;
  const t = Math.max(0, Math.min(1, ((p.lat - a.lat) * dx + (p.lng - a.lng) * dy) / lenSq));
  return { lat: a.lat + t * dx, lng: a.lng + t * dy };
}

/** Haversine distance (miles) between two LatLng points. */
function latLngDistanceMiles(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const c = 2 * Math.asin(Math.sqrt(
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon,
  ));
  return R * c;
}

/** Minimum distance (miles) from a LatLng point to a polyline (series of segments). */
function distanceToPolylineMiles(p: LatLng, path: LatLng[]): number {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return latLngDistanceMiles(p, path[0]);

  let minDist = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const nearest = nearestPointOnSegment(p, path[i], path[i + 1]);
    const d = latLngDistanceMiles(p, nearest);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Find the nearest Crystal Mountain run to a GPS point.
 * Returns the run and distance, or null if nothing is within TRAIL_MATCH_RADIUS_MI.
 */
export function matchNearestRun(
  point: GPSPoint,
  runs: TrailRun[],
): { run: TrailRun; distanceMiles: number } | null {
  const p: LatLng = { lat: point.latitude, lng: point.longitude };
  let best: { run: TrailRun; distanceMiles: number } | null = null;

  for (const run of runs) {
    const d = distanceToPolylineMiles(p, run.path);
    if (d <= TRAIL_MATCH_RADIUS_MI && (best === null || d < best.distanceMiles)) {
      best = { run, distanceMiles: d };
    }
  }
  return best;
}

/**
 * Find the nearest Crystal Mountain lift to a GPS point (while ascending).
 * Returns the lift name, or null if nothing is within TRAIL_MATCH_RADIUS_MI.
 */
export function matchNearestLift(
  point: GPSPoint,
  lifts: TrailLift[],
): string | null {
  const p: LatLng = { lat: point.latitude, lng: point.longitude };
  let bestName: string | null = null;
  let bestDist = Infinity;

  for (const lift of lifts) {
    // Treat the lift as a 2-point line segment from bottom to top
    const d = distanceToPolylineMiles(p, [lift.bottom, lift.top]);
    if (d <= TRAIL_MATCH_RADIUS_MI && d < bestDist) {
      bestDist = d;
      bestName = lift.name;
    }
  }
  return bestName;
}

/**
 * Find the nearest lodge/POI to a GPS point.
 * Returns the lodge name if within the lodge's own radiusMiles, null otherwise.
 */
export function matchNearestLodge(
  point: GPSPoint,
  lodges: TrailLodge[],
): string | null {
  const p: LatLng = { lat: point.latitude, lng: point.longitude };

  for (const lodge of lodges) {
    const d = latLngDistanceMiles(p, lodge.coordinates);
    if (d <= lodge.radiusMiles) return lodge.name;
  }
  return null;
}

// ─── Run Stats Computation ────────────────────────────────────────────────────

/** Build a RunSegment from accumulated points. Optionally matches a named trail. */
/**
 * Altitude series for a run: barometric altitude when the device provides it
 * (far less noisy than GPS), otherwise GPS altitude. Smoothed with a 3-point
 * moving average to take the edge off single-sample spikes.
 */
export function smoothedAltitudes(points: GPSPoint[]): number[] {
  const raw = points.map((p) => p.baroAltitude ?? p.altitude ?? 0);
  return raw.map((_, i) => {
    const window = raw.slice(Math.max(0, i - 1), Math.min(raw.length, i + 2));
    return window.reduce((a, b) => a + b, 0) / window.length;
  });
}

/** Minimum swing treated as real vertical change (metres). */
export const DESCENT_DEADBAND_METERS = 3;

/** Below this ground speed (m/s) a sample cannot represent skiing descent. */
export const MIN_DESCENT_SPEED_MPS = 1.5;

/**
 * Metres of descent from an altitude series: only swings of at least
 * DESCENT_DEADBAND_METERS count, so stationary GPS jitter contributes nothing.
 */
export function descentMetersWithDeadband(altitudes: number[]): number {
  if (altitudes.length < 2) return 0;
  let peak = altitudes[0];
  let total = 0;
  for (let i = 1; i < altitudes.length; i++) {
    const alt = altitudes[i];
    if (alt > peak) {
      peak = alt;
    } else if (peak - alt >= DESCENT_DEADBAND_METERS) {
      total += peak - alt;
      peak = alt;
    }
  }
  return total;
}

export function computeRunSegment(
  points: GPSPoint[],
  trailRuns?: TrailRun[],
): RunSegment | null {
  if (points.length < 2) return null;

  const first = points[0];
  const last = points[points.length - 1];

  // Vertical: peak-to-trough on a smoothed altitude series with a 3 m deadband.
  // Summing every negative delta counted GPS altitude noise (±10 m) as descent
  // and inflated vertical feet by hundreds on a single run.
  // Only samples taken while actually moving contribute vertical. Standing
  // still, GPS altitude random-walks by ±10 m and would otherwise register as
  // descent even with a deadband.
  const movingSamples = points.filter((p) => p.speed >= MIN_DESCENT_SPEED_MPS);
  const totalDescentMeters =
    movingSamples.length >= 2
      ? descentMetersWithDeadband(smoothedAltitudes(movingSamples))
      : 0;
  let maxSpeedMph = 0;
  let totalDistanceMi = 0;

  for (let i = 1; i < points.length; i++) {
    const speedMph = calculateSmoothedSpeedMph(points.slice(Math.max(0, i - 2), i + 1));
    if (speedMph > maxSpeedMph) maxSpeedMph = speedMph;

    totalDistanceMi += distanceMiles(points[i - 1], points[i]);
  }

  const verticalFeet = totalDescentMeters * 3.281;
  const durationSeconds = (last.timestamp - first.timestamp) / 1000;

  // Use midpoint of the run for trail matching (most stable GPS position)
  const midPoint = points[Math.floor(points.length / 2)];
  let runName: string | undefined;
  let difficulty: 'green' | 'blue' | 'black' = estimateDifficulty(verticalFeet, totalDistanceMi, maxSpeedMph);

  if (trailRuns && trailRuns.length > 0) {
    const match = matchNearestRun(midPoint, trailRuns);
    if (match) {
      runName = match.run.name;
      // Map doubleblack → black for the DayStats breakdown (which only has 3 buckets)
      difficulty = match.run.difficulty === 'doubleblack' ? 'black' : match.run.difficulty;
    }
  }

  return {
    startTime: first.timestamp,
    endTime: last.timestamp,
    points,
    topSpeedMph: maxSpeedMph,
    verticalFeet,
    distanceMiles: totalDistanceMi,
    durationSeconds,
    estimatedDifficulty: difficulty,
    runName,
  };
}

/** Estimate difficulty from stats. Used as fallback when no trail data is available. */
function estimateDifficulty(
  vertFeet: number,
  distMi: number,
  maxSpeedMph: number,
): 'green' | 'blue' | 'black' {
  // Average grade (vertical / horizontal distance)
  const grade = distMi > 0 ? vertFeet / (distMi * 5280) : 0;

  if (maxSpeedMph > 45 || grade > 0.4) return 'black';
  if (maxSpeedMph > 25 || grade > 0.2) return 'blue';
  return 'green';
}

// ─── Day Stats Aggregation ────────────────────────────────────────────────────

/** Merge a completed RunSegment into an existing DayStats. */
export function mergeRunIntoDayStats(stats: DayStats, run: RunSegment): DayStats {
  const next = { ...stats };
  next.totalRuns += 1;
  next.totalVerticalFeet += run.verticalFeet;
  next.totalDistanceMiles += run.distanceMiles;
  next.maxSpeedMph = Math.max(next.maxSpeedMph, run.topSpeedMph);
  next.longestRunFeet = Math.max(next.longestRunFeet, run.verticalFeet);
  next.skiTimeMinutes += run.durationSeconds / 60;
  next.difficultyBreakdown[run.estimatedDifficulty] += 1;
  if (run.runName) next.lastRunName = run.runName;
  return next;
}
