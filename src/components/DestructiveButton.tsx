import React, { useCallback } from 'react';
import {
  Pressable,
  StyleSheet,
  ViewStyle,
  StyleProp,
  ActivityIndicator,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Haptics } from '@/lib/haptics';
import { AppText } from './AppText';
import { Colors, Motion, Spacing } from '@/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface DestructiveButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function DestructiveButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  style,
}: DestructiveButtonProps) {
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (disabled || loading) return;
    opacity.value = withTiming(0.6, { duration: Motion.fast });
    scale.value = withTiming(0.98, { duration: Motion.fast });
    void Haptics.selectionAsync().catch(() => {});
  }, [disabled, loading, opacity, scale]);

  const handlePressOut = useCallback(() => {
    opacity.value = withTiming(1, { duration: Motion.fast });
    scale.value = withTiming(1, { duration: Motion.fast });
  }, [opacity, scale]);

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled || loading}
      style={[styles.text, (disabled || loading) && styles.disabled, animatedStyle, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={Colors.red} />
      ) : (
        <AppText variant="subhead" style={{ color: Colors.red }}>
          {label}
        </AppText>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  text: {
    paddingVertical: Spacing.s,
    paddingHorizontal: Spacing.m,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  disabled: {
    opacity: 0.4,
  },
});

