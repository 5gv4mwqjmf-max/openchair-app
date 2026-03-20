/**
 * FilterModal — filter panel for The Grid and Upcoming Board.
 *
 * Filter logic:
 *   - OR within a category (e.g. sport: ['ski','both'] matches ski OR both)
 *   - AND across categories (sport AND level must both match)
 *   - Empty array = no filter for that category
 *   - Age range uses min/max steppers
 *   - Gender filter only shown in dating mode
 *   - Group size filter: 'any' | 'solo' | 'friends'
 */

import { useState, useEffect, ReactNode } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserProfile, PlannedDate } from '@/src/context/ProfileContext';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ActiveFilters {
  lookingFor: string[];
  level: string[];
  sport: string[];
  vibe: string[];
  ageMin: number;
  ageMax: number;
  gender: string[];
  groupSize: 'any' | 'solo' | 'friends';
}

export const DEFAULT_FILTERS: ActiveFilters = {
  lookingFor: [],
  level: [],
  sport: [],
  vibe: [],
  ageMin: 18,
  ageMax: 70,
  gender: [],
  groupSize: 'any',
};

/** Returns number of active filter categories (for badge count). */
export function countActiveFilters(f: ActiveFilters, mode: 'dating' | 'buddy'): number {
  let n = 0;
  if (f.lookingFor.length > 0) n++;
  if (f.level.length > 0) n++;
  if (f.sport.length > 0) n++;
  if (f.vibe.length > 0) n++;
  if (f.ageMin > 18 || f.ageMax < 70) n++;
  if (mode === 'dating' && f.gender.length > 0) n++;
  if (f.groupSize !== 'any') n++;
  return n;
}

/**
 * Apply filters to a list of users.
 * groupSize filter requires the user's plannedDate for a specific date — pass
 * `dateEntry` when filtering the Upcoming board, omit for The Grid.
 */
