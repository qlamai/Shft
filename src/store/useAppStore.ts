import { create } from 'zustand';

interface AppState {
  joinIntent: boolean;
  setJoinIntent: (intent: boolean) => void;
  cameraAgreed: boolean;
  setCameraAgreed: (agreed: boolean) => void;
  notificationsAgreed: boolean;
  setNotificationsAgreed: (agreed: boolean) => void;
  resetOnboardingFlags: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  joinIntent: false,
  setJoinIntent: (intent) => set({ joinIntent: intent }),
  cameraAgreed: false,
  setCameraAgreed: (agreed) => set({ cameraAgreed: agreed }),
  notificationsAgreed: false,
  setNotificationsAgreed: (agreed) => set({ notificationsAgreed: agreed }),
  resetOnboardingFlags: () =>
    set({
      joinIntent: false,
      cameraAgreed: false,
      notificationsAgreed: false,
    }),
}));

