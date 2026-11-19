import 'react-native-url-polyfill/auto';
import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Stack, SplashScreen, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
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
import { initVideoCache } from '@/lib/videoCache';
import { initSentry } from '@/lib/sentry';
import { OfflineBar } from '@/components/OfflineBar';
import { Colors } from '@/theme';

// Initialize safe crash reporting
initSentry();

// Keep splash screen visible while fonts load (swallow rejection if native splash isn't active)
SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 1000 * 30,
    },
  },
});

// ─── Root Error Boundary (Steve Jobs Standard: Calm, Black, Informative) ──────

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[RootErrorBoundary] Uncaught startup error:', error, errorInfo);
    // Unconditionally hide native splash so user sees the recovery screen
    SplashScreen.hideAsync().catch(() => {});
  }

  handleReload = async () => {
    try {
      if (Updates.isEnabled) {
        await Updates.reloadAsync();
      } else {
        this.setState({ hasError: false, error: null });
      }
    } catch {
      this.setState({ hasError: false, error: null });
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={errorBoundaryStyles.container}>
          <Text style={errorBoundaryStyles.title}>Something went wrong</Text>
          <Text style={errorBoundaryStyles.message}>
            {this.state.error?.message || 'An unexpected startup error occurred.'}
          </Text>
          <Pressable style={errorBoundaryStyles.button} onPress={() => { void this.handleReload(); }}>
            <Text style={errorBoundaryStyles.buttonText}>Reload App</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const errorBoundaryStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    color: '#8E8E93',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
  },
  button: {
    backgroundColor: '#1C1C1E',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2C2C2E',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});

// ─── Auth & Notification Lifecycle Watcher ────────────────────────────────────

function AuthWatcher() {
  const router = useRouter();
  const segments = useSegments();
  const segmentsRef = React.useRef(segments);
  const isAuthReadyRef = React.useRef(false);

  useEffect(() => {
    segmentsRef.current = segments;
  }, [segments]);

  useEffect(() => {
    let cleanupNotifications: (() => void) | undefined;
    let authSub: { unsubscribe: () => void } | undefined;

    try {
      // Setup push notification listener for deep links
      cleanupNotifications = setupNotificationListeners(router);

      // Sync token on mount if signed in & agreed
      void syncPushToken().catch(() => {});
    } catch (err) {
      console.warn('[Startup] Push notification setup failed:', err);
    }

    try {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, session) => {
        try {
          const rootSegment = segmentsRef.current[0];

          // Never redirect while cold-start auth resolution is still in progress
          if (!isAuthReadyRef.current && event === 'INITIAL_SESSION') {
            return;
          }

          if (event === 'SIGNED_OUT') {
            queryClient.clear();
            if (rootSegment !== '(auth)' && rootSegment !== 'dev') {
              router.replace('/(auth)/welcome');
            }
            return;
          }

          if (event === 'SIGNED_IN' && session) {
            void syncPushToken().catch(() => {});
            try {
              const { data: profile } = await supabase
                .from('profiles')
                .select('id, username')
                .eq('id', session.user.id)
                .single();

              if (!profile?.username) {
                if (segmentsRef.current[0] === '(auth)') {
                  router.replace('/(auth)/setup');
                }
              } else if (segmentsRef.current[0] === '(auth)') {
                router.replace('/(tabs)');
              }
            } catch {
              // On transient network or profile check failure, only route if user is still in the auth flow
              if (segmentsRef.current[0] === '(auth)') {
                router.replace('/(auth)/setup');
              }
            }
          }
        } catch (authErr) {
          console.warn('[Startup] Auth event handling error:', authErr);
        }
      });
      authSub = subscription;
    } catch (err) {
      console.warn('[Startup] Auth listener registration failed:', err);
    }

    // Mark auth as ready once initial getSession resolves
    void (async () => {
      try {
        await supabase.auth.getSession();
      } catch (err) {
        console.warn('[Startup] getSession error in AuthWatcher:', err);
      } finally {
        isAuthReadyRef.current = true;
      }
    })();

    return () => {
      cleanupNotifications?.();
      authSub?.unsubscribe();
    };
  }, [router]);

  return null;
}

// ─── Root Layout Component ───────────────────────────────────────────────────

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

  const [forceReady, setForceReady] = React.useState(!isAndroid);

  // Auto-fetch OTA updates in background without abruptly reloading mid-session
  useEffect(() => {
    if (__DEV__) return;

    async function checkOtaUpdates() {
      try {
        if (!Updates.isEnabled) return;
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          // Silently cached for next cold start
        }
      } catch (err) {
        // Non-critical: ignore offline or server connection failures
        console.warn('[RootLayout] OTA update check failed:', err);
      }
    }

    void checkOtaUpdates();
  }, []);

  // Initialize offline video cache safely on startup
  useEffect(() => {
    void initVideoCache().catch((err) => {
      console.warn('[RootLayout] Video cache init error:', err);
    });
  }, []);

  // Guaranteed splash dismiss and fallback font activation
  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setForceReady(true);
      SplashScreen.hideAsync().catch(() => {});
    }, 1500);

    if (!isAndroid || fontsLoaded || fontsError) {
      setForceReady(true);
      SplashScreen.hideAsync().catch(() => {});
    }

    return () => clearTimeout(safetyTimer);
  }, [isAndroid, fontsLoaded, fontsError]);

  if (isAndroid && !fontsLoaded && !fontsError && !forceReady) {
    return null;
  }

  return (
    <RootErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: Colors.black }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <BottomSheetModalProvider>
              <StatusBar style="light" />
              <OfflineBar />
              <AuthWatcher />
              <RootErrorBoundary>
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
              </RootErrorBoundary>
            </BottomSheetModalProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );
}
