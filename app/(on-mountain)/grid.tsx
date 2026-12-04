/**
 * The Grid — On-Mountain main screen.
 *
 * Shows users currently at Crystal Mountain, filterable by Dating or Ski Buddy mode.
 * Uses onSnapshot for real-time updates (users arrive / leave updates the grid live).
 *
 * Required Firestore composite index:
 *   Collection: users
 *   Fields:
 *     isAtResort  ASC
 *     resortId    ASC
 *     lookingFor  ASC
 *     lastSeenAt  DESC
 */

import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  collection, query, where, orderBy, limit, onSnapshot, getDocs,
} from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from '@/src/context/AuthContext';
import { useAppContext } from '@/src/context/AppContext';
import { useLocation } from '@/src/context/LocationContext';
import { RESORT_BY_ID } from '@/src/data/resorts';
import { UserProfile } from '@/src/context/ProfileContext';
import { ProfilePreviewModal } from '@/src/components/ProfilePreviewModal';
import { FlarePickerModal } from '@/src/components/FlarePickerModal';
import { MatchWatcher } from '@/src/components/MatchWatcher';
import {
  FilterModal,
  ActiveFilters,
  DEFAULT_FILTERS,
  countActiveFilters,
  applyFilters,
} from '@/src/components/FilterModal';

// ─── Layout constants ─────────────────────────────────────────────────────────

const SCREEN_WIDTH = Dimensions.get('window').width;
const H_PAD        = 16;
const COL_GAP      = 10;
const CARD_WIDTH   = (SCREEN_WIDTH - H_PAD * 2 - COL_GAP) / 2;
const CARD_HEIGHT  = CARD_WIDTH * (4 / 3);

/**
 * Presence TTL. `isAtResort` is only refreshed while the app is open and the
 * user is actually at the resort, so someone who drove home and closed the app
 * stays flagged until they next launch. Filtering on lastSeenAt keeps the grid
 * honest without a scheduled job.
 */
const PRESENCE_TTL_MS = 45 * 60_000;

// ─── Dating / Buddy toggle ────────────────────────────────────────────────────

interface ToggleProps {
  mode: 'dating' | 'buddy';
  onChange: (mode: 'dating' | 'buddy') => void;
}

function ModeToggle({ mode, onChange }: ToggleProps) {
  return (
    <View style={toggleStyles.container}>
      <TouchableOpacity
        style={[toggleStyles.option, mode === 'dating' && toggleStyles.optionDatingActive]}
        onPress={() => onChange('dating')}
        activeOpacity={0.8}
      >
        <Text style={[toggleStyles.label, mode === 'dating' && toggleStyles.labelDatingActive]}>
          ♥  Dating
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[toggleStyles.option, mode === 'buddy' && toggleStyles.optionBuddyActive]}
        onPress={() => onChange('buddy')}
        activeOpacity={0.8}
      >
        <Text style={[toggleStyles.label, mode === 'buddy' && toggleStyles.labelBuddyActive]}>
          ⛷  Ski Buddy
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const toggleStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#EDF0F2',
    borderRadius: 24,
    padding: 4,
    marginHorizontal: H_PAD,
    marginBottom: 14,
  },
  option: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 20,
    alignItems: 'center',
  },
  optionDatingActive: { backgroundColor: '#F8BBD0' },
  optionBuddyActive:  { backgroundColor: '#80CBC4' },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#B2BEC3',
  },
  labelDatingActive: { color: '#880E4F' },
  labelBuddyActive:  { color: '#004D40' },
});

// ─── Grid card ────────────────────────────────────────────────────────────────

const LEVEL_BADGE: Record<string, { label: string; bg: string; text: string }> = {
  green:       { label: '● Green',         bg: '#E8F5E9', text: '#2E7D32' },
  blue:        { label: '■ Blue',          bg: '#E3F2FD', text: '#1565C0' },
  black:       { label: '◆ Black',         bg: '#2D3436', text: '#FFFFFF' },
  doubleblack: { label: '◆◆ Dbl Black',   bg: '#2D3436', text: '#FFFFFF' },
};

interface GridCardProps {
  user: UserProfile;
  onPress: () => void;
}

