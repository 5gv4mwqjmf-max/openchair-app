/**
 * Upcoming Board — Off-Mountain
 *
 * Shows who is planning to visit Crystal Mountain on upcoming dates.
 * Flares CAN be sent from this screen (source='upcoming') even when off-mountain.
 * The current user can mark their own planned dates via the "I'm Going" calendar picker.
 *
 * Firestore queries:
 *   - users where resortId == 'crystal-mountain-wa'
 *     AND plannedDateStrings array-contains-any [next 10 dates]   limit 50
 *   - Same for days 11–14 (second query, array-contains-any max = 10)
 *
 * Required composite index:
 *   Collection: users
 *   Fields: resortId (ASC), plannedDateStrings (ARRAY)
 */

import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Alert,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import {
  collection, query, where, getDocs,
  doc, updateDoc, limit,
} from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useProfile, UserProfile, PlannedDate } from '@/src/context/ProfileContext';
import { useAuth } from '@/src/context/AuthContext';
import { useAppContext } from '@/src/context/AppContext';
import { RESORT_BY_ID } from '@/src/data/resorts';
import { ProfilePreviewModal } from '@/src/components/ProfilePreviewModal';
import { FlarePickerModal } from '@/src/components/FlarePickerModal';
import { MatchModal } from '@/src/components/MatchModal';
import {
  FilterModal,
  ActiveFilters,
  DEFAULT_FILTERS,
  countActiveFilters,
  applyFilters,
} from '@/src/components/FilterModal';

// ─── Date helpers ─────────────────────────────────────────────────────────────

function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayStr(): string {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return toDateStr(t);
}

function getUpcomingDates(days = 14): string[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return toDateStr(d);
  });
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_ABBREVS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function formatDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (date.getTime() === today.getTime())    return 'Today';
  if (date.getTime() === tomorrow.getTime()) return 'Tomorrow';
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return `${days[date.getDay()]}, ${MONTH_NAMES[date.getMonth()]} ${date.getDate()}`;
}

