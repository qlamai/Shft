import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';

function getDefaultLanguage(): 'en' | 'hi' {
  try {
    const locales = Localization.getLocales();
    const primary = locales[0]?.languageCode?.toLowerCase();
    if (primary === 'hi') return 'hi';
  } catch {}
  return 'en';
}

interface AppState {
  joinIntent: boolean;
  setJoinIntent: (intent: boolean) => void;
  pendingInviteCode: string | null;
  setPendingInviteCode: (code: string | null) => void;
  cameraAgreed: boolean;
  setCameraAgreed: (agreed: boolean) => void;
  notificationsAgreed: boolean;
  setNotificationsAgreed: (agreed: boolean) => void;
  guidelinesAgreed: boolean;
  setGuidelinesAgreed: (agreed: boolean) => void;
  resetOnboardingFlags: () => void;
  clearUserSessionState: () => void;

  // Sounds setting (off by default)
  soundsEnabled: boolean;
  setSoundsEnabled: (enabled: boolean) => void;

  // Privacy-first analytics setting (enabled by default)
  analyticsEnabled: boolean;
  setAnalyticsEnabled: (enabled: boolean) => void;

  // Quiet hours (11 PM - 8 AM local time, enabled by default)
  quietHoursEnabled: boolean;
  setQuietHoursEnabled: (enabled: boolean) => void;

  // Seen reveals (each reveal plays once per pickId)
  seenPickIds: string[];
  markPickSeen: (pickId: string) => void;
  isPickSeen: (pickId: string) => boolean;

  // Local persisted dev subscription state (for offline / Expo Go dev testing)
  devPlanOverride: 'free' | 'plus' | null;
  setDevPlanOverride: (plan: 'free' | 'plus' | null) => void;

  // Language setting ('en' = English, 'hi' = Hindi)
  language: 'en' | 'hi';
  setLanguage: (lang: 'en' | 'hi') => void;

  // Reduced motion override (null = follow system)
  reduceMotionOverride: boolean | null;
  setReduceMotionOverride: (override: boolean | null) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      joinIntent: false,
      setJoinIntent: (intent) => set({ joinIntent: intent }),
      pendingInviteCode: null,
      setPendingInviteCode: (code) => set({ pendingInviteCode: code }),
      cameraAgreed: false,
      setCameraAgreed: (agreed) => set({ cameraAgreed: agreed }),
      notificationsAgreed: false,
      setNotificationsAgreed: (agreed) => set({ notificationsAgreed: agreed }),
      guidelinesAgreed: false,
      setGuidelinesAgreed: (agreed) => set({ guidelinesAgreed: agreed }),
      resetOnboardingFlags: () =>
        set({
          joinIntent: false,
          cameraAgreed: false,
          notificationsAgreed: false,
          guidelinesAgreed: false,
        }),
      clearUserSessionState: () =>
        set({
          pendingInviteCode: null,
          seenPickIds: [],
          devPlanOverride: null,
          joinIntent: false,
        }),

      soundsEnabled: false,
      setSoundsEnabled: (enabled) => set({ soundsEnabled: enabled }),

      analyticsEnabled: true,
      setAnalyticsEnabled: (enabled) => set({ analyticsEnabled: enabled }),

      quietHoursEnabled: true,
      setQuietHoursEnabled: (enabled) => set({ quietHoursEnabled: enabled }),

      seenPickIds: [],
      markPickSeen: (pickId) => {
        const current = get().seenPickIds;
        if (!current.includes(pickId)) {
          set({ seenPickIds: [...current, pickId] });
        }
      },
      isPickSeen: (pickId) => get().seenPickIds.includes(pickId),

      devPlanOverride: null,
      setDevPlanOverride: (plan) => set({ devPlanOverride: plan }),

      language: getDefaultLanguage(),
      setLanguage: (language) => set({ language }),

      reduceMotionOverride: null,
      setReduceMotionOverride: (reduceMotionOverride) => set({ reduceMotionOverride }),
    }),
    {
      name: 'shft-app-store',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
