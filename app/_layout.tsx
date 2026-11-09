import 'react-native-url-polyfill/auto';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack, SplashScreen, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { supabase } from '@/lib/supabase';
import { syncPushToken, setupNotificationListeners } from '@/lib/notifications';
import { initSentry } from '@/lib/sentry';
import { OfflineBar } from '@/components/OfflineBar';
import { Colors } from '@/theme';

// Initialize safe crash reporting
initSentry();

// Keep splash screen visible while fonts load
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 30,
    },
  },
});

function AuthWatcher() {
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    // Setup push notification listener for deep links
    const cleanupNotifications = setupNotificationListeners(router);

    // Sync token on mount if signed in & agreed
    void syncPushToken();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      const rootSegment = segments[0];

      if (event === 'SIGNED_OUT' || !session) {
        if (rootSegment !== '(auth)' && rootSegment !== 'dev') {
          router.replace('/(auth)/welcome');
        }
        return;
      }

      if (event === 'SIGNED_IN') {
        void syncPushToken();
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('id, username')
            .eq('id', session.user.id)
            .single();

          if (!profile?.username) {
            router.replace('/(auth)/setup');
          } else if (rootSegment === '(auth)') {
            router.replace('/(tabs)');
          }
        } catch {
          router.replace('/(auth)/setup');
        }
      }
    });

    return () => {
      cleanupNotifications();
      subscription.unsubscribe();
    };
  }, [segments, router]);

  return null;
}

export default function RootLayout() {
  const isAndroid = Platform.OS === 'android';

  const [fontsLoaded, fontsError] = useFonts(
    isAndroid
      ? {
          Inter_400Regular,
          Inter_500Medium,
          Inter_600SemiBold,
          Inter_700Bold,
        }
      : {},
  );

  useEffect(() => {
    if (!isAndroid || fontsLoaded || fontsError) {
      SplashScreen.hideAsync();
    }
  }, [isAndroid, fontsLoaded, fontsError]);

  if (isAndroid && !fontsLoaded && !fontsError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: Colors.black }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <BottomSheetModalProvider>
            <StatusBar style="light" />
            <OfflineBar />
            <AuthWatcher />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: Colors.black },
                animation: 'fade',
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="(auth)" options={{ headerShown: false }} />
              <Stack.Screen
                name="dev/gallery"
                options={{
                  headerShown: false,
                  animation: 'slide_from_right',
                }}
              />
            </Stack>
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