function buildCalendarCells(year: number, month: number): (number | null)[] {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const cells: (number | null)[] = Array(firstDayOfWeek).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

// ─── Types ────────────────────────────────────────────────────────────────────

type DateEntry = { date: string; others: UserProfile[] };

// ─── Screen ───────────────────────────────────────────────────────────────────

const CELL_SIZE = Math.floor((Dimensions.get('window').width - 48) / 7);

export default function UpcomingScreen() {
  const { userProfile } = useProfile();
  const { authState } = useAuth();
  const { gridMode } = useAppContext();
  const resortId   = userProfile?.resortId ?? 'crystal-mountain-wa';
  const resortName = RESORT_BY_ID[resortId]?.name ?? 'Crystal Mountain';

  const [dateEntries, setDateEntries] = useState<DateEntry[]>([]);
  const [boardLoading, setBoardLoading] = useState(true);

  // Calendar modal
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [calYear, setCalYear]   = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [draftDates, setDraftDates] = useState<PlannedDate[]>([]);
  const [draftGroupSize, setDraftGroupSize] = useState(1);
  const [saving, setSaving] = useState(false);

  // Profile preview
  const [previewUser, setPreviewUser] = useState<UserProfile | null>(null);

  // Flare picker (allowed from upcoming board even when off-mountain)
  const [flareTarget, setFlareTarget] = useState<UserProfile | null>(null);

  // Match celebration
  const [matchInfo, setMatchInfo] = useState<{
    chatId: string; targetName: string; targetPhoto?: string;
  } | null>(null);

  // Filters
  const [filters, setFilters] = useState<ActiveFilters>(DEFAULT_FILTERS);
  const [filterVisible, setFilterVisible] = useState(false);
  const filterCount = countActiveFilters(filters, gridMode);

  // ── Fetch board data ────────────────────────────────────────────────────────

  const fetchBoard = useCallback(async () => {
    const upcoming = getUpcomingDates(14);
    const batch1 = upcoming.slice(0, 10);
    const batch2 = upcoming.slice(10);     // 4 dates — within array-contains-any limit

    try {
      const promises = [
        getDocs(query(
          collection(db, 'users'),
          where('resortId', '==', resortId),
          where('plannedDateStrings', 'array-contains-any', batch1),
          limit(50),
        )),
      ];
      if (batch2.length) {
        promises.push(getDocs(query(
          collection(db, 'users'),
          where('resortId', '==', resortId),
          where('plannedDateStrings', 'array-contains-any', batch2),
          limit(50),
        )));
      }

      const myUid = authState?.uid;
      const [snapshots, blockedByMe, blockedMe] = await Promise.all([
        Promise.all(promises),
        myUid
          ? getDocs(query(collection(db, 'blocks'), where('blockerUserId', '==', myUid)))
          : Promise.resolve(null),
        myUid
          ? getDocs(query(collection(db, 'blocks'), where('blockedUserId', '==', myUid)))
          : Promise.resolve(null),
      ]);

      const blockedUids = new Set<string>();
      blockedByMe?.docs.forEach((d) => blockedUids.add(d.data().blockedUserId as string));
      blockedMe?.docs.forEach((d) => blockedUids.add(d.data().blockerUserId as string));

      // Deduplicate users across both query results
      const usersById = new Map<string, UserProfile>();
      for (const snap of snapshots) {
        snap.docs.forEach((d) => {
          if (!usersById.has(d.id)) {
            usersById.set(d.id, { id: d.id, ...d.data() } as UserProfile);
          }
        });
      }

      // Group each user's planned dates into the board
      const dateMap: Record<string, UserProfile[]> = {};
      for (const user of usersById.values()) {
        for (const entry of (user.plannedDates ?? [])) {
          const dateStr = typeof entry === 'string' ? entry : entry.date;
          if (!upcoming.includes(dateStr)) continue;
          // Exclude self and blocked users
          if (user.id === authState?.uid) continue;
          if (blockedUids.has(user.id)) continue;
          if (!dateMap[dateStr]) dateMap[dateStr] = [];
          dateMap[dateStr].push(user);
        }
      }

      // Ensure the current user's own planned dates always appear as rows
      for (const entry of (userProfile?.plannedDates ?? [])) {
        if (upcoming.includes(entry.date) && !dateMap[entry.date]) {
          dateMap[entry.date] = [];
        }
      }

      const entries: DateEntry[] = Object.entries(dateMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, others]) => ({ date, others }));

      setDateEntries(entries);
    } catch (err) {
      if (__DEV__) console.error('Upcoming board fetch error:', err);
    }
  }, [authState?.uid, userProfile?.plannedDates?.map((d) => d.date).join(',')]);

  useEffect(() => {
    setBoardLoading(true);
    fetchBoard()
      .catch((err) => { if (__DEV__) console.error('Upcoming board unexpected error:', err); })
      .finally(() => setBoardLoading(false));
  }, [fetchBoard]);

  // ── Calendar modal ─────────────────────────────────────────────────────────

  function openCalendar() {
    setDraftDates([...(userProfile?.plannedDates ?? [])]);
    setDraftGroupSize(1);
    const now = new Date();
    setCalYear(now.getFullYear());
    setCalMonth(now.getMonth());
    setCalendarVisible(true);
  }

  function toggleDraftDate(dateStr: string) {
    setDraftDates((prev) => {
      const exists = prev.find((d) => d.date === dateStr);
      if (exists) return prev.filter((d) => d.date !== dateStr);
      return [...prev, { date: dateStr, groupSize: draftGroupSize }];
    });
  }

  function handleGroupSizeChange(newSize: number) {
    setDraftGroupSize(newSize);
    setDraftDates((prev) => prev.map((d) => ({ ...d, groupSize: newSize })));
  }

  function prevMonth() {
    if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); }
    else setCalMonth((m) => m - 1);
  }
  function nextMonth() {
    if (calMonth === 11) { setCalMonth(0);  setCalYear((y) => y + 1); }
    else setCalMonth((m) => m + 1);
  }

  const canGoPrev = (() => {
    const now = new Date();
    return !(calYear === now.getFullYear() && calMonth <= now.getMonth());
  })();

  async function saveDates() {
    if (!authState?.uid) return;
    setSaving(true);
    try {
      const plannedDateStrings = draftDates.map((d) => d.date);
      await updateDoc(doc(db, 'users', authState.uid), {
        plannedDates: draftDates,
        plannedDateStrings,
      });
      setCalendarVisible(false);
    } catch {
      Alert.alert('Error', 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  // ── Render helpers ─────────────────────────────────────────────────────────

  const today = todayStr();
  const myDateSet = new Set(userProfile?.plannedDates?.map((d) => d.date) ?? []);
  const calCells = buildCalendarCells(calYear, calMonth);

  // ── Date entry row ─────────────────────────────────────────────────────────

  function renderDateEntry({ item }: { item: DateEntry }) {
    const isMyDate = myDateSet.has(item.date);
    const myEntry = userProfile?.plannedDates?.find((d) => d.date === item.date);
    const myGroupSize = myEntry?.groupSize ?? 1;

    const filteredOthers = applyFilters(item.others, filters, gridMode, item.date);

    return (
      <View style={styles.dateSection}>

        {/* Date header */}
        <View style={styles.dateHeader}>
          <Text style={styles.dateLabelText}>{formatDateLabel(item.date)}</Text>
          {isMyDate && (
            <View style={styles.imGoingBadge}>
              <Text style={styles.imGoingText}>
                {myGroupSize > 1 ? `✓ Going (+${myGroupSize - 1})` : '✓ Going solo'}
              </Text>
            </View>
          )}
        </View>

        {/* User thumbnails */}
        {filteredOthers.length === 0 && item.others.length === 0 ? (
          <Text style={styles.beFirstText}>
            {isMyDate
              ? 'No one else yet — share the app!'
              : 'No one marked this date yet.'}
          </Text>
        ) : filteredOthers.length === 0 ? (
          <Text style={styles.beFirstText}>No matches for current filters.</Text>
        ) : (
          <FlatList
            data={filteredOthers}
            keyExtractor={(u) => u.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbnailRow}
            removeClippedSubviews
            renderItem={({ item: user }) => {
              const theirEntry = user.plannedDates?.find((d) => d.date === item.date);
              const theirGroupSize = theirEntry?.groupSize ?? 1;

              return (
                <TouchableOpacity
                  style={styles.thumbnailItem}
                  onPress={() => setPreviewUser(user)}
                  activeOpacity={0.8}
                >
                  {user.photos?.[0] ? (
                    <Image
                      source={{ uri: user.photos[0] }}
                      style={styles.thumbnailPhoto}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <View style={[styles.thumbnailPhoto, styles.thumbnailPlaceholder]}>
                      <Text style={styles.thumbnailInitial}>
                        {user.displayName?.[0] ?? '?'}
                      </Text>
                    </View>
                  )}
                  {/* Group badge */}
                  {theirGroupSize > 1 ? (
                    <View style={styles.groupBadge}>
                      <Text style={styles.groupBadgeText}>👥 +{theirGroupSize - 1}</Text>
                    </View>
                  ) : (
                    <View style={[styles.groupBadge, styles.soloBadge]}>
                      <Text style={styles.soloBadgeText}>Solo</Text>
                    </View>
                  )}
                  <Text style={styles.thumbnailName} numberOfLines={1}>
                    {user.displayName}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>
    );
  }

  // ── Main render ────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.container} edges={['top']}>

      {/* Off-mountain banner */}
      <View style={styles.offMountainBanner}>
        <Text style={styles.offMountainText}>
          🏔  You're off-mountain — plan ahead and send Flares from here
        </Text>
      </View>

      {/* Header row */}
      <View style={styles.screenHeader}>
        <Text style={styles.screenTitle}>Upcoming</Text>
        <View style={styles.headerActions}>
          {/* Filter icon */}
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

          <TouchableOpacity style={styles.goingButton} onPress={openCalendar} activeOpacity={0.8}>
            <Text style={styles.goingButtonText}>I'm Going  →</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Board content */}
      {boardLoading ? (
        <ActivityIndicator style={styles.loader} color="#7EB6D9" size="large" />
      ) : dateEntries.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>🎿</Text>
          <Text style={styles.emptyTitle}>No trips planned yet</Text>
          <Text style={styles.emptySubtitle}>
            Tap "I'm Going" to mark your {resortName} dates and see who else is going.
          </Text>
          <TouchableOpacity style={styles.emptyButton} onPress={openCalendar}>
            <Text style={styles.emptyButtonText}>Mark My Dates</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={dateEntries}
          keyExtractor={(item) => item.date}
          renderItem={renderDateEntry}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
        />
      )}

      {/* ── Calendar Picker Modal ────────────────────────────────────────── */}
      <Modal visible={calendarVisible} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.calendarContainer} edges={['top']}>

          {/* Modal header */}
          <View style={styles.calendarHeader}>
            <TouchableOpacity onPress={() => setCalendarVisible(false)}>
              <Text style={styles.calendarCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.calendarTitle}>I'm Going</Text>
            <TouchableOpacity onPress={saveDates} disabled={saving}>
              {saving
                ? <ActivityIndicator color="#7EB6D9" size="small" />
                : <Text style={styles.calendarDone}>Done</Text>}
            </TouchableOpacity>
          </View>

          <Text style={styles.calendarHint}>
            Tap dates you plan to visit {resortName}
          </Text>

          {/* Group size stepper */}
          <View style={styles.groupSizeRow}>
            <Text style={styles.groupSizeLabel}>Group size</Text>
            <View style={styles.groupStepper}>
              <TouchableOpacity
                style={[styles.stepperBtn, draftGroupSize <= 1 && styles.stepperBtnDisabled]}
                onPress={() => handleGroupSizeChange(Math.max(1, draftGroupSize - 1))}
                disabled={draftGroupSize <= 1}
                activeOpacity={0.7}
              >
                <Text style={[styles.stepperBtnText, draftGroupSize <= 1 && styles.stepperBtnTextDisabled]}>−</Text>
              </TouchableOpacity>
              <Text style={styles.stepperValue}>
                {draftGroupSize === 1 ? '1 (just me)' : `${draftGroupSize} total`}
              </Text>
              <TouchableOpacity
                style={[styles.stepperBtn, draftGroupSize >= 10 && styles.stepperBtnDisabled]}
                onPress={() => handleGroupSizeChange(Math.min(10, draftGroupSize + 1))}
                disabled={draftGroupSize >= 10}
                activeOpacity={0.7}
              >
                <Text style={[styles.stepperBtnText, draftGroupSize >= 10 && styles.stepperBtnTextDisabled]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Month navigation */}
          <View style={styles.monthNav}>
            <TouchableOpacity
              onPress={prevMonth}
              disabled={!canGoPrev}
              style={styles.monthArrowBtn}
            >
              <Text style={[styles.monthArrow, !canGoPrev && styles.monthArrowDisabled]}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.monthLabel}>{MONTH_NAMES[calMonth]} {calYear}</Text>
            <TouchableOpacity onPress={nextMonth} style={styles.monthArrowBtn}>
              <Text style={styles.monthArrow}>›</Text>
            </TouchableOpacity>
          </View>

          {/* Day-of-week headers */}
          <View style={styles.dayHeaderRow}>
            {DAY_ABBREVS.map((d) => (
              <Text key={d} style={styles.dayHeaderText}>{d}</Text>
            ))}
          </View>

          {/* Calendar grid */}
          <View style={styles.calendarGrid}>
            {calCells.map((day, idx) => {
              if (!day) return <View key={`gap-${idx}`} style={styles.calCell} />;

              const dateStr = toDateStr(new Date(calYear, calMonth, day));
              const isPast    = dateStr < today;
              const isToday   = dateStr === today;
              const isSelected = draftDates.some((d) => d.date === dateStr);

              return (
                <TouchableOpacity
                  key={dateStr}
                  style={[
                    styles.calCell,
                    isSelected  && styles.calCellSelected,
                    isToday && !isSelected && styles.calCellToday,
                  ]}
                  onPress={() => toggleDraftDate(dateStr)}
                  disabled={isPast}
                  activeOpacity={0.7}
                >
                  <Text style={[
                    styles.calDayText,
                    isPast     && styles.calDayPast,
                    isSelected && styles.calDaySelected,
                    isToday && !isSelected && styles.calDayToday,
                  ]}>
                    {day}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {draftDates.length > 0 && (
            <Text style={styles.selectedCount}>
              {draftDates.length} date{draftDates.length !== 1 ? 's' : ''} selected
              {draftGroupSize > 1 ? ` · going with ${draftGroupSize - 1} friend${draftGroupSize - 1 !== 1 ? 's' : ''}` : ' · going solo'}
            </Text>
          )}
        </SafeAreaView>
      </Modal>

      {/* ── Filter Modal ─────────────────────────────────────────────────── */}
      <FilterModal
        visible={filterVisible}
        filters={filters}
        mode={gridMode}
        showGroupSize
        onApply={setFilters}
        onClose={() => setFilterVisible(false)}
      />

      {/* ── Profile Preview Modal ─────────────────────────────────────────── */}
      {previewUser && (
        <ProfilePreviewModal
          profile={previewUser}
          visible={!!previewUser}
          onClose={() => setPreviewUser(null)}
          showFlareButton
          onSendFlare={() => {
            setFlareTarget(previewUser);
            setPreviewUser(null);
          }}
        />
      )}

      {/* ── Flare Picker (source='upcoming' bypasses isAtResort check) ───── */}
      {flareTarget && (
        <FlarePickerModal
          visible={!!flareTarget}
          target={flareTarget}
          mode={gridMode}
          senderId={authState?.uid ?? ''}
          source="upcoming"
          onClose={() => setFlareTarget(null)}
          onMatch={(chatId, targetName) => {
            setMatchInfo({
              chatId,
              targetName,
              targetPhoto: flareTarget.photos?.[0],
            });
            setFlareTarget(null);
          }}
        />
      )}

      {/* ── Match Celebration ─────────────────────────────────────────────── */}
      {matchInfo && (
        <MatchModal
          visible={!!matchInfo}
          targetName={matchInfo.targetName}
          targetPhoto={matchInfo.targetPhoto}
          onClose={() => setMatchInfo(null)}
          onGoToInbox={() => {
            setMatchInfo(null);
          }}
        />
      )}

    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },

  // Off-mountain banner
  offMountainBanner: {
    backgroundColor: '#EDF5FB',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#D4E8F5',
  },
  offMountainText: {
    fontSize: 13,
    color: '#3A7CA5',
    textAlign: 'center',
    fontWeight: '500',
  },

  // Screen header
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  screenTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  goingButton: {
    backgroundColor: '#7EB6D9',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
  },
  goingButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  loader: { marginTop: 60 },

  // Empty state
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyEmoji:    { fontSize: 52 },
  emptyTitle:    { fontSize: 20, fontWeight: '700', color: '#2D3436' },
  emptySubtitle: { fontSize: 15, color: '#636E72', textAlign: 'center', lineHeight: 22 },
  emptyButton: {
    marginTop: 8,
    backgroundColor: '#7EB6D9',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 20,
  },
  emptyButtonText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },

  // Board list
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 32,
    gap: 24,
  },

  // Date sections
  dateSection: { gap: 10 },
  dateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateLabelText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#2D3436',
    flex: 1,
  },
  imGoingBadge: {
    backgroundColor: '#81C9A3',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  imGoingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  beFirstText: {
    fontSize: 14,
    color: '#B2BEC3',
    paddingLeft: 2,
  },

  // Thumbnails
  thumbnailRow: {
    gap: 12,
  },
  thumbnailItem: {
    alignItems: 'center',
    width: 72,
  },
  thumbnailPhoto: {
    width: 64,
    height: 80,
    borderRadius: 12,
  },
  thumbnailPlaceholder: {
    backgroundColor: '#EDF0F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailInitial: {
    fontSize: 24,
    color: '#B2BEC3',
  },
  thumbnailName: {
    fontSize: 12,
    color: '#636E72',
    marginTop: 5,
    width: 72,
    textAlign: 'center',
  },
  groupBadge: {
    backgroundColor: '#EDF5FB',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },
  groupBadgeText: {
    fontSize: 11,
    color: '#3A7CA5',
    fontWeight: '600',
  },
  soloBadge: {
    backgroundColor: '#E8F5E9',
  },
  soloBadgeText: {
    fontSize: 11,
    color: '#2E7D32',
    fontWeight: '600',
  },

  // Calendar modal
  calendarContainer: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  calendarCancel: { fontSize: 16, color: '#636E72' },
  calendarTitle:  { fontSize: 17, fontWeight: '600', color: '#2D3436' },
  calendarDone:   { fontSize: 16, color: '#7EB6D9', fontWeight: '600' },
  calendarHint: {
    fontSize: 14,
    color: '#636E72',
    textAlign: 'center',
    paddingHorizontal: 24,
    paddingBottom: 12,
  },

  // Group size stepper
  groupSizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  groupSizeLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2D3436',
  },
  groupStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDF0F2',
    borderRadius: 12,
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7EB6D9',
  },
  stepperBtnDisabled: { backgroundColor: '#DDE1E4' },
  stepperBtnText: { fontSize: 20, fontWeight: '500', color: '#FFFFFF', lineHeight: 24 },
  stepperBtnTextDisabled: { color: '#B2BEC3' },
  stepperValue: {
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
    color: '#2D3436',
    minWidth: 90,
    textAlign: 'center',
  },

  // Month nav
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginBottom: 12,
  },
  monthArrowBtn: { padding: 4 },
  monthArrow:         { fontSize: 28, color: '#7EB6D9', fontWeight: '300' },
  monthArrowDisabled: { color: '#DDE1E4' },
  monthLabel: { fontSize: 17, fontWeight: '600', color: '#2D3436' },

  // Day headers
  dayHeaderRow: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    marginBottom: 4,
  },
  dayHeaderText: {
    width: CELL_SIZE,
    textAlign: 'center',
    fontSize: 12,
    color: '#B2BEC3',
    fontWeight: '500',
  },

  // Calendar grid
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 24,
  },
  calCell: {
    width: CELL_SIZE,
    height: CELL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calCellSelected: {
    backgroundColor: '#7EB6D9',
    borderRadius: CELL_SIZE / 2,
  },
  calCellToday: {
    borderWidth: 1.5,
    borderColor: '#7EB6D9',
    borderRadius: CELL_SIZE / 2,
  },
  calDayText:     { fontSize: 16, color: '#2D3436' },
  calDayPast:     { color: '#DDE1E4' },
  calDaySelected: { color: '#FFFFFF', fontWeight: '600' },
  calDayToday:    { color: '#7EB6D9', fontWeight: '600' },

  selectedCount: {
    fontSize: 13,
    color: '#7EB6D9',
    textAlign: 'center',
    marginTop: 16,
  },
});
