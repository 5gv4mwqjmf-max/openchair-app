import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useProfile } from '@/src/context/ProfileContext';
import { SnowStatBadge } from '@/src/components/SnowStatBadge';
import { useSkiStats } from '@/src/context/SkiStatsContext';
import { DailySummaryModal } from '@/src/components/DailySummaryModal';
import { EditProfileModal } from '@/src/components/EditProfileModal';

const PLANNED_DATE_LIMIT = 5;

export default function MyProfileScreen() {
  const { userProfile } = useProfile();
  const [editVisible, setEditVisible] = useState(false);
  const {
    isTracking, trackingEnabled, trackingPaused,
    pauseTracking, resumeTracking,
    todayStats, activityState, currentLocationName,
    showDailySummary, setShowDailySummary, finalStats,
  } = useSkiStats();

  if (!userProfile) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ActivityIndicator style={styles.loader} color="#7EB6D9" size="large" />
      </SafeAreaView>
    );
  }

  // Show only upcoming dates (today or later), sorted ascending
  const today = new Date().toISOString().split('T')[0];
  const upcomingDates = (userProfile.plannedDates ?? [])
    .filter((d) => d.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, PLANNED_DATE_LIMIT);

  function getActivityLabel(state: string): string {
    const base: Record<string, string> = {
      SKIING_RUN:   'Skiing',
      RIDING_LIFT:  'On lift',
      AT_LODGE:     'At lodge',
      TRAVERSING:   'Traversing',
      UNKNOWN:      'Tracking…',
    };
    const label = base[state] ?? 'Tracking…';
    if (currentLocationName) return `${label} — ${currentLocationName}`;
    return label;
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Daily summary modal — shown automatically after stopping */}
      {finalStats && (
        <DailySummaryModal
          visible={showDailySummary}
          stats={finalStats}
          onClose={() => setShowDailySummary(false)}
        />
      )}
      {userProfile && (
        <EditProfileModal
          visible={editVisible}
          profile={userProfile}
          onClose={() => setEditVisible(false)}
        />
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* ── Photos ─────────────────────────────────────────────────────── */}
        <View style={styles.photoGrid}>

          {/* Primary photo */}
          {userProfile.photos?.[0] ? (
            <Image
              source={{ uri: userProfile.photos[0] }}
              style={styles.primaryPhoto}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <View style={[styles.primaryPhoto, styles.photoPlaceholder]}>
              <Text style={styles.photoPlaceholderText}>
                {userProfile.displayName?.[0] ?? '?'}
              </Text>
            </View>
          )}

          {/* Secondary photos */}
          {userProfile.photos?.length > 1 && (
            <View style={styles.secondaryPhotoCol}>
              {userProfile.photos.slice(1).map((uri, i) => (
                <Image
                  key={i}
                  source={{ uri }}
                  style={styles.secondaryPhoto}
                  contentFit="cover"
                  transition={200}
                />
              ))}
            </View>
          )}
        </View>

        {/* Active on-mountain indicator */}
        <View style={styles.activeRow}>
          <View style={styles.activeDot} />
          <Text style={styles.activeText}>On the mountain now</Text>
        </View>

        {/* ── Name & Edit ─────────────────────────────────────────────────── */}
        <View style={styles.nameRow}>
          <Text style={styles.nameText}>
            {userProfile.displayName}, {userProfile.age}
          </Text>
          <TouchableOpacity style={styles.editButton} onPress={() => setEditVisible(true)} activeOpacity={0.75}>
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>
        </View>

        {/* ── Snow Stats ──────────────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Snow Stats</Text>
          <View style={styles.badgeRow}>
            <SnowStatBadge type="sport"      value={userProfile.sport} />
            <SnowStatBadge type="stance"     value={userProfile.stance} />
            <SnowStatBadge type="vibe"       value={userProfile.vibe} />
            <SnowStatBadge type="level"      value={userProfile.level} />
            <SnowStatBadge type="lookingFor" value={userProfile.lookingFor} />
          </View>
        </View>

        {/* ── Ski Stats ───────────────────────────────────────────────────── */}
        <View style={styles.section}>
          <View style={styles.statsSectionHeader}>
            <Text style={styles.sectionTitle}>Today's Stats</Text>
            {isTracking && (
              <View style={styles.trackingPill}>
                <View style={styles.trackingDot} />
                <Text style={styles.trackingPillText} numberOfLines={1}>
                  {getActivityLabel(activityState)}
                </Text>
              </View>
            )}
          </View>

          {isTracking ? (
            <>
              <View style={styles.liveStatsGrid}>
                <LiveStat label="Vertical" value={`${Math.round(todayStats.totalVerticalFeet).toLocaleString()} ft`} />
                <LiveStat label="Runs" value={`${todayStats.totalRuns}`} />
                <LiveStat label="Top Speed" value={`${Math.round(todayStats.maxSpeedMph)} mph`} />
                <LiveStat label="Distance" value={`${todayStats.totalDistanceMiles.toFixed(1)} mi`} />
              </View>
              <TouchableOpacity
                style={styles.pauseTrackingBtn}
                onPress={pauseTracking}
                activeOpacity={0.8}
              >
                <Text style={styles.pauseTrackingText}>Pause Tracking</Text>
              </TouchableOpacity>
            </>
          ) : trackingPaused ? (
            <>
              <Text style={styles.pausedNote}>Tracking paused</Text>
              <TouchableOpacity
                style={styles.startTrackingBtn}
                onPress={resumeTracking}
                activeOpacity={0.8}
              >
                <Text style={styles.startTrackingText}>Resume Tracking</Text>
              </TouchableOpacity>
            </>
          ) : trackingEnabled ? (
            <Text style={styles.autoTrackNote}>
              Tracking starts automatically when you're on the mountain
            </Text>
          ) : (
            <Text style={styles.autoTrackNote}>
              Enable ski stats in Settings to track your runs
            </Text>
          )}
        </View>

        {/* ── Planned Dates ───────────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>My Planned Dates</Text>

          {upcomingDates.length === 0 ? (
            <Text style={styles.noDatesText}>
              No upcoming trips marked yet. Tap the Upcoming tab to add dates.
            </Text>
          ) : (
            <View style={styles.dateList}>
              {upcomingDates.map(({ date: dateStr, groupSize }) => {
                const [y, m, d] = dateStr.split('-').map(Number);
                const date = new Date(y, m - 1, d);
                const formatted = date.toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                });
                return (
                  <View key={dateStr} style={styles.dateChip}>
                    <Text style={styles.dateChipText}>{formatted}</Text>
                    {groupSize > 1 ? (
                      <Text style={styles.groupBadge}>👥 +{groupSize - 1}</Text>
                    ) : (
                      <Text style={styles.soloBadge}>Solo</Text>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── LiveStat ─────────────────────────────────────────────────────────────────

function LiveStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={liveStatStyles.tile}>
      <Text style={liveStatStyles.value}>{value}</Text>
      <Text style={liveStatStyles.label}>{label}</Text>
    </View>
  );
}

const liveStatStyles = StyleSheet.create({
  tile: {
    width: '47%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  value: {
    fontSize: 20,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },
  label: {
    fontSize: 11,
    color: '#B2BEC3',
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 3,
  },
});

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  loader: { marginTop: 60 },

  scroll: {
    paddingBottom: 40,
  },

  // Photos
  photoGrid: {
    flexDirection: 'row',
    height: 280,
  },
  primaryPhoto: {
    flex: 2,
  },
  secondaryPhotoCol: {
    flex: 1,
  },
  secondaryPhoto: {
    flex: 1,
  },
  photoPlaceholder: {
    backgroundColor: '#EDF0F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPlaceholderText: {
    fontSize: 64,
    color: '#B2BEC3',
  },

  // Active indicator
  activeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 6,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#81C9A3',
  },
  activeText: {
    fontSize: 13,
    color: '#81C9A3',
    fontWeight: '600',
  },

  // Name row
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },
  nameText: {
    fontSize: 26,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },
  editButton: {
    borderWidth: 1.5,
    borderColor: '#7EB6D9',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  editButtonText: {
    fontSize: 14,
    color: '#7EB6D9',
    fontWeight: '600',
  },

  // Sections
  section: {
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#636E72',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 12,
  },

  // Ski stats
  statsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  trackingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F8F0',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 5,
  },
  trackingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#81C9A3',
  },
  trackingPillText: {
    fontSize: 12,
    color: '#2E7D32',
    fontWeight: '600',
  },
  liveStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  startTrackingBtn: {
    backgroundColor: '#7EB6D9',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  startTrackingText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pauseTrackingBtn: {
    backgroundColor: '#EDF0F2',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DDE1E4',
  },
  pauseTrackingText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#636E72',
  },
  pausedNote: {
    fontSize: 13,
    color: '#B2BEC3',
    marginBottom: 10,
    fontStyle: 'italic',
  },
  autoTrackNote: {
    fontSize: 13,
    color: '#B2BEC3',
    lineHeight: 18,
  },

  // Badges
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  // Planned dates
  noDatesText: {
    fontSize: 14,
    color: '#B2BEC3',
    lineHeight: 20,
  },
  dateList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dateChip: {
    backgroundColor: '#EDF5FB',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#C8DFEF',
    alignItems: 'center',
  },
  dateChipText: {
    fontSize: 13,
    color: '#3A7CA5',
    fontWeight: '500',
  },
  groupBadge: {
    fontSize: 11,
    color: '#3A7CA5',
    fontWeight: '600',
    marginTop: 3,
  },
  soloBadge: {
    fontSize: 11,
    color: '#81C9A3',
    fontWeight: '600',
    marginTop: 3,
  },
});
