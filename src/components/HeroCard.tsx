import React, { useCallback } from 'react';
import {
  View,
  StyleSheet,
  ViewStyle,
  StyleProp,
  Pressable,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Haptics } from '@/lib/haptics';
import { AppText } from './AppText';
import { Colors, Motion, Radii, Spacing } from '@/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface HeroCardProps {
  imageUri?: string | null;
  overline?: string;
  title: string;
  footnote?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

export function HeroCard({
  imageUri,
  overline,
  title,
  footnote,
  onPress,
  style,
  children,
}: HeroCardProps) {
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    if (!onPress) return;
    opacity.value = withTiming(0.6, { duration: Motion.fast });
    scale.value = withTiming(0.98, { duration: Motion.fast });
    void Haptics.selectionAsync().catch(() => {});
  }, [onPress, opacity, scale]);

  const handlePressOut = useCallback(() => {
    if (!onPress) return;
    opacity.value = withTiming(1, { duration: Motion.fast });
    scale.value = withTiming(1, { duration: Motion.fast });
  }, [onPress, opacity, scale]);

  const content = (
    <>
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          contentFit="cover"
          transition={300}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: Colors.surface2 },
          ]}
        />
      )}
      {/* Dark scrim at the bottom */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.85)']}
        locations={[0.2, 1.0]}
        style={styles.scrim}
      />
      <View style={styles.textContainer}>
        {overline && (
          <AppText variant="caption" color="secondary" style={styles.overline}>
            {overline.toUpperCase()}
          </AppText>
        )}
        <AppText variant="title2" style={styles.title}>
          {title}
        </AppText>
        {footnote && (
          <AppText variant="footnote" color="secondary">
            {footnote}
          </AppText>
        )}
      </View>
      {children}
    </>
  );

  if (onPress) {
    return (
      <AnimatedPressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[styles.card, animatedStyle, style]}
      >
        {content}
      </AnimatedPressable>
    );
  }

  return (
    <View style={[styles.card, style]}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.card,
    overflow: 'hidden',
    minHeight: 220,
    justifyContent: 'flex-end',
    backgroundColor: Colors.surface1,
  },
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: '35%',
  },
  textContainer: {
    padding: Spacing.xl,
    gap: Spacing.xs,
    zIndex: 1,
  },
  overline: {
    letterSpacing: 0.5,
  },
  title: {
    color: Colors.textPrimary,
  },
});
