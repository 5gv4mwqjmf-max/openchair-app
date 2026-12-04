/**
 * Firestore rules contract tests.
 *
 * These exist because the app broke silently when the client and the rules
 * disagreed (flares rejected, chat ordering denied, run detail dropped). Each
 * case below is a real client write path, asserted against firestore.rules.
 *
 * Run:  npm run test:rules
 * (boots the Firestore emulator, then executes this file with tsx)
 */

import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-openchair';

const ALICE = 'alice';
const BOB = 'bob';
const CAROL = 'carol';

let testEnv: RulesTestEnvironment;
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

async function expectAllows(name: string, op: Promise<unknown>) {
  try {
    await assertSucceeds(op);
    check(name, true);
  } catch (err) {
    check(name, false, (err as Error).message);
  }
}

async function expectDenies(name: string, op: Promise<unknown>) {
  try {
    await assertFails(op);
    check(name, true);
  } catch (err) {
    check(name, false, (err as Error).message);
  }
}

function profile(overrides: Record<string, unknown> = {}) {
  return {
    displayName: 'Skier',
    age: 30,
    photos: ['https://example.test/a.jpg'],
    sport: 'ski',
    stance: 'regular',
    vibe: 'cruiser',
    level: 'blue',
    lookingFor: 'both',
    isAtResort: false,
    resortId: null,
    plannedDates: [],
    plannedDateStrings: [],
    flaresRemaining: 10,
    seasonStats: { totalRuns: 5, showOnProfile: false },
    ...overrides,
  };
}

async function seed() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', ALICE), profile({ displayName: 'Alice', isAtResort: true, resortId: 'crystal-mountain-wa' }));
    await setDoc(doc(db, 'users', BOB), profile({ displayName: 'Bob', isAtResort: false }));
    await setDoc(doc(db, 'users', CAROL), profile({ displayName: 'Carol' }));

    await setDoc(doc(db, 'chats', 'c1'), {
      participants: [ALICE, BOB],
      participantInfo: {},
      matchedFlareText: 'Chairlift partner?',
      resortId: 'crystal-mountain-wa',
      lastActivity: new Date(),
    });
    await setDoc(doc(db, 'chats', 'c1', 'messages', 'm0'), {
      senderId: ALICE,
      text: 'hello',
      createdAt: new Date(),
    });

    await setDoc(doc(db, 'skiSessions', 's1'), {
      userId: ALICE,
      resortId: 'crystal-mountain-wa',
      startTime: new Date(),
      endTime: null,
    });
  });
}

