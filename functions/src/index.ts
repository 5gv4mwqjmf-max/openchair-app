/**
 * OpenChair Firebase Cloud Functions
 *
 * Functions:
 *   onFlareMatch          — Firestore trigger: detects mutual flares, creates chat
 *   onMessageCreated      — Firestore trigger: bumps chat lastActivity
 *   updateSeasonStats     — Firestore trigger: recalculates season stats when a session ends
 *   expireStaleFlares     — Scheduled every 30 min: expires flares where either party left
 *   resetDailyFlares      — Scheduled midnight PST: resets flaresRemaining to 10
 *   cleanupPastPlannedDates — Scheduled 2 AM PST: removes past dates from plannedDates arrays
 *   deleteAccountData     — Callable: deletes a user's profile, photos, sessions, chats
 *
 * Deploy: firebase deploy --only functions
 * Logs:   firebase functions:log
 */

import * as admin from "firebase-admin";
import { onDocumentCreated, onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";

admin.initializeApp({
  projectId: "openchair-aa352",
  databaseURL: "https://openchair-aa352-default-rtdb.firebaseio.com",
  storageBucket: "openchair-aa352.firebasestorage.app",
});

const db = admin.firestore();

// ─── Flare label map (mirrors FlarePickerModal.tsx) ───────────────────────────

const FLARE_LABELS: Record<string, string> = {
  chairlift:    "Chairlift partner?",
  apres:        "Après-ski drinks?",
  steep:        "Something steep?",
  cruisegreens: "Cruise some greens?",
  hitthepark:   "Hit the park?",
};

// ─── 1. onFlareMatch ──────────────────────────────────────────────────────────
//
// Fires whenever a new flare document is created.
// Checks for a reciprocal pending flare; if found, updates both to "matched"
// and creates a chat document — atomically inside a transaction.
//
// The new flare document is updated with `chatId` so the sender's client-side
// onSnapshot listener can detect the match and show the MatchModal.
//
// Required Firestore composite index (flares):
//   fromUserId ASC  |  toUserId ASC  |  status ASC

export const onFlareMatch = onDocumentCreated(
  "flares/{flareId}",
  async (event) => {
    const newFlareSnap = event.data;
    if (!newFlareSnap) return;

    const newFlare = newFlareSnap.data();

    // Only process pending flares (guard against re-triggers on updates)
    if (newFlare.status !== "pending") return;

    const { fromUserId, toUserId, resortId } = newFlare as {
      fromUserId: string;
      toUserId:   string;
      resortId:   string;
    };

    // ── 1. Check for a reciprocal pending flare ─────────────────────────────
    const recipSnap = await db
      .collection("flares")
      .where("fromUserId", "==", toUserId)
      .where("toUserId",   "==", fromUserId)
      .where("status",     "==", "pending")
      .limit(1)
      .get();

    if (recipSnap.empty) {
      logger.info(`onFlareMatch: no reciprocal flare for ${fromUserId} → ${toUserId}`);
      return;
    }

    const recipDoc = recipSnap.docs[0];

    // ── 2. Fetch both users' profiles for participantInfo ───────────────────
    const [senderSnap, recipientSnap] = await Promise.all([
      db.collection("users").doc(fromUserId).get(),
      db.collection("users").doc(toUserId).get(),
    ]);

    const senderData    = senderSnap.data()    ?? {};
    const recipientData = recipientSnap.data() ?? {};

    const flareLabel: string =
      (newFlare.customText as string | undefined) ??
      FLARE_LABELS[newFlare.type as string] ??
      (newFlare.type as string);

    // ── 3. Atomic transaction: update both flares + create chat ─────────────
    const chatRef = db.collection("chats").doc();

    try {
      await db.runTransaction(async (tx) => {
        // Re-read both flares inside the transaction to guard against races
        const txNew   = await tx.get(newFlareSnap.ref);
        const txRecip = await tx.get(recipDoc.ref);

        // If either flare is no longer pending, abort (another instance already matched them)
        if (txNew.data()?.status !== "pending" || txRecip.data()?.status !== "pending") {
          logger.info("onFlareMatch: race condition detected — match already processed");
          return;
        }

        // Update both flares to matched; attach chatId so the client listener can read it
        tx.update(newFlareSnap.ref, {
          status: "matched",
          chatId: chatRef.id,
        });
        tx.update(recipDoc.ref, {
          status: "matched",
          chatId: chatRef.id,
        });

        // Create the chat document — chats persist forever (no isActive, no expiry)
        tx.set(chatRef, {
          participants: [fromUserId, toUserId],
          participantInfo: {
            [fromUserId]: {
              displayName: (senderData.displayName    as string) ?? "",
              photo:       (senderData.photos    as string[] | undefined)?.[0] ?? "",
            },
            [toUserId]: {
              displayName: (recipientData.displayName as string) ?? "",
              photo:       (recipientData.photos as string[] | undefined)?.[0] ?? "",
            },
          },
          matchedFlareText: flareLabel,
          resortId,
          createdAt:    admin.firestore.FieldValue.serverTimestamp(),
          lastActivity: admin.firestore.FieldValue.serverTimestamp(),
        });
      });

      logger.info(
        `onFlareMatch: matched ${fromUserId} ↔ ${toUserId} — chat ${chatRef.id}`,
      );
    } catch (err) {
      logger.error("onFlareMatch transaction failed:", err);
    }
  },
);

// ─── 2. onMessageCreated ──────────────────────────────────────────────────────
//
// Fires whenever a message is written into a chat.
// Bumps the chat's lastActivity so the Inbox can order by recency without the
// client writing to the chat document (clients may only read chats).

export const onMessageCreated = onDocumentCreated(
  "chats/{chatId}/messages/{messageId}",
  async (event) => {
    if (!event.data) return;

    const chatId = event.params.chatId;

    try {
      await db.collection("chats").doc(chatId).update({
        lastActivity: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (err) {
      // Missing chat doc (deleted mid-flight) is expected — log the rest.
      logger.error(`onMessageCreated: failed to bump lastActivity for ${chatId}`, err);
    }
  },
);

// ─── 3. updateSeasonStats ─────────────────────────────────────────────────────
//
// Fires whenever a skiSession document is updated.
// If endTime was just written (session just completed), recalculates season
// stats for that user across all their sessions and writes to users/{userId}.seasonStats.

export const updateSeasonStats = onDocumentUpdated(
  "skiSessions/{sessionId}",
  async (event) => {
    const before = event.data?.before.data();
    const after  = event.data?.after.data();

    if (!before || !after) return;

    // Only run when endTime is newly written (session just finished)
    if (before.endTime || !after.endTime) return;

    const userId = after.userId as string | undefined;
    if (!userId) return;

    try {
      // Fetch all completed sessions for this user
      const sessionsSnap = await db
        .collection("skiSessions")
        .where("userId", "==", userId)
        .where("endTime", "!=", null)
        .get();

      if (sessionsSnap.empty) return;

      const sessions = sessionsSnap.docs.map((d) => d.data());
      const totalDays = sessions.length;

      const totalRuns          = sessions.reduce((s, d) => s + ((d.totalRuns          as number) ?? 0), 0);
      const totalVertical      = sessions.reduce((s, d) => s + ((d.totalVerticalFeet  as number) ?? 0), 0);
      const totalLifts         = sessions.reduce((s, d) => s + ((d.totalLifts         as number) ?? 0), 0);
      const totalSkiTime       = sessions.reduce((s, d) => s + ((d.skiTimeMinutes     as number) ?? 0), 0);
      const totalLodgeTime     = sessions.reduce((s, d) => s + ((d.lodgeTimeMinutes   as number) ?? 0), 0);
      const allSpeeds          = sessions.map((d)       =>       (d.maxSpeed          as number) ?? 0);

      const diffGreen = sessions.reduce((s, d) => s + (((d.difficultyBreakdown as { green?: number } | undefined)?.green) ?? 0), 0);
      const diffBlue  = sessions.reduce((s, d) => s + (((d.difficultyBreakdown as { blue?: number }  | undefined)?.blue)  ?? 0), 0);
      const diffBlack = sessions.reduce((s, d) => s + (((d.difficultyBreakdown as { black?: number } | undefined)?.black) ?? 0), 0);

      const avgSpeed   = allSpeeds.length > 0 ? allSpeeds.reduce((a, b) => a + b, 0) / allSpeeds.length : 0;
      const avgVertical = totalDays > 0 ? totalVertical / totalDays : 0;
      const avgLifts    = totalDays > 0 ? totalLifts    / totalDays : 0;
      const avgSkiTime  = totalDays > 0 ? totalSkiTime  / totalDays : 0;
      const avgLodge    = totalDays > 0 ? totalLodgeTime / totalDays : 0;

      // Preserve existing showOnProfile setting
      const userSnap = await db.collection("users").doc(userId).get();
      const existingShowOnProfile =
        (userSnap.data()?.seasonStats as { showOnProfile?: boolean } | undefined)?.showOnProfile ?? false;

      await db.collection("users").doc(userId).update({
        seasonStats: {
          avgSpeed:            Math.round(avgSpeed * 10) / 10,
          avgVertical:         Math.round(avgVertical),
          totalRuns,
          totalDays,
          difficultyBreakdown: { green: diffGreen, blue: diffBlue, black: diffBlack },
          avgLiftsPerDay:      Math.round(avgLifts * 10) / 10,
          avgSkiTimeMinutes:   Math.round(avgSkiTime),
          avgLodgeTimeMinutes: Math.round(avgLodge),
          showOnProfile:       existingShowOnProfile,
        },
      });

      logger.info(`updateSeasonStats: updated stats for user ${userId} (${totalDays} days, ${totalRuns} runs)`);
    } catch (err) {
      logger.error("updateSeasonStats failed:", err);
    }
  },
);

// ─── 4. expireStaleFlares ─────────────────────────────────────────────────────
//
// Runs every 30 minutes.
// Expires any pending flare where:
//   a) The sender OR recipient has isAtResort: false (either party left the mountain)
//   b) The flare is older than 24 hours (zombie flare cleanup)

export const expireStaleFlares = onSchedule(
  {
    schedule: "*/30 * * * *",
    timeZone: "America/Los_Angeles",
  },
  async () => {
    const cutoffMs =
      admin.firestore.Timestamp.now().toMillis() - 24 * 60 * 60 * 1000;

    // Fetch all pending flares
    const pendingSnap = await db
      .collection("flares")
      .where("status", "==", "pending")
      .get();

    if (pendingSnap.empty) {
      logger.info("expireStaleFlares: no pending flares");
      return;
    }

    // Collect unique user IDs from all pending flares
    const userIds = new Set<string>();
    pendingSnap.docs.forEach((d) => {
      const data = d.data();
      userIds.add(data.fromUserId as string);
      userIds.add(data.toUserId   as string);
    });

    // Fetch all relevant users' isAtResort status in batches of 10 (Firestore `in` limit)
    const userIdArray = Array.from(userIds);
    const isAtResortMap = new Map<string, boolean>(); // userId → isAtResort

    for (let i = 0; i < userIdArray.length; i += 10) {
      const batchIds = userIdArray.slice(i, i + 10);
      const snap = await db
        .collection("users")
        .where(admin.firestore.FieldPath.documentId(), "in", batchIds)
        .get();
      snap.docs.forEach((d) => {
        isAtResortMap.set(d.id, d.data().isAtResort === true);
      });
    }

    // Determine which flares to expire
    const toExpire = pendingSnap.docs.filter((d) => {
      const data          = d.data();
      const senderAtResort    = isAtResortMap.get(data.fromUserId as string) ?? false;
      const recipientAtResort = isAtResortMap.get(data.toUserId   as string) ?? false;
      const olderThan24h  =
        ((data.createdAt as admin.firestore.Timestamp | undefined)?.toMillis() ?? 0) < cutoffMs;

      return !senderAtResort || !recipientAtResort || olderThan24h;
    });

    if (toExpire.length === 0) {
      logger.info("expireStaleFlares: no flares to expire");
      return;
    }

    // Batch-update in groups of 500 (Firestore batch limit)
    const BATCH_SIZE = 500;
    for (let i = 0; i < toExpire.length; i += BATCH_SIZE) {
      const batch = db.batch();
      toExpire.slice(i, i + BATCH_SIZE).forEach((d) => {
        batch.update(d.ref, { status: "expired" });
      });
      await batch.commit();
    }

    logger.info(`expireStaleFlares: expired ${toExpire.length} flare(s)`);
  },
);

// ─── 5. resetDailyFlares ─────────────────────────────────────────────────────
//
// Runs daily at midnight PST.
// Resets every user's flaresRemaining to 10.

export const resetDailyFlares = onSchedule(
  {
    schedule: "0 0 * * *",
    timeZone: "America/Los_Angeles",
  },
  async () => {
    const usersSnap = await db.collection("users").get();

    if (usersSnap.empty) {
      logger.info("resetDailyFlares: no users found");
      return;
    }

    const BATCH_SIZE = 500;
    for (let i = 0; i < usersSnap.docs.length; i += BATCH_SIZE) {
      const batch = db.batch();
      usersSnap.docs.slice(i, i + BATCH_SIZE).forEach((d) => {
        batch.update(d.ref, { flaresRemaining: 10 });
      });
      await batch.commit();
    }

    logger.info(`resetDailyFlares: reset ${usersSnap.docs.length} user(s)`);
  },
);

// ─── 6. cleanupPastPlannedDates ───────────────────────────────────────────────
//
// Runs daily at 2:00 AM PST.
// Removes any past dates from every user's plannedDates array (objects) and
// the denormalized plannedDateStrings array used for Firestore queries.

interface PlannedDateDoc {
  date: string;
  groupSize: number;
}

export const cleanupPastPlannedDates = onSchedule(
  {
    schedule: "0 2 * * *",
    timeZone: "America/Los_Angeles",
  },
  async () => {
    // Compute today's date string in PST
    const pstNow = new Date(
      new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" }),
    );
    const todayStr = [
      pstNow.getFullYear(),
      String(pstNow.getMonth() + 1).padStart(2, "0"),
      String(pstNow.getDate()).padStart(2, "0"),
    ].join("-");

    const usersSnap = await db.collection("users").get();

    if (usersSnap.empty) {
      logger.info("cleanupPastPlannedDates: no users found");
      return;
    }

    let updatedCount = 0;
    const BATCH_SIZE = 500;

    for (let i = 0; i < usersSnap.docs.length; i += BATCH_SIZE) {
      const batch    = db.batch();
      let hasUpdates = false;

      usersSnap.docs.slice(i, i + BATCH_SIZE).forEach((d) => {
        const raw = (d.data().plannedDates ?? []) as (string | PlannedDateDoc)[];

        // Normalize: handle old string[] format and new PlannedDate[] format
        const normalized: PlannedDateDoc[] = raw.map((item) =>
          typeof item === "string" ? { date: item, groupSize: 1 } : item,
        );

        const upcoming = normalized.filter((entry) => entry.date >= todayStr);

        if (upcoming.length !== normalized.length) {
          const upcomingStrings = upcoming.map((e) => e.date);
          batch.update(d.ref, {
            plannedDates:       upcoming,
            plannedDateStrings: upcomingStrings,
          });
          hasUpdates = true;
          updatedCount++;
        }
      });

      if (hasUpdates) await batch.commit();
    }

    logger.info(
      `cleanupPastPlannedDates: cleaned ${updatedCount} user(s) — today is ${todayStr}`,
    );
  },
);

// ─── 7. deleteAccountData ─────────────────────────────────────────────────────
//
// Callable, invoked by the client right before it deletes the Firebase Auth
// user. Runs with Admin SDK so it can remove data the client is not allowed to
// touch (chats, messages, flares) — the Firestore rules deny all of those.
//
// Removes, for the calling uid:
//   users/{uid}, skiSessions (+ runs), flares (both directions),
//   chats (both participants) + messages, blocks (both directions),
//   reports (filed by and against), RTDB liveLocations subtrees,
//   Storage objects under users/{uid}/
//
// Idempotent: re-running after a partial failure finishes the remainder.

const DELETE_CHUNK_SIZE = 400;

async function deleteRefs(refs: admin.firestore.DocumentReference[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < refs.length; i += DELETE_CHUNK_SIZE) {
    const batch = db.batch();
    refs.slice(i, i + DELETE_CHUNK_SIZE).forEach((ref) => batch.delete(ref));
    await batch.commit();
    deleted += Math.min(DELETE_CHUNK_SIZE, refs.length - i);
  }
  return deleted;
}

export const deleteAccountData = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError("unauthenticated", "You must be signed in to delete your account.");
  }
  if ((request.data as { confirm?: string } | undefined)?.confirm !== "DELETE") {
    throw new HttpsError("invalid-argument", "Pass { confirm: 'DELETE' } to confirm.");
  }

  const counts = {
    sessions: 0, runs: 0, flares: 0, chats: 0, messages: 0,
    blocks: 0, reports: 0, photosPrefix: `users/${uid}/`,
  };

  try {
    // ── Ski sessions (+ their runs subcollection) ───────────────────────────
    const sessions = await db.collection("skiSessions").where("userId", "==", uid).get();
    for (const session of sessions.docs) {
      const runs = await session.ref.collection("runs").get();
      counts.runs += await deleteRefs(runs.docs.map((d) => d.ref));
      await session.ref.delete();
      counts.sessions++;
    }

    // ── Flares, both directions ─────────────────────────────────────────────
    const [sentFlares, receivedFlares] = await Promise.all([
      db.collection("flares").where("fromUserId", "==", uid).get(),
      db.collection("flares").where("toUserId", "==", uid).get(),
    ]);
    counts.flares = await deleteRefs(
      [...sentFlares.docs, ...receivedFlares.docs].map((d) => d.ref),
    );

    // ── Chats (delete messages first) + their live-location subtrees ────────
    const chats = await db.collection("chats").where("participants", "array-contains", uid).get();
    const liveLocations = admin.database().ref("liveLocations");
    for (const chat of chats.docs) {
      const messages = await chat.ref.collection("messages").get();
      counts.messages += await deleteRefs(messages.docs.map((d) => d.ref));
      await chat.ref.delete();
      counts.chats++;
      await liveLocations.child(chat.id).remove().catch((err) => {
        logger.warn(`deleteAccountData: RTDB cleanup failed for chat ${chat.id}`, err);
      });
    }

    // ── Blocks and reports, both directions ─────────────────────────────────
    const blockQueries = await Promise.all([
      db.collection("blocks").where("blockerUserId", "==", uid).get(),
      db.collection("blocks").where("blockedUserId", "==", uid).get(),
    ]);
    counts.blocks = await deleteRefs(
      blockQueries.flatMap((snap) => snap.docs.map((d) => d.ref)),
    );

    const reportQueries = await Promise.all([
      db.collection("reports").where("reporterUserId", "==", uid).get(),
      db.collection("reports").where("reportedUserId", "==", uid).get(),
    ]);
    counts.reports = await deleteRefs(
      reportQueries.flatMap((snap) => snap.docs.map((d) => d.ref)),
    );

    // ── Profile photos then the profile document itself ─────────────────────
    try {
      await admin.storage().bucket().deleteFiles({ prefix: counts.photosPrefix });
    } catch (err) {
      logger.warn(`deleteAccountData: storage cleanup failed for ${uid}`, err);
    }

    await db.collection("users").doc(uid).delete();

    // Delete the Auth account last, with Admin privileges. Doing it here (rather
    // than with the client SDK) avoids Firebase's requires-recent-login dead end,
    // which previously stranded users with data deleted but an account intact.
    try {
      await admin.auth().deleteUser(uid);
    } catch (err) {
      if ((err as { code?: string })?.code !== "auth/user-not-found") throw err;
    }

    logger.info(`deleteAccountData: deleted account ${uid}`, counts);
    return { ok: true, uid, deleted: counts };
  } catch (err) {
    logger.error(`deleteAccountData: failed for ${uid}`, err);
    throw new HttpsError("internal", "Account data deletion failed. Please retry.");
  }
});