function GridCard({ user, onPress }: GridCardProps) {
  const levelStyle = LEVEL_BADGE[user.level] ?? { label: user.level, bg: '#EEE', text: '#333' };

  return (
    <TouchableOpacity
      style={cardStyles.card}
      onPress={onPress}
      activeOpacity={0.9}
    >
      {/* Photo */}
      {user.photos?.[0] ? (
        <Image
          source={{ uri: user.photos[0] }}
          style={cardStyles.photo}
          contentFit="cover"
          transition={200}
        />
      ) : (
        <View style={[cardStyles.photo, cardStyles.photoPlaceholder]}>
          <Text style={cardStyles.photoInitial}>{user.displayName?.[0] ?? '?'}</Text>
        </View>
      )}

      {/* Active indicator */}
      <View style={cardStyles.activeDot} />

      {/* Bottom scrim overlay */}
      <View style={cardStyles.scrim}>
        <Text style={cardStyles.nameText} numberOfLines={1}>{user.displayName}</Text>
        <View style={[cardStyles.levelBadge, { backgroundColor: levelStyle.bg }]}>
          <Text style={[cardStyles.levelText, { color: levelStyle.text }]}>
            {levelStyle.label}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const cardStyles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#EDF0F2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  photo: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  photoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoInitial: {
    fontSize: 40,
    color: '#B2BEC3',
  },
  activeDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#81C9A3',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  scrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 10,
    paddingTop: 24,
    paddingBottom: 10,
    backgroundColor: 'rgba(0,0,0,0.32)',
    gap: 4,
  },
  nameText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  levelBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  levelText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

// ─── Grid screen ──────────────────────────────────────────────────────────────

