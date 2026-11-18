// src/lib/notifications.ts
// Push notification token management & deep link handling

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useRouter } from 'expo-router';

import { savePushToken } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/useAppStore';
import { track } from '@/lib/analytics';

type AppRouter = ReturnType<typeof useRouter>;

// Configure foreground notification behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Registers device for push notifications and returns the Expo push token.
 * Fails silently inside Expo Go on Android or simulators.
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (!Device.isDevice) {
    return null;
  }

  // Check if running in Expo Go on Android where remote push is not supported
  const isExpoGo =
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  if (Platform.OS === 'android' && isExpoGo) {
    return null;
  }

  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF9F0A',
      });
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    const tokenData = await Notifications.getExpoPushTokenAsync({
      ...(projectId ? { projectId } : {}),
    });

    return tokenData.data;
  } catch {
    // Fail silently without error banner in Expo Go or offline mode
    return null;
  }
}

/**
 * Syncs the push token with Supabase:
 * - Only if notificationsAgreed is true (user tapped Allow on priming screen).
 * - Only if user is currently signed in.
 */
export async function syncPushToken(): Promise<void> {
  const notificationsAgreed = useAppStore.getState().notificationsAgreed;
  if (!notificationsAgreed) return;

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return;

  const token = await registerForPushNotificationsAsync();
  if (token) {
    try {
      await savePushToken(token);
    } catch {
      // Ignore network failure on token sync
    }
  }
}

let lastHandledNotificationId: string | null = null;

/**
 * Attaches notification response listeners for both cold start and background/foreground taps.
 * Opens data.url if provided.
 */
export function setupNotificationListeners(router: AppRouter): () => void {
  // 1. Cold start: check if app was opened via tapping a notification
  Notifications.getLastNotificationResponseAsync().then((response) => {
    if (response) {
      const notificationId = response.notification.request.identifier;
      if (notificationId && notificationId === lastHandledNotificationId) {
        return;
      }
      if (notificationId) {
        lastHandledNotificationId = notificationId;
      }
      void track('reminder_opened', {
        type: String(response.notification.request.content.data?.type ?? 'cold_start'),
      });
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.length > 0) {
        setTimeout(() => {
          router.push(url as never);
        }, 150);
      }
    }
  });

  // 2. Foreground / background notification tap listener
  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      const notificationId = response.notification.request.identifier;
      if (notificationId) {
        lastHandledNotificationId = notificationId;
      }
      void track('reminder_opened', {
        type: String(response.notification.request.content.data?.type ?? 'push'),
      });
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.length > 0) {
        router.push(url as never);
      }
    },
  );

  return () => {
    subscription.remove();
  };
}
