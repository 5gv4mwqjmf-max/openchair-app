import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useProfile } from '@/src/context/ProfileContext';
import { SnowStatBadge } from '@/src/components/SnowStatBadge';
import { EditProfileModal } from '@/src/components/EditProfileModal';

const PLANNED_DATE_LIMIT = 5; // how many upcoming dates to preview

export default function MyProfileScreen() {
  const { userProfile } = useProfile();
  const [editVisible, setEditVisible] = useState(false);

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

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {userProfile && (
        <EditProfileModal
          visible={editVisible}
          profile={userProfile}
          onClose={() => setEditVisible(false)}
        />
      )}

      {/* Off-mountain banner */}
      <View style={styles.offMountainBanner}>
        <Text style={styles.offMountainText}>
          🏔  You're off-mountain — head to the mountain to connect
        </Text>
      </View>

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

        {/* ── On-mountain lock ────────────────────────────────────────────── */}
        <View style={styles.lockBanner}>
          <Text style={styles.lockText}>
            🔒  Flares, matching, and chat unlock when you're on the mountain
          </Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  loader: { marginTop: 60 },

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

  // Name row
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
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

  // Lock banner
  lockBanner: {
    marginHorizontal: 20,
    marginTop: 28,
    backgroundColor: '#EDF5FB',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  lockText: {
    fontSize: 14,
    color: '#5A8FA8',
    textAlign: 'center',
  },
});
