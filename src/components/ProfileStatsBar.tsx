/**
 * ProfileStatsBar — compact season stats row shown on profile detail views
 * when the user has opted in to sharing their stats (showOnProfile: true).
 */

import { View, Text, StyleSheet } from 'react-native';
import type { SeasonStats } from '@/src/context/ProfileContext';

interface Props {
  stats: SeasonStats;
}

export function ProfileStatsBar({ stats }: Props) {
  const total = stats.difficultyBreakdown.green
    + stats.difficultyBreakdown.blue
    + stats.difficultyBreakdown.black;

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Season Stats</Text>

      {/* Key numbers row */}
      <View style={styles.row}>
        <Stat icon="⚡️" value={`${Math.round(stats.avgSpeed)}`} unit="mph avg" />
        <View style={styles.divider} />
        <Stat icon="🏔" value={`${Math.round(stats.avgVertical).toLocaleString()}`} unit="ft/day" />
        <View style={styles.divider} />
        <Stat icon="🎿" value={`${stats.totalRuns}`} unit="runs" />
        <View style={styles.divider} />
        <Stat icon="📅" value={`${stats.totalDays}`} unit="days" />
      </View>

      {/* Difficulty bar */}
      {total > 0 && (
        <View style={styles.diffRow}>
          <View style={styles.diffBar}>
            {stats.difficultyBreakdown.green > 0 && (
              <View
                style={[
                  styles.diffSegment,
                  { flex: stats.difficultyBreakdown.green, backgroundColor: '#4CAF50' },
                ]}
              />
            )}
            {stats.difficultyBreakdown.blue > 0 && (
              <View
                style={[
                  styles.diffSegment,
                  { flex: stats.difficultyBreakdown.blue, backgroundColor: '#2196F3' },
                ]}
              />
            )}
            {stats.difficultyBreakdown.black > 0 && (
              <View
                style={[
                  styles.diffSegment,
                  { flex: stats.difficultyBreakdown.black, backgroundColor: '#2D3436' },
                ]}
              />
            )}
          </View>
          <Text style={styles.diffLabel}>
            {Math.round((stats.difficultyBreakdown.green / total) * 100)}%{' '}
            <Text style={{ color: '#4CAF50' }}>▪</Text>
            {'  '}
            {Math.round((stats.difficultyBreakdown.blue / total) * 100)}%{' '}
            <Text style={{ color: '#2196F3' }}>▪</Text>
            {'  '}
            {Math.round((stats.difficultyBreakdown.black / total) * 100)}%{' '}
            <Text style={{ color: '#2D3436' }}>▪</Text>
          </Text>
        </View>
      )}

      <Text style={styles.attribution}>Stats tracked by OpenChair</Text>
    </View>
  );
}

function Stat({ icon, value, unit }: { icon: string; value: string; unit: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statIcon}>{icon}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statUnit}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#EDF5FB',
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
  heading: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5A8FA8',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  divider: {
    width: 1,
    height: 28,
    backgroundColor: '#C8DFEF',
  },
  stat: {
    alignItems: 'center',
    flex: 1,
    gap: 2,
  },
  statIcon: {
    fontSize: 14,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.3,
  },
  statUnit: {
    fontSize: 10,
    color: '#7EA8C0',
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },

  // Difficulty bar
  diffRow: {
    gap: 6,
  },
  diffBar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#D8EAF5',
  },
  diffSegment: {
    height: '100%',
  },
  diffLabel: {
    fontSize: 11,
    color: '#8CA9BC',
    textAlign: 'center',
  },

  // Attribution
  attribution: {
    fontSize: 10,
    color: '#A8C4D4',
    textAlign: 'center',
    fontWeight: '500',
  },
});
