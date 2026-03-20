/**
 * Crystal Mountain, WA — Trail map data.
 *
 * Approximate GPS coordinates for runs, lifts, and lodges/POIs.
 * These are used by the ski stats algorithm to match live GPS position
 * to named trails, detect which lift is being ridden, and identify lodges.
 *
 * Coordinate accuracy: ~50–150 m (sufficient for GPS run-matching; not survey-grade).
 */

export type Difficulty = 'green' | 'blue' | 'black' | 'doubleblack';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface TrailRun {
  name: string;
  difficulty: Difficulty;
  /** Ordered waypoints from top to bottom of the run */
  path: LatLng[];
}

export interface TrailLift {
  name: string;
  bottom: LatLng;
  top: LatLng;
}

export interface TrailLodge {
  name: string;
  coordinates: LatLng;
  type: 'lodge' | 'restaurant' | 'bar' | 'rental';
  /** Distance (miles) within which to consider "at this lodge" */
  radiusMiles: number;
}

export interface MountainData {
  runs: TrailRun[];
  lifts: TrailLift[];
  lodges: TrailLodge[];
}

export const CRYSTAL_MOUNTAIN: MountainData = {

  // ── Lifts ────────────────────────────────────────────────────────────────────

  lifts: [
    {
      name: 'Gondola',
      bottom: { lat: 46.9291, lng: -121.4801 },
      top:    { lat: 46.9372, lng: -121.4728 },
    },
    {
      name: 'Crystal Express (6)',
      bottom: { lat: 46.9300, lng: -121.4768 },
      top:    { lat: 46.9362, lng: -121.4726 },
    },
    {
      name: 'Forest Queen (5)',
      bottom: { lat: 46.9308, lng: -121.4778 },
      top:    { lat: 46.9342, lng: -121.4762 },
    },
    {
      name: "Queen's Express (7)",
      bottom: { lat: 46.9306, lng: -121.4782 },
      top:    { lat: 46.9336, lng: -121.4772 },
    },
    {
      name: 'Rainier Express (10)',
      bottom: { lat: 46.9272, lng: -121.4752 },
      top:    { lat: 46.9356, lng: -121.4716 },
    },
    {
      name: 'Green Valley (4)',
      bottom: { lat: 46.9312, lng: -121.4786 },
      top:    { lat: 46.9326, lng: -121.4780 },
    },
    {
      name: 'Campbell Basin (9)',
      bottom: { lat: 46.9360, lng: -121.4724 },
      top:    { lat: 46.9372, lng: -121.4700 },
    },
  ],

  // ── Lodges & POIs ────────────────────────────────────────────────────────────

  lodges: [
    {
      name: 'Discovery House',
      coordinates: { lat: 46.9290, lng: -121.4800 },
      type: 'lodge',
      radiusMiles: 0.05,
    },
    {
      name: 'Snorting Elk Cellar',
      coordinates: { lat: 46.9292, lng: -121.4797 },
      type: 'bar',
      radiusMiles: 0.04,
    },
    {
      name: 'Summit House',
      coordinates: { lat: 46.9372, lng: -121.4727 },
      type: 'restaurant',
      radiusMiles: 0.05,
    },
    {
      name: 'Bullwheel Bar & Grill',
      coordinates: { lat: 46.9330, lng: -121.4773 },
      type: 'restaurant',
      radiusMiles: 0.05,
    },
    {
      name: 'Crystal Ski Rentals',
      coordinates: { lat: 46.9288, lng: -121.4804 },
      type: 'rental',
      radiusMiles: 0.04,
    },
  ],

  // ── Runs ─────────────────────────────────────────────────────────────────────

  runs: [

    // ── Green ──────────────────────────────────────────────────────────────────

    {
      name: 'Lucky Shot',
      difficulty: 'green',
      path: [
        { lat: 46.9342, lng: -121.4762 },
        { lat: 46.9330, lng: -121.4768 },
        { lat: 46.9318, lng: -121.4774 },
        { lat: 46.9308, lng: -121.4778 },
        { lat: 46.9298, lng: -121.4784 },
        { lat: 46.9290, lng: -121.4790 },
      ],
    },
    {
      name: 'Discovery',
      difficulty: 'green',
      path: [
        { lat: 46.9318, lng: -121.4784 },
        { lat: 46.9308, lng: -121.4790 },
        { lat: 46.9298, lng: -121.4796 },
        { lat: 46.9290, lng: -121.4800 },
      ],
    },
    {
      name: 'Prosperity',
      difficulty: 'green',
      path: [
        { lat: 46.9336, lng: -121.4772 },
        { lat: 46.9324, lng: -121.4776 },
        { lat: 46.9312, lng: -121.4780 },
        { lat: 46.9302, lng: -121.4784 },
      ],
    },
    {
      name: 'Green Valley Run',
      difficulty: 'green',
      path: [
        { lat: 46.9326, lng: -121.4780 },
        { lat: 46.9318, lng: -121.4783 },
        { lat: 46.9312, lng: -121.4786 },
      ],
    },

    // ── Blue ───────────────────────────────────────────────────────────────────

    {
      name: 'Iceberg',
      difficulty: 'blue',
      path: [
        { lat: 46.9362, lng: -121.4726 },
        { lat: 46.9348, lng: -121.4734 },
        { lat: 46.9334, lng: -121.4742 },
        { lat: 46.9320, lng: -121.4752 },
        { lat: 46.9308, lng: -121.4762 },
        { lat: 46.9298, lng: -121.4770 },
      ],
    },
    {
      name: 'Powder Bowl',
      difficulty: 'blue',
      path: [
        { lat: 46.9336, lng: -121.4772 },
        { lat: 46.9322, lng: -121.4762 },
        { lat: 46.9310, lng: -121.4756 },
        { lat: 46.9298, lng: -121.4756 },
      ],
    },
    {
      name: 'Queens',
      difficulty: 'blue',
      path: [
        { lat: 46.9336, lng: -121.4772 },
        { lat: 46.9323, lng: -121.4775 },
        { lat: 46.9311, lng: -121.4778 },
        { lat: 46.9299, lng: -121.4783 },
      ],
    },
    {
      name: 'Quicksilver',
      difficulty: 'blue',
      path: [
        { lat: 46.9356, lng: -121.4716 },
        { lat: 46.9341, lng: -121.4720 },
        { lat: 46.9328, lng: -121.4730 },
        { lat: 46.9314, lng: -121.4742 },
      ],
    },
    {
      name: 'Silver Basin',
      difficulty: 'blue',
      path: [
        { lat: 46.9352, lng: -121.4738 },
        { lat: 46.9338, lng: -121.4746 },
        { lat: 46.9324, lng: -121.4754 },
        { lat: 46.9310, lng: -121.4762 },
      ],
    },
    {
      name: 'Luge',
      difficulty: 'blue',
      path: [
        { lat: 46.9350, lng: -121.4746 },
        { lat: 46.9337, lng: -121.4752 },
        { lat: 46.9325, lng: -121.4758 },
        { lat: 46.9313, lng: -121.4763 },
      ],
    },

    // ── Black ──────────────────────────────────────────────────────────────────

    {
      name: 'Exterminator',
      difficulty: 'black',
      path: [
        { lat: 46.9362, lng: -121.4726 },
        { lat: 46.9350, lng: -121.4720 },
        { lat: 46.9338, lng: -121.4718 },
        { lat: 46.9326, lng: -121.4724 },
        { lat: 46.9314, lng: -121.4732 },
      ],
    },
    {
      name: 'Downhill',
      difficulty: 'black',
      path: [
        { lat: 46.9360, lng: -121.4730 },
        { lat: 46.9346, lng: -121.4728 },
        { lat: 46.9332, lng: -121.4734 },
        { lat: 46.9318, lng: -121.4742 },
        { lat: 46.9304, lng: -121.4752 },
      ],
    },
    {
      name: 'Bear Pit',
      difficulty: 'black',
      path: [
        { lat: 46.9352, lng: -121.4732 },
        { lat: 46.9340, lng: -121.4734 },
        { lat: 46.9328, lng: -121.4737 },
      ],
    },
    {
      name: 'Rock Face',
      difficulty: 'black',
      path: [
        { lat: 46.9364, lng: -121.4720 },
        { lat: 46.9352, lng: -121.4715 },
        { lat: 46.9340, lng: -121.4718 },
      ],
    },
    {
      name: 'Skid Road',
      difficulty: 'black',
      path: [
        { lat: 46.9347, lng: -121.4744 },
        { lat: 46.9335, lng: -121.4746 },
        { lat: 46.9322, lng: -121.4750 },
      ],
    },
    {
      name: 'Northway',
      difficulty: 'black',
      path: [
        { lat: 46.9355, lng: -121.4756 },
        { lat: 46.9341, lng: -121.4754 },
        { lat: 46.9327, lng: -121.4758 },
        { lat: 46.9313, lng: -121.4764 },
      ],
    },

    // ── Double Black ───────────────────────────────────────────────────────────

    {
      name: 'Iceberg Chute',
      difficulty: 'doubleblack',
      path: [
        { lat: 46.9364, lng: -121.4722 },
        { lat: 46.9354, lng: -121.4716 },
        { lat: 46.9344, lng: -121.4716 },
      ],
    },
    {
      name: 'Elk Face',
      difficulty: 'doubleblack',
      path: [
        { lat: 46.9372, lng: -121.4728 },
        { lat: 46.9362, lng: -121.4722 },
        { lat: 46.9352, lng: -121.4718 },
      ],
    },
  ],
};
