import { View, Text, Modal, TouchableOpacity, StyleSheet, ScrollView, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DayStats } from '@/src/utils/skiStatsAlgorithm';

interface Props {
  visible: boolean;
  stats: DayStats;
  onClose: () => void;
}

export function DailySummaryModal({ visible, stats, onClose }: Props) {
  async function handleShare() {
    const green = stats.difficultyBreakdown.green;
    const blue  = stats.difficultyBreakdown.blue;
    const black = stats.difficultyBreakdown.black;

    const text = [
      '⛷️  My ski day at Crystal Mountain',
      '',
      `🏔  ${Math.round(stats.totalVerticalFeet).toLocaleString()} ft vertical`,
      `⚡️  ${Math.round(stats.maxSpeedMph)} mph top speed`,
      `🎿  ${stats.totalRuns} runs  •  ${stats.totalLifts} lifts`,
      `📍  ${stats.totalDistanceMiles.toFixed(1)} miles`,
      `⏱  ${Math.round(stats.skiTimeMinutes)} min ski time`,
      green + blue + black > 0
        ? `🟢 ${green}  🔵 ${blue}  ⚫️ ${black}`
        : '',
      '',
      'Tracked by OpenChair',
    ]
      .filter((l) => l !== '')
      .join('\n');

    await Share.share({ message: text }).catch(() => {});
  }

  const totalRuns = stats.totalRuns;
  const { green, blue, black } = stats.difficultyBreakdown;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container}>

        {/* Drag handle + Done */}
        <View style={styles.header}>
          <View style={styles.handle} />
          <TouchableOpacity onPress={onClose} style={styles.doneBtn}>
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

          {/* Title */}
          <Text style={styles.title}>Today's Ski Day</Text>
          <Text style={styles.subtitle}>Crystal Mountain</Text>

          {/* ── Key stats grid ───────────────────────────────────────────── */}
          <View style={styles.grid}>
            <StatTile
              value={Math.round(stats.totalVerticalFeet).toLocaleString()}
              unit="ft"
              label="Vertical"
              color="#7EB6D9"
            />
            <StatTile
              value={String(stats.totalRuns)}
              label="Runs"
              color="#B8A9E8"
            />
            <StatTile
              value={String(Math.round(stats.maxSpeedMph))}
              unit="mph"
              label="Top Speed"
              color="#F4A896"
            />
            <StatTile
              value={stats.totalDistanceMiles.toFixed(1)}
              unit="mi"
              label="Distance"
              color="#81C9A3"
            />
            <StatTile
              value={String(stats.totalLifts)}
              label="Lifts"
              color="#F8BBD0"
            />
            <StatTile
              value={String(Math.round(stats.skiTimeMinutes))}
              unit="min"
              label="Ski Time"
              color="#80CBC4"
            />
          </View>

          {/* ── Difficulty breakdown ─────────────────────────────────────── */}
          {totalRuns > 0 && (
            <View style={styles.diffSection}>
              <Text style={styles.sectionLabel}>Run Difficulty</Text>

              {/* Stacked bar */}
              <View style={styles.diffBar}>
                {green > 0 && (
                  <View style={[styles.diffSegment, { flex: green, backgroundColor: '#4CAF50' }]} />
                )}
                {blue > 0 && (
                  <View style={[styles.diffSegment, { flex: blue, backgroundColor: '#2196F3' }]} />
                )}
                {black > 0 && (
                  <View style={[styles.diffSegment, { flex: black, backgroundColor: '#2D3436' }]} />
                )}
              </View>

              {/* Legend */}
              <View style={styles.diffLegend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: '#4CAF50' }]} />
                  <Text style={styles.legendText}>{green} Green</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: '#2196F3' }]} />
                  <Text style={styles.legendText}>{blue} Blue</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: '#2D3436' }]} />
                  <Text style={styles.legendText}>{black} Black</Text>
                </View>
              </View>
            </View>
          )}

          {/* Longest run callout */}
          {stats.longestRunFeet > 0 && (
            <View style={styles.callout}>
              <View>
                <Text style={styles.calloutLabel}>Longest Run</Text>
                {stats.lastRunName && (
                  <Text style={styles.calloutSub}>{stats.lastRunName}</Text>
                )}
              </View>
              <Text style={styles.calloutValue}>
                {Math.round(stats.longestRunFeet).toLocaleString()} ft
              </Text>
            </View>
          )}

          {/* Share button */}
          <TouchableOpacity style={styles.shareBtn} onPress={handleShare} activeOpacity={0.8}>
            <Text style={styles.shareBtnText}>Share My Stats</Text>
          </TouchableOpacity>

        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// ─── StatTile ─────────────────────────────────────────────────────────────────

function StatTile({
  value, unit, label, color,
}: {
  value: string;
  unit?: string;
  label: string;
  color: string;
}) {
  return (
    <View style={[styles.tile, { borderTopColor: color }]}>
      <View style={styles.tileValueRow}>
        <Text style={styles.tileValue}>{value}</Text>
        {unit && <Text style={styles.tileUnit}>{unit}</Text>}
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    alignItems: 'center',
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DDE1E4',
    marginBottom: 12,
  },
  doneBtn: {
    alignSelf: 'flex-end',
  },
  doneText: {
    fontSize: 16,
    color: '#7EB6D9',
    fontWeight: '600',
  },
  scroll: {
    padding: 20,
    paddingBottom: 48,
  },

  // Title
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#2D3436',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 15,
    color: '#636E72',
    marginBottom: 28,
  },

  // Stats grid (2 columns)
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 28,
  },
  tile: {
    width: '47%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderTopWidth: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  tileValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  tileValue: {
    fontSize: 28,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.5,
  },
  tileUnit: {
    fontSize: 13,
    color: '#636E72',
    fontWeight: '500',
    marginBottom: 2,
  },
  tileLabel: {
    fontSize: 12,
    color: '#B2BEC3',
    fontWeight: '500',
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },

  // Difficulty
  diffSection: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#636E72',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  diffBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#EDF0F2',
    marginBottom: 10,
  },
  diffSegment: {
    height: '100%',
  },
  diffLegend: {
    flexDirection: 'row',
    gap: 20,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 13,
    color: '#636E72',
  },

  // Longest run callout
  callout: {
    backgroundColor: '#EDF5FB',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  calloutLabel: {
    fontSize: 14,
    color: '#5A8FA8',
    fontWeight: '600',
  },
  calloutSub: {
    fontSize: 12,
    color: '#7AAFC4',
    marginTop: 2,
  },
  calloutValue: {
    fontSize: 18,
    color: '#3A7CA5',
    fontWeight: '700',
  },

  // Share button
  shareBtn: {
    backgroundColor: '#7EB6D9',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: '#7EB6D9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 3,
  },
  shareBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
