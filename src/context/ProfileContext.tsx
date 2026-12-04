import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { doc, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from '@/src/config/firebase';
import { useAuth } from './AuthContext';

export interface PlannedDate {
  date: string;      // YYYY-MM-DD
  groupSize: number; // 1-10 (1 = solo, 2+ = with friends)
}

export interface SeasonStats {
  avgSpeed: number;            // mph
  avgVertical: number;         // ft/day
  totalRuns: number;
  totalDays: number;
  difficultyBreakdown: { green: number; blue: number; black: number };
  avgLiftsPerDay: number;
  avgSkiTimeMinutes: number;
  avgLodgeTimeMinutes: number;
  showOnProfile: boolean;
}

export interface UserProfile {
  id: string;
  displayName: string;
  age: number;
  photos: string[];
  sport: 'ski' | 'snowboard' | 'both';
  stance: 'regular' | 'goofy' | 'n/a';
  vibe: 'apres' | 'backcountry' | 'parkrat' | 'cruiser' | 'sendit' | 'chill';
  level: 'green' | 'blue' | 'black' | 'doubleblack';
  lookingFor: 'date' | 'skibuddy' | 'both';
  isAtResort: boolean;
  resortId: string;
  plannedDates: PlannedDate[];
  plannedDateStrings: string[]; // denormalized for Firestore array-contains-any queries
  flaresRemaining: number;
  gender?: string;        // 'man' | 'woman' | 'nonbinary' | 'self-describe' | 'prefer-not-to-say'
  genderCustom?: string;  // only when gender === 'self-describe'
  showMe?: string[];      // ['men', 'women', 'everyone', 'nonbinary']
  seasonStats?: SeasonStats;
  /** Last presence heartbeat — drives the grid's staleness filter. */
  lastSeenAt?: Timestamp;
  lastResortId?: string;
}

type ProfileState = UserProfile | null | undefined; // undefined = still loading

interface ProfileContextValue {
  userProfile: ProfileState;
  setUserProfile: (profile: ProfileState) => void;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { authState } = useAuth();
  const [userProfile, setUserProfile] = useState<ProfileState>(undefined);

  useEffect(() => {
    if (!authState) {
      setUserProfile(null);
      return;
    }

    // Real-time listener so profile updates (isAtResort, flaresRemaining) propagate instantly
    const unsubscribe = onSnapshot(doc(db, 'users', authState.uid), (snap) => {
      if (!snap.exists()) {
        setUserProfile(null);
        return;
      }
      const data = snap.data();

      // Normalize plannedDates: handle both old string[] format and new PlannedDate[] format
      const rawDates = (data.plannedDates ?? []) as (string | PlannedDate)[];
      const plannedDates: PlannedDate[] = rawDates.map((d) =>
        typeof d === 'string' ? { date: d, groupSize: 1 } : d,
      );
      const plannedDateStrings = plannedDates.map((d) => d.date);

      setUserProfile({
        id: snap.id,
        ...data,
        plannedDates,
        plannedDateStrings,
      } as UserProfile);
    });

    return unsubscribe;
  }, [authState?.uid]);

  return (
    <ProfileContext.Provider value={{ userProfile, setUserProfile }}>
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used inside ProfileProvider');
  return ctx;
}
