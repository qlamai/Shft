import React, { useEffect, useState, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Network from 'expo-network';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';

import { AppText } from './AppText';
import { Colors, Spacing } from '@/theme';

export function OfflineBar() {
  const insets = useSafeAreaInsets();
  const [isOffline, setIsOffline] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  const translateY = useSharedValue(-40);
  const opacity = useSharedValue(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const handleNetworkChange = (state: Network.NetworkState) => {
      if (!mounted) return;
      const offline = state.isConnected === false || state.isInternetReachable === false;
      if (debounceTimer) clearTimeout(debounceTimer);

      if (offline) {
        // Debounce offline banner appearance by 1000ms to avoid flashing during quick handovers
        debounceTimer = setTimeout(() => {
          if (mounted) setIsOffline(true);
        }, 1000);
      } else {
        // Clear offline state immediately when back online
        setIsOffline(false);
      }
    };

    void Network.getNetworkStateAsync().then(handleNetworkChange);
    const subscription = Network.addNetworkStateListener(handleNetworkChange);

    return () => {
      mounted = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (isOffline) {
      setIsVisible(true);
      translateY.value = withTiming(0, { duration: 300 });
      opacity.value = withTiming(1, { duration: 300 });
    } else {
      translateY.value = withTiming(-40, { duration: 250 });
      opacity.value = withTiming(0, { duration: 250 });
      hideTimerRef.current = setTimeout(() => {
        setIsVisible(false);
      }, 300);
    }

    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, [isOffline, translateY, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  if (!isVisible) {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.container,
        { paddingTop: Math.max(insets.top, Spacing.xs) },
        animatedStyle,
      ]}
      pointerEvents="none"
    >
      <View style={styles.bar}>
        <Feather name="wifi-off" size={13} color={Colors.textSecondary} />
        <AppText
          variant="caption"
          style={styles.text}
          maxFontSizeMultiplier={1.3}
          numberOfLines={1}
        >
          Offline. Your moments will upload later.
        </AppText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    backgroundColor: Colors.surface1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
  },
  bar: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.m,
    gap: Spacing.xs,
  },
  text: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
});
