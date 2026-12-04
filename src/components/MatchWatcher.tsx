/**
 * MatchWatcher — surfaces a mutual-Flare match wherever the user is.
 *
 * Match creation is server-side (onFlareMatch writes status='matched' + chatId
 * onto both flare docs and creates the chat). This component watches for those
 * matched flares and celebrates them.
 *
 * Why it lives at screen level rather than inside FlarePickerModal: the picker
 * closes immediately after sending, and a listener owned by it was torn down on
 * unmount — so a match that arrived minutes later was never shown.
 *
 * The first snapshot of each listener is treated as history (a match from three
 * days ago should not pop up on app launch); only flares that become matched
 * while the screen is mounted are celebrated.
 */

import { useEffect, useRef, useState } from 'react';
import {
  collection, doc, getDoc, limit, onSnapshot, orderBy, query, where,
} from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from '@/src/context/AuthContext';
import { MatchModal } from '@/src/components/MatchModal';

interface MatchInfo {
  chatId: string;
  targetName: string;
  targetPhoto?: string;
}

export function MatchWatcher({ onGoToInbox }: { onGoToInbox: () => void }) {
  const { authState } = useAuth();
  const [match, setMatch] = useState<MatchInfo | null>(null);

  const celebratedRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const uid = authState?.uid;
    if (!uid) return;

    // One listener per direction: flares I sent that got matched, and flares
    // sent to me that got matched.
    const directions = [
      { field: 'fromUserId' as const, counterpart: 'toUserId' as const },
      { field: 'toUserId' as const, counterpart: 'fromUserId' as const },
    ];

    const unsubs = directions.map(({ field, counterpart }) => {
      let primed = false;

      const q = query(
        collection(db, 'flares'),
        where(field, '==', uid),
        where('status', '==', 'matched'),
        orderBy('createdAt', 'desc'),
        limit(10),
      );

      return onSnapshot(
        q,
        (snap) => {
          const docs = snap.docs;
          if (!primed) {
            primed = true;
            docs.forEach((d) => celebratedRef.current.add(d.id));
            return;
          }

          const fresh = docs.find((d) => !celebratedRef.current.has(d.id));
          if (!fresh) return;
          celebratedRef.current.add(fresh.id);

          const data = fresh.data();
          const chatId = data.chatId as string | undefined;
          if (!chatId) return;

          void (async () => {
            try {
              const chatSnap = await getDoc(doc(db, 'chats', chatId));
              const info = chatSnap.data()?.participantInfo?.[data[counterpart] as string] as
                | { displayName?: string; photo?: string }
                | undefined;
              if (!mountedRef.current) return;
              setMatch({
                chatId,
                targetName: info?.displayName || 'your match',
                targetPhoto: info?.photo || undefined,
              });
            } catch {
              if (!mountedRef.current) return;
              setMatch({ chatId, targetName: 'your match' });
            }
          })();
        },
        (err) => {
          if (__DEV__) console.warn('[MatchWatcher] listener error:', err);
        },
      );
    });

    return () => unsubs.forEach((u) => u());
  }, [authState?.uid]);

  return (
    <MatchModal
      visible={!!match}
      targetName={match?.targetName ?? ''}
      targetPhoto={match?.targetPhoto}
      onClose={() => setMatch(null)}
      onGoToInbox={() => {
        setMatch(null);
        onGoToInbox();
      }}
    />
  );
}
