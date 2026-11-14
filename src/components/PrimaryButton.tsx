import React, { useCallback } from 'react';
import {
  Pressable,
  StyleSheet,
  ViewStyle,
  ActivityIndicator,
  StyleProp,
  AccessibilityRole,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Haptics } from '@/lib/haptics';
import { AppText } from './AppText';
import { Colors, Motion, Radii, Spacing } from '@/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityHint?: string;
}

export function PrimaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  style,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityHint,
}: PrimaryButtonProps) {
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
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      style={[
        styles.primary,
        disabled && styles.disabled,
        animatedStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={Colors.black} />
      ) : (
        <AppText variant="headline" style={{ color: Colors.black }}>
          {label}
        </AppText>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  primary: {
    backgroundColor: Colors.textPrimary,
    borderRadius: Radii.pill,
    paddingVertical: Spacing.m + 2,
    paddingHorizontal: Spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  disabled: {
    opacity: 0.4,
  },
});

