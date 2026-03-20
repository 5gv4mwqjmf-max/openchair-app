/**
 * Stevens Pass, WA — Trail map data.
 *
 * Approximate GPS coordinates for runs, lifts, and lodges/POIs.
 * Coordinate accuracy: ~50–150 m (sufficient for GPS run-matching).
 *
 * Stevens Pass elevation: base ~4,061 ft / summit ~5,845 ft
 * Located near Skykomish, WA on US-2.
 */

import type { MountainData } from './crystalMountain';

export const STEVENS_PASS: MountainData = {

  // ── Lifts ──────────────────────────────────────────────────────────────────

  lifts: [
    {
      name: 'Skyline Express',
      bottom: { lat: 47.7452, lng: -121.0895 },
      top:    { lat: 47.7580, lng: -121.0870 },
    },
    {
      name: 'Big Chief',
      bottom: { lat: 47.7448, lng: -121.0912 },
      top:    { lat: 47.7540, lng: -121.0935 },
    },
    {
      name: 'Tye Mill Chair',
      bottom: { lat: 47.7460, lng: -121.0860 },
      top:    { lat: 47.7530, lng: -121.0840 },
    },
    {
      name: 'Corona Chair',
      bottom: { lat: 47.7490, lng: -121.0930 },
      top:    { lat: 47.7570, lng: -121.0950 },
    },
    {
      name: 'Double Diamond',
      bottom: { lat: 47.7480, lng: -121.0870 },
      top:    { lat: 47.7600, lng: -121.0840 },
    },
    {
      name: 'Barrier Chair',
      bottom: { lat: 47.7510, lng: -121.0980 },
      top:    { lat: 47.7590, lng: -121.0960 },
    },
    {
      name: 'Mill Valley Chair',
      bottom: { lat: 47.7445, lng: -121.0940 },
      top:    { lat: 47.7500, lng: -121.0958 },
    },
    {
      name: 'Jupiter Chair',
      bottom: { lat: 47.7520, lng: -121.0840 },
      top:    { lat: 47.7620, lng: -121.0810 },
    },
  ],

  // ── Lodges / POIs ──────────────────────────────────────────────────────────

  lodges: [
    {
      name: 'Main Lodge',
      coordinates: { lat: 47.7455, lng: -121.0900 },
      type: 'lodge',
      radiusMiles: 0.05,
    },
    {
      name: 'Granite Peaks Lodge',
      coordinates: { lat: 47.7460, lng: -121.0882 },
      type: 'lodge',
      radiusMiles: 0.05,
    },
    {
      name: 'Tye Creek Lodge',
      coordinates: { lat: 47.7452, lng: -121.0920 },
      type: 'restaurant',
      radiusMiles: 0.04,
    },
    {
      name: 'Jupiter Patrol Hut',
      coordinates: { lat: 47.7615, lng: -121.0815 },
      type: 'lodge',
      radiusMiles: 0.04,
    },
  ],

  // ── Ski Runs ───────────────────────────────────────────────────────────────

  runs: [
    // ── Green ────────────────────────────────────────────────────────────────
    {
      name: 'Skid Road',
      difficulty: 'green',
      path: [
        { lat: 47.7540, lng: -121.0935 },
        { lat: 47.7510, lng: -121.0940 },
        { lat: 47.7480, lng: -121.0930 },
        { lat: 47.7452, lng: -121.0915 },
      ],
    },
    {
      name: 'Daisy',
      difficulty: 'green',
      path: [
        { lat: 47.7530, lng: -121.0840 },
        { lat: 47.7505, lng: -121.0855 },
        { lat: 47.7475, lng: -121.0865 },
        { lat: 47.7455, lng: -121.0870 },
      ],
    },
    {
      name: 'Mill Valley Lower',
      difficulty: 'green',
      path: [
        { lat: 47.7500, lng: -121.0958 },
        { lat: 47.7480, lng: -121.0960 },
        { lat: 47.7460, lng: -121.0950 },
        { lat: 47.7445, lng: -121.0940 },
      ],
    },

    // ── Blue ─────────────────────────────────────────────────────────────────
    {
      name: 'Tye Mill Bowl',
      difficulty: 'blue',
      path: [
        { lat: 47.7580, lng: -121.0870 },
        { lat: 47.7555, lng: -121.0858 },
        { lat: 47.7530, lng: -121.0848 },
        { lat: 47.7505, lng: -121.0856 },
        { lat: 47.7460, lng: -121.0862 },
      ],
    },
    {
      name: 'Seventh Heaven',
      difficulty: 'blue',
      path: [
        { lat: 47.7570, lng: -121.0950 },
        { lat: 47.7545, lng: -121.0945 },
        { lat: 47.7520, lng: -121.0942 },
        { lat: 47.7495, lng: -121.0938 },
        { lat: 47.7455, lng: -121.0918 },
      ],
    },
    {
      name: 'Hogsback',
      difficulty: 'blue',
      path: [
        { lat: 47.7560, lng: -121.0880 },
        { lat: 47.7535, lng: -121.0878 },
        { lat: 47.7510, lng: -121.0882 },
        { lat: 47.7480, lng: -121.0888 },
      ],
    },
    {
      name: 'Jims Run',
      difficulty: 'blue',
      path: [
        { lat: 47.7590, lng: -121.0960 },
        { lat: 47.7565, lng: -121.0962 },
        { lat: 47.7540, lng: -121.0965 },
        { lat: 47.7510, lng: -121.0975 },
        { lat: 47.7480, lng: -121.0978 },
      ],
    },
    {
      name: 'Southern Cross',
      difficulty: 'blue',
      path: [
        { lat: 47.7555, lng: -121.0840 },
        { lat: 47.7530, lng: -121.0838 },
        { lat: 47.7505, lng: -121.0840 },
        { lat: 47.7478, lng: -121.0845 },
      ],
    },

    // ── Black ─────────────────────────────────────────────────────────────────
    {
      name: 'Big Chief Headwall',
      difficulty: 'black',
      path: [
        { lat: 47.7540, lng: -121.0940 },
        { lat: 47.7520, lng: -121.0950 },
        { lat: 47.7500, lng: -121.0945 },
        { lat: 47.7480, lng: -121.0930 },
      ],
    },
    {
      name: 'Barrier Bowl',
      difficulty: 'black',
      path: [
        { lat: 47.7590, lng: -121.0960 },
        { lat: 47.7570, lng: -121.0970 },
        { lat: 47.7545, lng: -121.0975 },
        { lat: 47.7515, lng: -121.0980 },
      ],
    },
    {
      name: 'Jeff\'s Chute',
      difficulty: 'black',
      path: [
        { lat: 47.7600, lng: -121.0840 },
        { lat: 47.7575, lng: -121.0838 },
        { lat: 47.7548, lng: -121.0835 },
        { lat: 47.7520, lng: -121.0838 },
      ],
    },
    {
      name: 'Rock Garden',
      difficulty: 'black',
      path: [
        { lat: 47.7580, lng: -121.0865 },
        { lat: 47.7558, lng: -121.0862 },
        { lat: 47.7535, lng: -121.0858 },
        { lat: 47.7508, lng: -121.0856 },
      ],
    },

    // ── Double Black ──────────────────────────────────────────────────────────
    {
      name: 'Jupiter Bowl',
      difficulty: 'doubleblack',
      path: [
        { lat: 47.7620, lng: -121.0810 },
        { lat: 47.7600, lng: -121.0815 },
        { lat: 47.7578, lng: -121.0822 },
        { lat: 47.7552, lng: -121.0830 },
      ],
    },
    {
      name: 'Corona Face',
      difficulty: 'doubleblack',
      path: [
        { lat: 47.7570, lng: -121.0960 },
        { lat: 47.7548, lng: -121.0968 },
        { lat: 47.7525, lng: -121.0972 },
        { lat: 47.7500, lng: -121.0970 },
      ],
    },
  ],
};