export default function GridScreen() {
  const { authState }               = useAuth();
  const { gridMode, setGridMode }   = useAppContext();
  const { currentResortId }         = useLocation();
  const resortName = currentResortId ? (RESORT_BY_ID[currentResortId]?.shortName ?? 'the mountain') : 'the mountain';

  const [users,        setUsers]        = useState<UserProfile[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [blockedUids,  setBlockedUids]  = useState<Set<string>>(new Set());

  // Profile detail
  const [selected, setSelected] = useState<UserProfile | null>(null);

  // Flare picker
  const [flareTarget, setFlareTarget] = useState<UserProfile | null>(null);

  // Re-evaluated every minute so stale presence ages off the grid
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Filters
  const [filters, setFilters] = useState<ActiveFilters>(DEFAULT_FILTERS);
  const [filterVisible, setFilterVisible] = useState(false);
  const filterCount = countActiveFilters(filters, gridMode);

  // ── Load block list ───────────────────────────────────────────────────────

  useEffect(() => {
    const myUid = authState?.uid;
    if (!myUid) return;

    async function loadBlocks() {
      const [blockedByMe, blockedMe] = await Promise.all([
        getDocs(query(collection(db, 'blocks'), where('blockerUserId', '==', myUid))),
        getDocs(query(collection(db, 'blocks'), where('blockedUserId', '==', myUid))),
      ]);
      const ids = new Set<string>();
      blockedByMe.docs.forEach((d) => ids.add(d.data().blockedUserId as string));
      blockedMe.docs.forEach((d) => ids.add(d.data().blockerUserId as string));
      setBlockedUids(ids);
    }

    loadBlocks().catch(() => {});
  }, [authState?.uid]);

  // ── Real-time Firestore listener ──────────────────────────────────────────

  useEffect(() => {
    if (!currentResortId) return; // shouldn't happen on this screen, but guard anyway
    setLoading(true);
    setUsers([]);

    const lookingForValues = gridMode === 'dating'
      ? ['date', 'both']
      : ['skibuddy', 'both'];

    const q = query(
      collection(db, 'users'),
      where('isAtResort', '==', true),
      where('resortId',   '==', currentResortId),
      where('lookingFor', 'in', lookingForValues),
      orderBy('lastSeenAt', 'desc'),
      limit(50),
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const fetched = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as UserProfile))
          .filter((u) => u.id !== authState?.uid)
          .filter((u) => !blockedUids.has(u.id));
        setUsers(fetched);
        setLoading(false);
      },
      (err) => {
        if (__DEV__) console.error('Grid query error:', err);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [gridMode, authState?.uid, blockedUids, currentResortId]);

  // ── Render ────────────────────────────────────────────────────────────────

  const presentUsers = users.filter((u) => {
    const seenMs = u.lastSeenAt?.toMillis?.();
    return typeof seenMs === 'number' && now - seenMs <= PRESENCE_TTL_MS;
  });

  const filteredUsers = applyFilters(presentUsers, filters, gridMode);

  const renderCard = useCallback(({ item }: { item: UserProfile }) => (
    <GridCard user={item} onPress={() => setSelected(item)} />
  ), []);

  const keyExtractor = useCallback((item: UserProfile) => item.id, []);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>

      {/* Screen header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>The Grid</Text>
        <View style={styles.headerRight}>
          {!loading && (
            <Text style={styles.countText}>
              {filteredUsers.length} {filteredUsers.length === 1 ? 'person' : 'people'} here
            </Text>
          )}
          <TouchableOpacity
            style={styles.filterButton}
            onPress={() => setFilterVisible(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.filterButtonText}>⚙</Text>
            {filterCount > 0 && (
              <View style={styles.filterCountBadge}>
                <Text style={styles.filterCountText}>{filterCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Dating / Buddy toggle */}
      <ModeToggle mode={gridMode} onChange={setGridMode} />

      {/* Grid content */}
      {loading ? (
        <ActivityIndicator style={styles.loader} color="#7EB6D9" size="large" />
      ) : filteredUsers.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>
            {filterCount > 0 ? '🔍' : (gridMode === 'dating' ? '💙' : '⛷')}
          </Text>
          <Text style={styles.emptyTitle}>
            {filterCount > 0 ? 'No matches' : 'No one here yet'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {filterCount > 0
              ? 'Try adjusting your filters to see more people.'
              : gridMode === 'dating'
                ? `No one looking for dates at ${resortName} right now.`
                : `No ski buddies at ${resortName} right now.`}
            {filterCount === 0 && '\nCheck back soon — be the first one on the mountain!'}
          </Text>
          {filterCount > 0 && (
            <TouchableOpacity
              style={styles.clearFiltersBtn}
              onPress={() => setFilters(DEFAULT_FILTERS)}
            >
              <Text style={styles.clearFiltersBtnText}>Clear filters</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          data={filteredUsers}
          keyExtractor={keyExtractor}
          renderItem={renderCard}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
        />
      )}

      {/* ── Filter Modal ─────────────────────────────────────────────────── */}
      <FilterModal
        visible={filterVisible}
        filters={filters}
        mode={gridMode}
        onApply={setFilters}
        onClose={() => setFilterVisible(false)}
      />

      {/* ── Profile Detail ───────────────────────────────────────────────── */}
      {selected && (
        <ProfilePreviewModal
          profile={selected}
          visible={!!selected}
          onClose={() => setSelected(null)}
          showFlareButton
          onSendFlare={() => {
            setFlareTarget(selected);
            setSelected(null);
          }}
        />
      )}

      {/* ── Flare Picker ─────────────────────────────────────────────────── */}
      {flareTarget && (
        <FlarePickerModal
          visible={!!flareTarget}
          target={flareTarget}
          mode={gridMode}
          senderId={authState?.uid ?? ''}
          resortId={currentResortId ?? undefined}
          onClose={() => setFlareTarget(null)}
        />
      )}

      {/* ── Match Celebration (listens for any newly matched flare) ──────── */}
      <MatchWatcher onGoToInbox={() => router.navigate('/(on-mountain)/inbox')} />

    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: H_PAD,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  countText: {
    fontSize: 13,
    color: '#81C9A3',
    fontWeight: '600',
  },
  filterButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EDF0F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonText: {
    fontSize: 17,
    color: '#636E72',
  },
  filterCountBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#F4A896',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  filterCountText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  clearFiltersBtn: {
    marginTop: 8,
    backgroundColor: '#EDF0F2',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 16,
  },
  clearFiltersBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#636E72',
  },
  loader: { marginTop: 60 },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyEmoji:    { fontSize: 52 },
  emptyTitle:    { fontSize: 20, fontWeight: '700', color: '#2D3436' },
  emptySubtitle: { fontSize: 14, color: '#636E72', textAlign: 'center', lineHeight: 21 },
  listContent: {
    paddingHorizontal: H_PAD,
    paddingBottom: 32,
    gap: COL_GAP,
  },
  row: {
    gap: COL_GAP,
  },
});