export function applyFilters(
  users: UserProfile[],
  filters: ActiveFilters,
  mode: 'dating' | 'buddy',
  dateContext?: string, // YYYY-MM-DD — used for groupSize filter on Upcoming board
): UserProfile[] {
  return users.filter((user) => {
    if (filters.lookingFor.length > 0 && !filters.lookingFor.includes(user.lookingFor)) return false;
    if (filters.level.length > 0 && !filters.level.includes(user.level)) return false;
    if (filters.sport.length > 0 && !filters.sport.includes(user.sport)) return false;
    if (filters.vibe.length > 0 && !filters.vibe.includes(user.vibe)) return false;
    if (user.age < filters.ageMin || user.age > filters.ageMax) return false;
    if (mode === 'dating' && filters.gender.length > 0) {
      if (!filters.gender.includes(user.gender ?? '')) return false;
    }
    if (filters.groupSize !== 'any' && dateContext) {
      const entry = user.plannedDates?.find((d: PlannedDate) => d.date === dateContext);
      const gs = entry?.groupSize ?? 1;
      if (filters.groupSize === 'solo' && gs !== 1) return false;
      if (filters.groupSize === 'friends' && gs <= 1) return false;
    }
    return true;
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

interface FilterModalProps {
  visible: boolean;
  filters: ActiveFilters;
  mode: 'dating' | 'buddy';
  /** Whether to show the Group size filter (Upcoming board only) */
  showGroupSize?: boolean;
  onApply: (filters: ActiveFilters) => void;
  onClose: () => void;
}

export function FilterModal({
  visible,
  filters,
  mode,
  showGroupSize = false,
  onApply,
  onClose,
}: FilterModalProps) {
  // Local draft — changes only apply when user taps "Apply"
  // We mirror the external `filters` each time the modal opens
  // by using a local state initialized from props.
  // Since Modal unmounts content when invisible, this re-initializes each open.
  const draft = useDraftFilters(filters, visible);

  function toggle(key: 'lookingFor' | 'level' | 'sport' | 'vibe' | 'gender', value: string) {
    draft.set((prev) => {
      const arr = prev[key] as string[];
      return {
        ...prev,
        [key]: arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value],
      };
    });
  }

  function setGroupSize(gs: 'any' | 'solo' | 'friends') {
    draft.set((prev) => ({ ...prev, groupSize: gs }));
  }

  function adjustAge(which: 'ageMin' | 'ageMax', delta: number) {
    draft.set((prev) => {
      const next = { ...prev };
      if (which === 'ageMin') {
        next.ageMin = Math.max(18, Math.min(prev.ageMax - 1, prev.ageMin + delta));
      } else {
        next.ageMax = Math.min(70, Math.max(prev.ageMin + 1, prev.ageMax + delta));
      }
      return next;
    });
  }

  const activeCount = countActiveFilters(draft.value, mode);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container} edges={['top']}>

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Filters</Text>
          <TouchableOpacity
            onPress={() => draft.set(DEFAULT_FILTERS)}
            style={styles.clearBtn}
          >
            <Text style={[styles.clearText, activeCount === 0 && styles.clearTextDisabled]}>
              Clear all
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >

          {/* ── Looking for ─────────────────────────────────────── */}
          <FilterSection title="Looking for">
            <PillRow
              options={[
                { label: 'Date', value: 'date', activeColor: '#F8BBD0', activeText: '#880E4F' },
                { label: 'Ski buddy', value: 'skibuddy', activeColor: '#80CBC4', activeText: '#004D40' },
                { label: 'Both', value: 'both', activeColor: '#7EB6D9', activeText: '#1A4F6E' },
              ]}
              selected={draft.value.lookingFor}
              onToggle={(v) => toggle('lookingFor', v)}
            />
          </FilterSection>

          {/* ── Sport ───────────────────────────────────────────── */}
          <FilterSection title="Sport">
            <PillRow
              options={[
                { label: 'Ski', value: 'ski', activeColor: '#7EB6D9', activeText: '#1A4F6E' },
                { label: 'Snowboard', value: 'snowboard', activeColor: '#7EB6D9', activeText: '#1A4F6E' },
                { label: 'Both', value: 'both', activeColor: '#7EB6D9', activeText: '#1A4F6E' },
              ]}
              selected={draft.value.sport}
              onToggle={(v) => toggle('sport', v)}
            />
          </FilterSection>

          {/* ── Level ───────────────────────────────────────────── */}
          <FilterSection title="Level">
            <PillRow
              options={[
                { label: '● Green', value: 'green', activeColor: '#4CAF50', activeText: '#FFFFFF' },
                { label: '■ Blue', value: 'blue', activeColor: '#2196F3', activeText: '#FFFFFF' },
                { label: '◆ Black', value: 'black', activeColor: '#2D3436', activeText: '#FFFFFF' },
                { label: '◆◆ Dbl Black', value: 'doubleblack', activeColor: '#2D3436', activeText: '#FFFFFF' },
              ]}
              selected={draft.value.level}
              onToggle={(v) => toggle('level', v)}
            />
          </FilterSection>

          {/* ── Vibe ────────────────────────────────────────────── */}
          <FilterSection title="Vibe">
            <PillRow
              options={[
                { label: 'Après-ski', value: 'apres', activeColor: '#F4A896', activeText: '#5C1D10' },
                { label: 'Backcountry', value: 'backcountry', activeColor: '#F4A896', activeText: '#5C1D10' },
                { label: 'Park rat', value: 'parkrat', activeColor: '#F4A896', activeText: '#5C1D10' },
                { label: 'Cruiser', value: 'cruiser', activeColor: '#F4A896', activeText: '#5C1D10' },
                { label: 'Send it', value: 'sendit', activeColor: '#F4A896', activeText: '#5C1D10' },
                { label: 'Chill vibes', value: 'chill', activeColor: '#F4A896', activeText: '#5C1D10' },
              ]}
              selected={draft.value.vibe}
              onToggle={(v) => toggle('vibe', v)}
            />
          </FilterSection>

          {/* ── Age range ───────────────────────────────────────── */}
          <FilterSection title="Age range">
            <View style={styles.ageRow}>
              <AgeControl
                label="Min"
                value={draft.value.ageMin}
                onDecrement={() => adjustAge('ageMin', -1)}
                onIncrement={() => adjustAge('ageMin', +1)}
                decrementDisabled={draft.value.ageMin <= 18}
                incrementDisabled={draft.value.ageMin >= draft.value.ageMax - 1}
              />
              <Text style={styles.ageDash}>–</Text>
              <AgeControl
                label="Max"
                value={draft.value.ageMax}
                onDecrement={() => adjustAge('ageMax', -1)}
                onIncrement={() => adjustAge('ageMax', +1)}
                decrementDisabled={draft.value.ageMax <= draft.value.ageMin + 1}
                incrementDisabled={draft.value.ageMax >= 70}
              />
            </View>
            {(draft.value.ageMin > 18 || draft.value.ageMax < 70) && (
              <Text style={styles.ageHint}>
                Showing ages {draft.value.ageMin}–{draft.value.ageMax}
              </Text>
            )}
          </FilterSection>

          {/* ── Gender (dating mode only) ────────────────────────── */}
          {mode === 'dating' && (
            <FilterSection title="Gender">
              <PillRow
                options={[
                  { label: 'Man', value: 'man', activeColor: '#B8A9E8', activeText: '#3D1F8C' },
                  { label: 'Woman', value: 'woman', activeColor: '#B8A9E8', activeText: '#3D1F8C' },
                  { label: 'Non-binary', value: 'nonbinary', activeColor: '#B8A9E8', activeText: '#3D1F8C' },
                ]}
                selected={draft.value.gender}
                onToggle={(v) => toggle('gender', v)}
              />
            </FilterSection>
          )}

          {/* ── Group size (Upcoming board only) ────────────────── */}
          {showGroupSize && (
            <FilterSection title="Group size">
              <PillRow
                options={[
                  { label: 'Any', value: 'any', activeColor: '#7EB6D9', activeText: '#1A4F6E' },
                  { label: 'Solo', value: 'solo', activeColor: '#81C9A3', activeText: '#1A4F30' },
                  { label: 'With friends', value: 'friends', activeColor: '#81C9A3', activeText: '#1A4F30' },
                ]}
                selected={[draft.value.groupSize]}
                onToggle={(v) => setGroupSize(v as 'any' | 'solo' | 'friends')}
              />
            </FilterSection>
          )}

        </ScrollView>

        {/* Apply button */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.applyButton}
            onPress={() => { onApply(draft.value); onClose(); }}
            activeOpacity={0.85}
          >
            <Text style={styles.applyText}>
              {activeCount > 0 ? `Apply ${activeCount} filter${activeCount !== 1 ? 's' : ''}` : 'Apply'}
            </Text>
          </TouchableOpacity>
        </View>

      </SafeAreaView>
    </Modal>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

interface PillOption {
  label: string;
  value: string;
  activeColor?: string;
  activeText?: string;
}

function PillRow({
  options,
  selected,
  onToggle,
}: {
  options: PillOption[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <View style={styles.pillRow}>
      {options.map((opt) => {
        const isActive = selected.includes(opt.value);
        return (
          <TouchableOpacity
            key={opt.value}
            style={[
              styles.pill,
              isActive && { backgroundColor: opt.activeColor ?? '#7EB6D9', borderColor: 'transparent' },
            ]}
            onPress={() => onToggle(opt.value)}
            activeOpacity={0.75}
          >
            <Text style={[
              styles.pillText,
              isActive && { color: opt.activeText ?? '#FFFFFF', fontWeight: '600' },
            ]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function AgeControl({
  label,
  value,
  onDecrement,
  onIncrement,
  decrementDisabled,
  incrementDisabled,
}: {
  label: string;
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  decrementDisabled: boolean;
  incrementDisabled: boolean;
}) {
  return (
    <View style={styles.ageControl}>
      <Text style={styles.ageLabel}>{label}</Text>
      <View style={styles.ageStepper}>
        <TouchableOpacity
          style={[styles.ageBtn, decrementDisabled && styles.ageBtnDisabled]}
          onPress={onDecrement}
          disabled={decrementDisabled}
          activeOpacity={0.7}
        >
          <Text style={[styles.ageBtnText, decrementDisabled && styles.ageBtnTextDisabled]}>−</Text>
        </TouchableOpacity>
        <Text style={styles.ageValue}>{value}</Text>
        <TouchableOpacity
          style={[styles.ageBtn, incrementDisabled && styles.ageBtnDisabled]}
          onPress={onIncrement}
          disabled={incrementDisabled}
          activeOpacity={0.7}
        >
          <Text style={[styles.ageBtnText, incrementDisabled && styles.ageBtnTextDisabled]}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Local draft state hook ───────────────────────────────────────────────────

function useDraftFilters(initialFilters: ActiveFilters, visible: boolean) {
  const [value, set] = useState<ActiveFilters>(initialFilters);

  // Re-sync draft when modal reopens
  useEffect(() => {
    if (visible) set(initialFilters);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  return { value, set };
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EDF0F2',
  },
  cancelBtn: { minWidth: 60 },
  cancelText: { fontSize: 16, color: '#636E72' },
  title: { fontSize: 17, fontWeight: '700', color: '#2D3436' },
  clearBtn: { minWidth: 60, alignItems: 'flex-end' },
  clearText: { fontSize: 16, color: '#7EB6D9', fontWeight: '600' },
  clearTextDisabled: { color: '#B2BEC3' },

  scroll: {
    paddingBottom: 24,
  },

  // Sections
  section: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 4,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#636E72',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 12,
  },

  // Pills
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#EDF0F2',
    borderWidth: 1.5,
    borderColor: '#DDE1E4',
  },
  pillText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#636E72',
  },

  // Age controls
  ageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ageDash: {
    fontSize: 18,
    color: '#B2BEC3',
    fontWeight: '300',
    marginTop: 18,
  },
  ageControl: {
    alignItems: 'center',
    gap: 6,
  },
  ageLabel: {
    fontSize: 12,
    color: '#636E72',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  ageStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDF0F2',
    borderRadius: 12,
    overflow: 'hidden',
  },
  ageBtn: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7EB6D9',
  },
  ageBtnDisabled: {
    backgroundColor: '#DDE1E4',
  },
  ageBtnText: {
    fontSize: 20,
    fontWeight: '500',
    color: '#FFFFFF',
    lineHeight: 24,
  },
  ageBtnTextDisabled: {
    color: '#B2BEC3',
  },
  ageValue: {
    width: 42,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: '#2D3436',
  },
  ageHint: {
    marginTop: 8,
    fontSize: 13,
    color: '#7EB6D9',
    fontWeight: '500',
  },

  // Footer
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#EDF0F2',
  },
  applyButton: {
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
  applyText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
