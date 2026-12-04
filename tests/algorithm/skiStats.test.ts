/**
 * Ski-stats algorithm tests — the module that produces the numbers users see
 * on their profile ("you skied 18,400 ft"). There were no tests at all, so the
 * GPS-noise bug (vertical feet inflated by summing every negative altitude
 * delta) shipped silently.
 *
 * Run: npm run test:units
 */

import {
  DESCENT_DEADBAND_METERS,
  computeRunSegment,
  descentMetersWithDeadband,
  smoothedAltitudes,
  type GPSPoint,
} from '../../src/utils/skiStatsAlgorithm';

let passed = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function near(actual: number, expected: number, tolerance: number) {
  return Math.abs(actual - expected) <= tolerance;
}

/** ~1 point every 5 s descending `meters` over `count` samples, with jitter. */
function buildRun(count: number, dropPerPointMeters: number, jitterMeters: number, jitterSeed = 1): GPSPoint[] {
  const points: GPSPoint[] = [];
  let seed = jitterSeed;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  let alt = 2000;
  for (let i = 0; i < count; i++) {
    alt -= dropPerPointMeters;
    const jitter = (rand() * 2 - 1) * jitterMeters;
    points.push({
      latitude: 46.93 + i * 0.0001,
      longitude: -121.48 + i * 0.00005,
      altitude: alt + jitter,
      speed: 8,
      timestamp: 1_700_000_000_000 + i * 5_000,
    });
  }
  return points;
}

console.log('\ndescentMetersWithDeadband');
check('no altitude change yields zero', descentMetersWithDeadband([100, 100, 100, 100]) === 0);
check(
  'ignores swings smaller than the deadband',
  descentMetersWithDeadband([100, 101, 99.5, 100.5, 99, 100]) === 0,
  `got ${descentMetersWithDeadband([100, 101, 99.5, 100.5, 99, 100])}`,
);
check(
  'counts a clean descent',
  near(descentMetersWithDeadband([200, 180, 160, 140]), 60, 0.001),
  `got ${descentMetersWithDeadband([200, 180, 160, 140])}`,
);
check(
  'does not count ascent as descent',
  near(descentMetersWithDeadband([100, 150, 200]), 0, 0.001),
  `got ${descentMetersWithDeadband([100, 150, 200])}`,
);
check(
  'deadband constant is 3 m',
  DESCENT_DEADBAND_METERS === 3,
  `got ${DESCENT_DEADBAND_METERS}`,
);

console.log('\nsmoothedAltitudes');
{
  const smoothed = smoothedAltitudes([
    { latitude: 0, longitude: 0, altitude: 100, speed: 0, timestamp: 1 },
    { latitude: 0, longitude: 0, altitude: 400, speed: 0, timestamp: 2 },
    { latitude: 0, longitude: 0, altitude: 100, speed: 0, timestamp: 3 },
  ]);
  check('a single spike cannot move the middle out of range', smoothed[1] <= 400 && smoothed[1] >= 100);
  check('flat series stays flat', smoothedAltitudes([
    { latitude: 0, longitude: 0, altitude: 50, speed: 0, timestamp: 1 },
    { latitude: 0, longitude: 0, altitude: 50, speed: 0, timestamp: 2 },
  ]).every((a) => a === 50));
  check('barometric altitude wins when present', smoothedAltitudes([
    { latitude: 0, longitude: 0, altitude: 999, baroAltitude: 10, speed: 0, timestamp: 1 },
  ])[0] === 10);
}

console.log('\ncomputeRunSegment — vertical feet');
{
  // 40 samples, 2 m per sample = 78 m of real descent (~256 ft)
  const clean = buildRun(40, 2, 0);
  const segment = computeRunSegment(clean);
  // 40 samples * 2 m = 80 m -> 262 ft; edge smoothing costs a sample or two.
  check('clean descent is measured (230-270 ft)', !!segment && segment.verticalFeet > 230 && segment.verticalFeet < 270,
    `got ${segment?.verticalFeet}`);

  // Same descent, ±9 m GPS jitter — the old code inflated this badly
  const noisy = buildRun(40, 2, 9, 7);
  const noisySegment = computeRunSegment(noisy);
  check('GPS altitude jitter no longer inflates vertical',
    !!noisySegment && noisySegment.verticalFeet > 200 && noisySegment.verticalFeet < 330,
    `got ${noisySegment?.verticalFeet}`);

  // Stationary skier: pure altitude noise, no real speed, no real descent
  const flat = buildRun(40, 0, 9, 3).map((p) => ({ ...p, speed: 0.2 }));
  const flatSegment = computeRunSegment(flat);
  check('standing still reports no vertical',
    !!flatSegment && flatSegment.verticalFeet === 0,
    `got ${flatSegment?.verticalFeet}`);

  // Slow-moving skier (2 m/s) with noise: mostly noise, must stay small
  const slow = buildRun(40, 2, 9, 5).map((p) => ({ ...p, speed: 2 }));
  const slowSegment = computeRunSegment(slow);
  check('noisy slow descent stays within a sane band',
    !!slowSegment && slowSegment.verticalFeet > 120 && slowSegment.verticalFeet < 330,
    `got ${slowSegment?.verticalFeet}`);

  check('a single point cannot form a run', computeRunSegment([clean[0]]) === null);
}

console.log('\ncomputeRunSegment — other fields');
{
  const points = buildRun(30, 2, 0);
  const segment = computeRunSegment(points)!;
  check('duration spans first to last sample',
    near(segment.durationSeconds, 29 * 5, 0.001),
    `got ${segment.durationSeconds}`);
  check('distance is positive', segment.distanceMiles > 0);
  check('difficulty is a valid bucket',
    ['green', 'blue', 'black'].includes(segment.estimatedDifficulty),
    `got ${segment.estimatedDifficulty}`);
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.error('\nFailures:');
  failures.forEach((f) => console.error(` - ${f}`));
  process.exit(1);
}