async function main() {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      // emulators:exec runs from the project root
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8085,
    },
  });

  await seed();

  const aliceDb = testEnv.authenticatedContext(ALICE).firestore();
  const bobDb = testEnv.authenticatedContext(BOB).firestore();
  const carolDb = testEnv.authenticatedContext(CAROL).firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  console.log('\nusers — owner writes');
  await expectAllows('owner edits ordinary profile fields', updateDoc(doc(aliceDb, 'users', ALICE), { displayName: 'Alice B' }));
  await expectAllows('owner spends exactly one flare', updateDoc(doc(aliceDb, 'users', ALICE), { flaresRemaining: increment(-1) }));
  await expectDenies('owner cannot grant themself flares', updateDoc(doc(aliceDb, 'users', ALICE), { flaresRemaining: increment(1) }));
  await expectDenies('owner cannot decrement by two', updateDoc(doc(aliceDb, 'users', ALICE), { flaresRemaining: 6 }));
  await expectAllows('owner updates presence (LocationContext writes isAtResort)', updateDoc(doc(aliceDb, 'users', ALICE), { isAtResort: true, resortId: 'crystal-mountain-wa' }));
  await expectDenies('owner cannot smuggle a quota change into a profile edit', updateDoc(doc(aliceDb, 'users', ALICE), { displayName: 'A', flaresRemaining: increment(-1) }));
  await expectAllows('owner toggles seasonStats.showOnProfile', updateDoc(doc(aliceDb, 'users', ALICE), { 'seasonStats.showOnProfile': true }));
  await expectDenies('owner cannot rewrite server-owned season stats', updateDoc(doc(aliceDb, 'users', ALICE), { 'seasonStats.totalRuns': 99 }));
  await expectDenies('owner cannot delete their user doc (CF owns deletion)', deleteDoc(doc(aliceDb, 'users', ALICE)));
  await expectDenies('nobody can edit someone else\'s profile', updateDoc(doc(bobDb, 'users', ALICE), { displayName: 'pwned' }));

  console.log('\nusers — reads');
  await expectAllows('authenticated user reads another profile (The Grid)', getDoc(doc(bobDb, 'users', ALICE)));
  await expectDenies('unauthenticated read is denied', getDoc(doc(anonDb, 'users', ALICE)));

  console.log('\nflares — the exact client send flow');
  {
    // FlarePickerModal: one batch = new flare + decrement of the sender's quota.
    const batch = writeBatch(aliceDb);
    batch.set(doc(collection(aliceDb, 'flares')), {
      fromUserId: ALICE, toUserId: CAROL, mode: 'dating', type: 'chairlift',
      resortId: 'crystal-mountain-wa', createdAt: new Date(), status: 'pending',
    });
    batch.update(doc(aliceDb, 'users', ALICE), { flaresRemaining: increment(-1) });
    await expectAllows('send-a-flare batch (flare + quota) commits', batch.commit());
  }
  await expectDenies('off-mountain user cannot flare from the Grid', addDoc(collection(bobDb, 'flares'), {
    fromUserId: BOB, toUserId: ALICE, mode: 'dating', type: 'apres',
    resortId: 'crystal-mountain-wa', createdAt: new Date(), status: 'pending',
  }));
  await expectAllows('off-mountain user can flare from Upcoming (source=upcoming)', addDoc(collection(bobDb, 'flares'), {
    fromUserId: BOB, toUserId: ALICE, mode: 'dating', type: 'apres',
    resortId: 'crystal-mountain-wa', createdAt: new Date(), status: 'pending', source: 'upcoming',
  }));
  await expectDenies('flare status cannot be written by a client', addDoc(collection(aliceDb, 'flares'), {
    fromUserId: ALICE, toUserId: BOB, mode: 'dating', type: 'apres',
    resortId: 'crystal-mountain-wa', createdAt: new Date(), status: 'matched',
  }));

  console.log('\nchats and messages');
  await expectAllows('participant bumps lastActivity (legacy client path)', updateDoc(doc(aliceDb, 'chats', 'c1'), { lastActivity: new Date() }));
  await expectDenies('participant cannot rewrite participants', updateDoc(doc(aliceDb, 'chats', 'c1'), { participants: [ALICE, CAROL] }));
  await expectDenies('non-participant cannot touch a chat', updateDoc(doc(carolDb, 'chats', 'c1'), { lastActivity: new Date() }));
  await expectDenies('client cannot create a chat', setDoc(doc(aliceDb, 'chats', 'forged'), {
    participants: [ALICE, CAROL], lastActivity: new Date(),
  }));
  await expectAllows('on-mountain participant can send a message', addDoc(collection(aliceDb, 'chats', 'c1', 'messages'), {
    senderId: ALICE, text: 'still here?', createdAt: new Date(),
  }));
  await expectDenies('off-mountain participant cannot send a message', addDoc(collection(bobDb, 'chats', 'c1', 'messages'), {
    senderId: BOB, text: 'back home', createdAt: new Date(),
  }));
  await expectDenies('message senderId must be the author', addDoc(collection(aliceDb, 'chats', 'c1', 'messages'), {
    senderId: BOB, text: 'impersonation', createdAt: new Date(),
  }));
  await expectDenies('non-participant cannot read messages', getDoc(doc(carolDb, 'chats', 'c1', 'messages', 'm0')));

  console.log('\nski sessions — run detail (SkiStatsContext.syncToFirestore)');
  await expectAllows('owner writes a run under their session', addDoc(collection(aliceDb, 'skiSessions', 's1', 'runs'), {
    startTime: new Date(), endTime: new Date(), topSpeed: 32.4, verticalFeet: 1200,
    distanceMiles: 1.2, durationSeconds: 240, estimatedDifficulty: 'blue', runName: 'Chinook',
  }));
  await expectDenies('another user cannot write a run', addDoc(collection(bobDb, 'skiSessions', 's1', 'runs'), {
    startTime: new Date(), endTime: new Date(), topSpeed: 32.4, verticalFeet: 1200,
    distanceMiles: 1.2, durationSeconds: 240, estimatedDifficulty: 'blue',
  }));
  await expectDenies('run difficulty is constrained', addDoc(collection(aliceDb, 'skiSessions', 's1', 'runs'), {
    startTime: new Date(), endTime: new Date(), topSpeed: 32.4, verticalFeet: 1200,
    distanceMiles: 1.2, durationSeconds: 240, estimatedDifficulty: 'purple',
  }));
  await expectAllows('owner closes their session', updateDoc(doc(aliceDb, 'skiSessions', 's1'), { endTime: new Date() }));

  await testEnv.cleanup();

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.error('\nFailures:');
    failures.forEach((f) => console.error(` - ${f}`));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
