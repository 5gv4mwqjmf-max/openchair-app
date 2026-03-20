/**
 * Resort registry — all supported ski resorts.
 *
 * Adding a new resort:
 *   1. Add an entry here with GPS bounds
 *   2. Create a matching trail data file (e.g. stevensPass.ts)
 *   3. Add the trail data to RESORT_TRAIL_DATA below
 *
 * GPS bounds should be a loose bounding box that encompasses the entire skiable area
 * plus reasonable approach roads. ~500 m margin is sufficient for on/off detection.
 */

import { MountainData } from './crystalMountain';
import { CRYSTAL_MOUNTAIN } from './crystalMountain';
import { STEVENS_PASS } from './stevensPass';

export interface ResortBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface Resort {
  id: string;
  /** Human-readable display name */
  name: string;
  /** Short name for UI space-constrained labels */
  shortName: string;
  /** State abbreviation */
  state: string;
  /** GPS bounding box for on-mountain detection */
  bounds: ResortBounds;
}

export const RESORTS: Resort[] = [
  {
    id: 'crystal-mountain-wa',
    name: 'Crystal Mountain',
    shortName: 'Crystal',
    state: 'WA',
    bounds: {
      north: 46.9400,
      south: 46.9200,
      east: -121.4600,
      west: -121.5000,
    },
  },
  {
    id: 'stevens-pass-wa',
    name: 'Stevens Pass',
    shortName: 'Stevens',
    state: 'WA',
    bounds: {
      north: 47.7650,
      south: 47.7400,
      east: -121.0700,
      west: -121.1100,
    },
  },
];

/** Indexed by resort ID for O(1) lookup */
export const RESORT_BY_ID: Record<string, Resort> = Object.fromEntries(
  RESORTS.map((r) => [r.id, r]),
);

/** Trail data indexed by resort ID */
export const RESORT_TRAIL_DATA: Record<string, MountainData> = {
  'crystal-mountain-wa': CRYSTAL_MOUNTAIN,
  'stevens-pass-wa':     STEVENS_PASS,
};

/**
 * Returns the resort the user is at, or null if not at any supported resort.
 */
export function detectResort(lat: number, lng: number): Resort | null {
  for (const resort of RESORTS) {
    const { bounds } = resort;
    if (
      lat >= bounds.south &&
      lat <= bounds.north &&
      lng >= bounds.west &&
      lng <= bounds.east
    ) {
      return resort;
    }
  }
  return null;
}
