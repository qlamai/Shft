import React, { useEffect, useState } from 'react';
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

  const translateY = useSharedValue(-40);
  const opacity = useSharedValue(0);

  useEffect(() => {
    let mounted = true;

    // Check initial network state
    void Network.getNetworkStateAsync().then((state) => {
      if (mounted) {
        const offline = state.isConnected === false || state.isInternetReachable === false;
        setIsOffline(offline);
      }
    });

    // Listen for connection changes
    const subscription = Network.addNetworkStateListener((state) => {
      if (mounted) {
        const offline = state.isConnected === false || state.isInternetReachable === false;
        setIsOffline(offline);
      }
    });

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (isOffline) {
      translateY.value = withTiming(0, { duration: 300 });
      opacity.value = withTiming(1, { duration: 300 });
    } else {
      translateY.value = withTiming(-40, { duration: 250 });
      opacity.value = withTiming(0, { duration: 250 });
    }
  }, [isOffline, translateY, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  if (!isOffline && opacity.value === 0) {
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.m,
    gap: Spacing.xs,
  },
  text: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});

