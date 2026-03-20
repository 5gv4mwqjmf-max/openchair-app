/**
 * TODO: REMOVE BEFORE PRODUCTION — dev-only Firestore seeder.
 *
 * Seeds 12 fake users into Firestore so The Grid has data to display during development.
 * All seed users are marked isAtResort: true and lookingFor varies so both grid modes work.
 * Uses picsum.photos for consistent placeholder photos (no upload required).
 *
 * Seed doc IDs are prefixed with "seed-" so they can be identified and cleaned up.
 */

import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/src/config/firebase';

const RESORT_ID = 'crystal-mountain-wa';

interface SeedUser {
  id: string;
  displayName: string;
  age: number;
  photos: string[];
  sport: 'ski' | 'snowboard' | 'both';
  stance: 'regular' | 'goofy' | 'n/a';
  vibe: 'apres' | 'backcountry' | 'parkrat' | 'cruiser' | 'sendit' | 'chill';
  level: 'green' | 'blue' | 'black' | 'doubleblack';
  lookingFor: 'date' | 'skibuddy' | 'both';
}

const SEED_USERS: SeedUser[] = [
  {
    id: 'seed-01', displayName: 'Jordan', age: 26,
    photos: ['https://picsum.photos/seed/seed01a/400/533', 'https://picsum.photos/seed/seed01b/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'sendit', level: 'black', lookingFor: 'both',
  },
  {
    id: 'seed-02', displayName: 'Riley', age: 24,
    photos: ['https://picsum.photos/seed/seed02a/400/533'],
    sport: 'snowboard', stance: 'regular', vibe: 'parkrat', level: 'blue', lookingFor: 'date',
  },
  {
    id: 'seed-03', displayName: 'Casey', age: 31,
    photos: ['https://picsum.photos/seed/seed03a/400/533', 'https://picsum.photos/seed/seed03b/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'backcountry', level: 'doubleblack', lookingFor: 'skibuddy',
  },
  {
    id: 'seed-04', displayName: 'Morgan', age: 28,
    photos: ['https://picsum.photos/seed/seed04a/400/533'],
    sport: 'snowboard', stance: 'goofy', vibe: 'apres', level: 'blue', lookingFor: 'both',
  },
  {
    id: 'seed-05', displayName: 'Taylor', age: 22,
    photos: ['https://picsum.photos/seed/seed05a/400/533', 'https://picsum.photos/seed/seed05b/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'cruiser', level: 'green', lookingFor: 'date',
  },
  {
    id: 'seed-06', displayName: 'Avery', age: 29,
    photos: ['https://picsum.photos/seed/seed06a/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'chill', level: 'black', lookingFor: 'skibuddy',
  },
  {
    id: 'seed-07', displayName: 'Quinn', age: 25,
    photos: ['https://picsum.photos/seed/seed07a/400/533', 'https://picsum.photos/seed/seed07b/400/533'],
    sport: 'snowboard', stance: 'regular', vibe: 'sendit', level: 'doubleblack', lookingFor: 'both',
  },
  {
    id: 'seed-08', displayName: 'Skyler', age: 33,
    photos: ['https://picsum.photos/seed/seed08a/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'apres', level: 'blue', lookingFor: 'date',
  },
  {
    id: 'seed-09', displayName: 'Drew', age: 27,
    photos: ['https://picsum.photos/seed/seed09a/400/533'],
    sport: 'snowboard', stance: 'goofy', vibe: 'backcountry', level: 'black', lookingFor: 'skibuddy',
  },
  {
    id: 'seed-10', displayName: 'Sage', age: 30,
    photos: ['https://picsum.photos/seed/seed10a/400/533', 'https://picsum.photos/seed/seed10b/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'chill', level: 'green', lookingFor: 'both',
  },
  {
    id: 'seed-11', displayName: 'Blake', age: 23,
    photos: ['https://picsum.photos/seed/seed11a/400/533'],
    sport: 'snowboard', stance: 'regular', vibe: 'parkrat', level: 'blue', lookingFor: 'date',
  },
  {
    id: 'seed-12', displayName: 'Reese', age: 35,
    photos: ['https://picsum.photos/seed/seed12a/400/533'],
    sport: 'ski', stance: 'n/a', vibe: 'cruiser', level: 'black', lookingFor: 'skibuddy',
  },
];

export async function seedTestUsers(): Promise<void> {
  const writes = SEED_USERS.map((user) =>
    setDoc(doc(db, 'users', user.id), {
      displayName:    user.displayName,
      age:            user.age,
      photos:         user.photos,
      sport:          user.sport,
      stance:         user.stance,
      vibe:           user.vibe,
      level:          user.level,
      lookingFor:     user.lookingFor,
      isAtResort:     true,
      resortId:       RESORT_ID,
      plannedDates:   [],
      flaresRemaining: 10,
      lastSeenAt:     serverTimestamp(),
      createdAt:      serverTimestamp(),
    }),
  );

  await Promise.all(writes);
}
