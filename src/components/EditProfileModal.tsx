/**
 * EditProfileModal — lets the user update their profile after initial setup.
 *
 * Editable fields: photos (add/replace), vibe, level, sport, stance, lookingFor.
 * Name and age are not editable (set once at account creation).
 *
 * Photo changes: new photos are uploaded to Firebase Storage and their URLs replace
 * the existing ones. Photos that don't change are kept as-is (URL unchanged).
 */

import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  Alert,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, updateDoc } from 'firebase/firestore';
import { auth, db, storage } from '@/src/config/firebase';
import { UserProfile } from '@/src/context/ProfileContext';

// ─── Tag picker (shared UI pattern) ──────────────────────────────────────────

interface TagOption {
  label: string;
  value: string;
  activeColor?: string;
  activeText?: string;
}

interface TagRowProps {
  label: string;
  options: TagOption[];
  selected: string | null;
  onSelect: (value: string) => void;
  accentColor: string;
}

function isDark(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 < 128;
}

function TagRow({ label, options, selected, onSelect, accentColor }: TagRowProps) {
  return (
    <View style={tagStyles.row}>
      <Text style={tagStyles.rowLabel}>{label}</Text>
      <View style={tagStyles.pills}>
        {options.map((opt) => {
          const isSelected = selected === opt.value;
          const bg = isSelected ? (opt.activeColor ?? accentColor) : '#EDF0F2';
          const textColor = isSelected
            ? (opt.activeText ?? (isDark(bg) ? '#FFFFFF' : '#2D3436'))
            : '#636E72';
          return (
            <TouchableOpacity
              key={opt.value}
              style={[tagStyles.pill, { backgroundColor: bg }]}
              onPress={() => onSelect(opt.value)}
              activeOpacity={0.75}
            >
              <Text style={[tagStyles.pillText, { color: textColor }]}>{opt.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const tagStyles = StyleSheet.create({
  row: { marginBottom: 20 },
  rowLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#636E72',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pillText: { fontSize: 14, fontWeight: '500' },
});

// ─── EditProfileModal ─────────────────────────────────────────────────────────

interface Props {
  visible: boolean;
  profile: UserProfile;
  onClose: () => void;
}

export function EditProfileModal({ visible, profile, onClose }: Props) {
  const [photos,     setPhotos]     = useState<string[]>(profile.photos ?? []);
  const [sport,      setSport]      = useState(profile.sport);
  const [stance,     setStance]     = useState(profile.stance);
  const [vibe,       setVibe]       = useState(profile.vibe);
  const [level,      setLevel]      = useState(profile.level);
  const [lookingFor, setLookingFor] = useState(profile.lookingFor);
  const [saving,     setSaving]     = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);

  async function handlePickPhoto(index: number) {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo access in Settings to change photos.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [3, 4],
      quality: 0.9,
    });

    if (result.canceled || !result.assets?.[0]?.uri) return;

    setUploadingIdx(index);
    try {
      const compressed = await manipulateAsync(
        result.assets[0].uri,
        [{ resize: { width: 800 } }],
        { compress: 0.75, format: SaveFormat.JPEG },
      );

      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Not authenticated');

      const blob = await (await fetch(compressed.uri)).blob();
      const storageRef = ref(storage, `users/${uid}/photo_${index}_${Date.now()}.jpg`);
      await uploadBytes(storageRef, blob);
      const url = await getDownloadURL(storageRef);

      setPhotos((prev) => {
        const updated = [...prev];
        updated[index] = url;
        return updated;
      });
    } catch {
      Alert.alert('Upload failed', 'Could not upload photo. Please try again.');
    } finally {
      setUploadingIdx(null);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Not authenticated');

      await updateDoc(doc(db, 'users', uid), {
        photos,
        sport,
        stance,
        vibe,
        level,
        lookingFor,
      });

      onClose();
    } catch {
      Alert.alert('Save failed', 'Could not save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  // Reset local state when profile prop changes (e.g. re-opening after Firestore update)
  function handleClose() {
    setPhotos(profile.photos ?? []);
    setSport(profile.sport);
    setStance(profile.stance);
    setVibe(profile.vibe);
    setLevel(profile.level);
    setLookingFor(profile.lookingFor);
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container} edges={['top']}>

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={handleClose} style={styles.headerBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Edit Profile</Text>
          <TouchableOpacity
            onPress={handleSave}
            disabled={saving}
            style={styles.headerBtn}
          >
            {saving
              ? <ActivityIndicator color="#7EB6D9" size="small" />
              : <Text style={styles.saveText}>Save</Text>}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* ── Photos ────────────────────────────────────────────────── */}
          <Text style={styles.sectionTitle}>Photos</Text>
          <Text style={styles.sectionHint}>Tap a photo to replace it</Text>

          <View style={styles.photoGrid}>
            {[0, 1, 2].map((idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.photoSlot}
                onPress={() => handlePickPhoto(idx)}
                activeOpacity={0.8}
              >
                {uploadingIdx === idx ? (
                  <View style={styles.photoUploading}>
                    <ActivityIndicator color="#7EB6D9" size="small" />
                  </View>
                ) : photos[idx] ? (
                  <>
                    <Image source={{ uri: photos[idx] }} style={styles.photoImage} />
                    <View style={styles.photoEditBadge}>
                      <Text style={styles.photoEditIcon}>✎</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.photoEmpty}>
                    <Text style={styles.photoPlus}>+</Text>
                    <Text style={styles.photoEmptyLabel}>Add photo</Text>
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </View>

          {/* ── Snow Stats ────────────────────────────────────────────── */}
          <Text style={[styles.sectionTitle, { marginTop: 28 }]}>Snow Stats</Text>

          <TagRow
            label="Sport"
            selected={sport}
            onSelect={(v) => setSport(v as typeof sport)}
            accentColor="#7EB6D9"
            options={[
              { label: 'Ski',       value: 'ski' },
              { label: 'Snowboard', value: 'snowboard' },
              { label: 'Both',      value: 'both' },
            ]}
          />

          <TagRow
            label="Stance"
            selected={stance}
            onSelect={(v) => setStance(v as typeof stance)}
            accentColor="#7EB6D9"
            options={[
              { label: 'Regular', value: 'regular' },
              { label: 'Goofy',   value: 'goofy' },
              { label: 'N/A',     value: 'n/a' },
            ]}
          />

          <TagRow
            label="Vibe"
            selected={vibe}
            onSelect={(v) => setVibe(v as typeof vibe)}
            accentColor="#81C9A3"
            options={[
              { label: 'Après-ski',      value: 'apres' },
              { label: 'Backcountry',    value: 'backcountry' },
              { label: 'Park rat',       value: 'parkrat' },
              { label: 'Casual cruiser', value: 'cruiser' },
              { label: 'Send it',        value: 'sendit' },
              { label: 'Chill vibes',    value: 'chill' },
            ]}
          />

          <TagRow
            label="Level"
            selected={level}
            onSelect={(v) => setLevel(v as typeof level)}
            accentColor="#7EB6D9"
            options={[
              { label: 'Green',        value: 'green',       activeColor: '#4CAF50', activeText: '#FFFFFF' },
              { label: 'Blue',         value: 'blue',        activeColor: '#2196F3', activeText: '#FFFFFF' },
              { label: 'Black',        value: 'black',       activeColor: '#1A1A1A', activeText: '#FFFFFF' },
              { label: 'Double Black', value: 'doubleblack', activeColor: '#1A1A1A', activeText: '#FFFFFF' },
            ]}
          />

          <TagRow
            label="Looking for"
            selected={lookingFor}
            onSelect={(v) => setLookingFor(v as typeof lookingFor)}
            accentColor="#E98EC1"
            options={[
              { label: 'Date',      value: 'date',     activeColor: '#E98EC1', activeText: '#FFFFFF' },
              { label: 'Ski buddy', value: 'skibuddy', activeColor: '#7EB6D9', activeText: '#FFFFFF' },
              { label: 'Both',      value: 'both',     activeColor: '#9C59B6', activeText: '#FFFFFF' },
            ]}
          />

        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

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
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DDE1E4',
    backgroundColor: '#FFFFFF',
  },
  headerBtn: {
    minWidth: 60,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#2D3436',
  },
  cancelText: {
    fontSize: 16,
    color: '#636E72',
  },
  saveText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#7EB6D9',
    textAlign: 'right',
  },

  scroll: {
    padding: 24,
    paddingBottom: 60,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#2D3436',
    marginBottom: 4,
  },
  sectionHint: {
    fontSize: 13,
    color: '#B2BEC3',
    marginBottom: 16,
  },

  // Photo grid
  photoGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  photoSlot: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#EDF0F2',
  },
  photoImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  photoUploading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EDF5FB',
  },
  photoEditBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  photoEditIcon: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  photoEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  photoPlus: {
    fontSize: 28,
    color: '#B2BEC3',
    lineHeight: 32,
  },
  photoEmptyLabel: {
    fontSize: 11,
    color: '#B2BEC3',
    fontWeight: '500',
  },
});
