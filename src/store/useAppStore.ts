import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface AppState {
  joinIntent: boolean;
  setJoinIntent: (intent: boolean) => void;
  cameraAgreed: boolean;
  setCameraAgreed: (agreed: boolean) => void;
  notificationsAgreed: boolean;
  setNotificationsAgreed: (agreed: boolean) => void;
  guidelinesAgreed: boolean;
  setGuidelinesAgreed: (agreed: boolean) => void;
  resetOnboardingFlags: () => void;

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
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      joinIntent: false,
      setJoinIntent: (intent) => set({ joinIntent: intent }),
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
    }),
    {
      name: 'shft-app-store',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
