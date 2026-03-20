import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
// firebase.js is a plain JS module; suppress implicit-any from its exports.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { auth as _auth, db, storage } from '@/src/config/firebase';
import type { Auth } from 'firebase/auth';

// @ts-ignore — _auth is `any` from a plain JS module; cast to typed Auth
const auth = _auth as any as Auth; // eslint-disable-line @typescript-eslint/no-explicit-any

// ─── Tag row types ────────────────────────────────────────────────────────────

interface TagOption {
  label: string;
  value: string;
  activeColor?: string;   // per-option override (level & looking-for rows)
  activeText?: string;    // override text color when selected
}

interface TagRowProps {
  label: string;
  options: TagOption[];
  selected: string | null;
  onSelect: (value: string) => void;
  accentColor: string;    // row-level pill bg when selected (ignored if activeColor set)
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

// Multi-select tag row (multiple options can be active simultaneously)
interface MultiTagRowProps {
  label: string;
  options: TagOption[];
  selected: string[];
  onToggle: (value: string) => void;
  accentColor: string;
}

function MultiTagRow({ label, options, selected, onToggle, accentColor }: MultiTagRowProps) {
  return (
    <View style={tagStyles.row}>
      <Text style={tagStyles.rowLabel}>{label}</Text>
      <View style={tagStyles.pills}>
        {options.map((opt) => {
          const isSelected = selected.includes(opt.value);
          const bg = isSelected ? (opt.activeColor ?? accentColor) : '#EDF0F2';
          const textColor = isSelected
            ? (opt.activeText ?? (isDark(bg) ? '#FFFFFF' : '#2D3436'))
            : '#636E72';

          return (
            <TouchableOpacity
              key={opt.value}
              style={[tagStyles.pill, { backgroundColor: bg }]}
              onPress={() => onToggle(opt.value)}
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

/** Returns true for colors dark enough to need white text */
function isDark(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function CreateProfileScreen() {
  const [photos, setPhotos] = useState<(string | null)[]>([null, null, null]);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sport, setSport] = useState<string | null>(null);
  const [stance, setStance] = useState<string | null>(null);
  const [vibe, setVibe] = useState<string | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [lookingFor, setLookingFor] = useState<string | null>(null);

  // Identity / preferences
  const [gender, setGender] = useState<string | null>(null);
  const [genderCustom, setGenderCustom] = useState('');
  const [showMe, setShowMe] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);

  function toggleShowMe(value: string) {
    setShowMe((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    );
  }

  async function pickPhoto(index: number) {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo access in Settings.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [3, 4],
      quality: 1, // compress manually below
    });

    if (result.canceled || !result.assets[0]) return;

    // Compress: resize to 800px wide, JPEG at 0.75 quality
    const compressed = await manipulateAsync(
      result.assets[0].uri,
      [{ resize: { width: 800 } }],
      { compress: 0.75, format: SaveFormat.JPEG }
    );

    setPhotos((prev) => {
      const next = [...prev];
      next[index] = compressed.uri;
      return next;
    });
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      const next = [...prev];
      next[index] = null;
      // Compact: shift remaining photos down so there are no gaps
      const filled = next.filter(Boolean) as string[];
      return [
        filled[0] ?? null,
        filled[1] ?? null,
        filled[2] ?? null,
      ];
    });
  }

  async function uploadPhoto(localUri: string, userId: string, idx: number): Promise<string> {
    const response = await fetch(localUri);
    const blob = await response.blob();
    const storageRef = ref(storage, `photos/${userId}/${Date.now()}_${idx}.jpg`);
    await uploadBytes(storageRef, blob);
    return getDownloadURL(storageRef);
  }

  async function handleSubmit() {
    const filledPhotos = photos.filter(Boolean) as string[];

    if (filledPhotos.length === 0) {
      Alert.alert('Photo required', 'Please add at least one photo.');
      return;
    }
    if (!name.trim()) {
      Alert.alert('Name required', 'Please enter your first name.');
      return;
    }
    const ageNum = parseInt(age, 10);
    if (isNaN(ageNum) || ageNum < 18) {
      Alert.alert('Age required', 'You must be 18 or older to use OpenChair.');
      return;
    }
    if (!sport || !stance || !vibe || !level || !lookingFor) {
      Alert.alert('Snow Stats required', 'Please select an option for every Snow Stats category.');
      return;
    }
    if (gender === 'self-describe' && !genderCustom.trim()) {
      Alert.alert('Gender required', 'Please describe your gender identity.');
      return;
    }

    const user = auth.currentUser;
    if (!user) return;

    setLoading(true);
    try {
      const photoUrls = await Promise.all(
        filledPhotos.map((uri, i) => uploadPhoto(uri, user.uid, i))
      );

      // Write profile — ProfileContext's onSnapshot fires automatically,
      // RootRedirect then navigates to the correct mode screen.
      await setDoc(doc(db, 'users', user.uid), {
        displayName: name.trim(),
        age: ageNum,
        photos: photoUrls,
        sport,
        stance,
        vibe,
        level,
        lookingFor,
        // Identity / preferences
        gender: gender ?? null,
        ...(gender === 'self-describe' && genderCustom.trim()
          ? { genderCustom: genderCustom.trim() }
          : {}),
        showMe,
        isAtResort: false,
        resortId: 'crystal-mountain-wa',
        plannedDates: [],
        plannedDateStrings: [],
        flaresRemaining: 10,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    } catch {
      Alert.alert('Error', 'Failed to create profile. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#F8F9FA' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <Text style={styles.heading}>Create your profile</Text>
        <Text style={styles.subheading}>You can always update this later</Text>

        {/* ── Photos ────────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Photos</Text>
          <Text style={styles.sectionHint}>First photo is required. Up to 3 total.</Text>

          <View style={styles.photoGrid}>
            {/* Slot 0 — large primary */}
            <PhotoSlot
              uri={photos[0]}
              onPress={() => pickPhoto(0)}
              onRemove={() => removePhoto(0)}
              size="large"
              required
            />

            {/* Slots 1 & 2 — small secondary */}
            <View style={styles.photoSecondaryCol}>
              {[1, 2].map((i) => (
                <PhotoSlot
                  key={i}
                  uri={photos[i]}
                  onPress={() => pickPhoto(i)}
                  onRemove={() => removePhoto(i)}
                  size="small"
                  disabled={!photos[i - 1]}
                />
              ))}
            </View>
          </View>
        </View>

        {/* ── Name ──────────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>First name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your first name"
            placeholderTextColor="#B2BEC3"
            autoCapitalize="words"
            returnKeyType="next"
          />
        </View>

        {/* ── Age ───────────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Age</Text>
          <TextInput
            style={[styles.input, styles.inputShort]}
            value={age}
            onChangeText={setAge}
            placeholder="Must be 18+"
            placeholderTextColor="#B2BEC3"
            keyboardType="number-pad"
            maxLength={3}
            returnKeyType="done"
          />
        </View>

        {/* ── Snow Stats ────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Snow Stats</Text>

          <TagRow
            label="Sport"
            options={[
              { label: 'Ski', value: 'ski' },
              { label: 'Snowboard', value: 'snowboard' },
              { label: 'Both', value: 'both' },
            ]}
            selected={sport}
            onSelect={setSport}
            accentColor="#7EB6D9"
          />

          <TagRow
            label="Stance"
            options={[
              { label: 'Regular', value: 'regular' },
              { label: 'Goofy', value: 'goofy' },
              { label: 'N/A', value: 'n/a' },
            ]}
            selected={stance}
            onSelect={setStance}
            accentColor="#B8A9E8"
          />

          <TagRow
            label="Vibe"
            options={[
              { label: 'Après-ski', value: 'apres' },
              { label: 'Backcountry', value: 'backcountry' },
              { label: 'Park rat', value: 'parkrat' },
              { label: 'Casual cruiser', value: 'cruiser' },
              { label: 'Send it', value: 'sendit' },
              { label: 'Chill vibes', value: 'chill' },
            ]}
            selected={vibe}
            onSelect={setVibe}
            accentColor="#F4A896"
          />

          <TagRow
            label="Level"
            options={[
              { label: '● Green', value: 'green', activeColor: '#4CAF50', activeText: '#FFFFFF' },
              { label: '■ Blue', value: 'blue', activeColor: '#2196F3', activeText: '#FFFFFF' },
              { label: '◆ Black', value: 'black', activeColor: '#2D3436', activeText: '#FFFFFF' },
              { label: '◆◆ Double Black', value: 'doubleblack', activeColor: '#2D3436', activeText: '#FFFFFF' },
            ]}
            selected={level}
            onSelect={setLevel}
            accentColor="#2D3436"
          />

          <TagRow
            label="Looking for"
            options={[
              { label: 'Date', value: 'date', activeColor: '#F8BBD0', activeText: '#2D3436' },
              { label: 'Ski buddy', value: 'skibuddy', activeColor: '#80CBC4', activeText: '#2D3436' },
              { label: 'Both', value: 'both', activeColor: '#7EB6D9', activeText: '#2D3436' },
            ]}
            selected={lookingFor}
            onSelect={setLookingFor}
            accentColor="#7EB6D9"
          />
        </View>

        {/* ── Identity ──────────────────────────────────────────── */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Identity</Text>

          <TagRow
            label="Gender"
            options={[
              { label: 'Man', value: 'man' },
              { label: 'Woman', value: 'woman' },
              { label: 'Non-binary', value: 'nonbinary' },
              { label: 'Self-describe', value: 'self-describe' },
              { label: 'Prefer not to say', value: 'prefer-not-to-say' },
            ]}
            selected={gender}
            onSelect={setGender}
            accentColor="#B8A9E8"
          />

          {gender === 'self-describe' && (
            <TextInput
              style={[styles.input, styles.selfDescribeInput]}
              value={genderCustom}
              onChangeText={setGenderCustom}
              placeholder="Describe your gender identity"
              placeholderTextColor="#B2BEC3"
              autoCapitalize="words"
              returnKeyType="done"
            />
          )}

          <MultiTagRow
            label="Show me (dating)"
            options={[
              { label: 'Men', value: 'men' },
              { label: 'Women', value: 'women' },
              { label: 'Non-binary folks', value: 'nonbinary' },
              { label: 'Everyone', value: 'everyone' },
            ]}
            selected={showMe}
            onToggle={toggleShowMe}
            accentColor="#F8BBD0"
          />
        </View>

        {/* ── Submit ────────────────────────────────────────────── */}
        <TouchableOpacity
          style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitButtonText}>Create Profile</Text>
          )}
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── Photo slot component ─────────────────────────────────────────────────────

interface PhotoSlotProps {
  uri: string | null;
  onPress: () => void;
  onRemove: () => void;
  size: 'large' | 'small';
  required?: boolean;
  disabled?: boolean;
}

function PhotoSlot({ uri, onPress, onRemove, size, required, disabled }: PhotoSlotProps) {
  const slotStyle = size === 'large' ? styles.photoSlotLarge : styles.photoSlotSmall;

  if (uri) {
    return (
      <View style={slotStyle}>
        <Image source={{ uri }} style={styles.photoImage} />
        <TouchableOpacity style={styles.removeButton} onPress={onRemove} hitSlop={8}>
          <Text style={styles.removeButtonText}>✕</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <TouchableOpacity
      style={[slotStyle, styles.photoSlotEmpty, disabled && styles.photoSlotDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
    >
      <Text style={[styles.photoAddIcon, disabled && styles.photoAddIconDisabled]}>+</Text>
      {required && <Text style={styles.photoRequiredLabel}>Required</Text>}
    </TouchableOpacity>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 56,
  },
  heading: {
    fontSize: 28,
    fontWeight: '700',
    color: '#2D3436',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subheading: {
    fontSize: 15,
    color: '#636E72',
    marginBottom: 32,
  },

  // Sections
  section: {
    marginBottom: 28,
  },
  sectionLabel: {
    fontSize: 17,
    fontWeight: '600',
    color: '#2D3436',
    marginBottom: 6,
  },
  sectionHint: {
    fontSize: 13,
    color: '#B2BEC3',
    marginBottom: 14,
  },

  // Photos
  photoGrid: {
    flexDirection: 'row',
    gap: 10,
    height: 220,
  },
  photoSlotLarge: {
    flex: 2,
    borderRadius: 14,
    overflow: 'hidden',
  },
  photoSlotSmall: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  photoSecondaryCol: {
    flex: 1,
    gap: 10,
  },
  photoSlotEmpty: {
    backgroundColor: '#EDF0F2',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#DDE1E4',
    borderStyle: 'dashed',
  },
  photoSlotDisabled: {
    opacity: 0.45,
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  photoAddIcon: {
    fontSize: 28,
    color: '#B2BEC3',
    lineHeight: 32,
  },
  photoAddIconDisabled: {
    color: '#CDD2D6',
  },
  photoRequiredLabel: {
    fontSize: 11,
    color: '#B2BEC3',
    marginTop: 4,
  },
  removeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButtonText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },

  // Inputs
  input: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#2D3436',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  inputShort: {
    width: 120,
  },
  selfDescribeInput: {
    marginTop: 10,
    marginBottom: 4,
  },

  // Submit
  submitButton: {
    backgroundColor: '#7EB6D9',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#7EB6D9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 3,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});

const tagStyles = StyleSheet.create({
  row: {
    marginBottom: 18,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#636E72',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pillText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
