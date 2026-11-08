import React, { useCallback } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Switch,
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

export interface ListRowProps {
  title: string;
  subtitle?: string;
  value?: string;
  showChevron?: boolean;
  switchValue?: boolean;
  onSwitchChange?: (val: boolean) => void;
  onPress?: () => void;
  /** If true, do not render the bottom hairline separator */
  isLast?: boolean;
  left?: React.ReactNode;
  right?: React.ReactNode;
  destructive?: boolean;
}

export function ListRow({
  title,
  subtitle,
  value,
  showChevron = false,
  switchValue,
  onSwitchChange,
  onPress,
  isLast = false,
  left,
  right,
  destructive = false,
}: ListRowProps) {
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

  const hasSwitch = switchValue !== undefined && onSwitchChange !== undefined;

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={!onPress}
      style={[styles.row, animatedStyle]}
    >
      {left && <View style={styles.leftSlot}>{left}</View>}
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <AppText
            variant="body"
            style={[styles.title, destructive && { color: Colors.red }]}
          >
            {title}
          </AppText>
          <View style={styles.right}>
            {right}
            {value !== undefined && (
              <AppText variant="body" color="secondary">
                {value}
              </AppText>
            )}
            {hasSwitch && (
              <Switch
                value={switchValue}
                onValueChange={onSwitchChange}
                trackColor={{ true: Colors.green, false: Colors.surface3 }}
                thumbColor={Colors.textPrimary}
              />
            )}
            {showChevron && !hasSwitch && (
              <AppText variant="body" color="secondary" style={styles.chevron}>
                {'›'}
              </AppText>
            )}
          </View>
        </View>
        {subtitle && (
          <AppText variant="footnote" color="secondary" style={styles.subtitle}>
            {subtitle}
          </AppText>
        )}
        {!isLast && <View style={styles.separator} />}
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.m,
    minHeight: 44,
    backgroundColor: Colors.surface1,
  },
  leftSlot: {
    marginRight: Spacing.m,
  },
  content: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: Spacing.m,
    paddingVertical: Spacing.m,
  },
  title: {
    flex: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
    marginLeft: Spacing.s,
  },
  chevron: {
    fontSize: 20,
    lineHeight: 22,
  },
  subtitle: {
    marginBottom: Spacing.s,
    paddingRight: Spacing.m,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.hairline,
  },
});

