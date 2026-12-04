/**
 * Account deletion.
 *
 * The client cannot do this itself: Firestore rules deny clients any delete on
 * users, chats, messages or flares, and Firebase Auth refuses deleteUser()
 * without a recent login. So a single callable (deleteAccountData) purges the
 * profile, photos, sessions, flares, chats, blocks and reports with the Admin
 * SDK, then removes the Auth account. We only clear local auth state afterwards.
 */

import { signOut } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/src/config/firebase';

export async function deleteAccount(): Promise<void> {
  if (!auth.currentUser) throw new Error('Not signed in');

  const callDelete = httpsCallable<{ confirm: string }, { ok: boolean }>(
    getFunctions(app),
    'deleteAccountData',
  );

  await callDelete({ confirm: 'DELETE' });

  // Auth user is gone server-side; drop the local session so RootRedirect
  // returns to the welcome screen.
  await signOut(auth).catch(() => {});
}

/** Human-readable copy for the alert when deletion fails. */
export function describeDeleteError(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('unauthenticated')) {
    return 'Your session expired. Please sign in again and retry.';
  }
  if (message.includes('internal')) {
    return 'Deletion did not finish. Nothing was left half-deleted — please retry.';
  }
  return 'Could not delete account. Please try again.';
}
