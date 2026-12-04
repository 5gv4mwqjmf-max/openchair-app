/**
 * Inbox — off-mountain.
 *
 * Chats persist after you leave the mountain, so matches stay reachable from
 * anywhere. The screen is shared with the on-mountain route; it disables the
 * composer itself unless the profile's isAtResort flag is true (the Firestore
 * rules enforce the same thing server-side).
 */

export { default } from '../(on-mountain)/inbox';
