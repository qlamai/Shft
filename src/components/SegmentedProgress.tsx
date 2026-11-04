import React from 'react';
import { View, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import { Colors, Spacing } from '@/theme';

export interface SegmentedProgressProps {
  /** Total number of segments */
  total: number;
  /** Number of fully completed segments */
  filled: number;
  /** Progress of the currently active segment (0–1) */
  activeProgress?: number;
  style?: StyleProp<ViewStyle>;
}

export function SegmentedProgress({
  total,
  filled,
  activeProgress = 0,
  style,
}: SegmentedProgressProps) {
  const safeTotal = Math.max(1, total);
  const segments = Array.from({ length: safeTotal });

  return (
    <View style={[styles.container, style]}>
      {segments.map((_, i) => {
        const isComplete = i < filled;
        const isActive = i === filled;
        const progress = isActive ? Math.min(Math.max(activeProgress, 0), 1) : isComplete ? 1 : 0;

        return (
          <View key={i} style={styles.track}>
            <View
              style={[
                styles.fill,
                { width: `${progress * 100}%` as `${number}%` },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: Spacing.xs,
    height: 2,
  },
  track: {
    flex: 1,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: 1,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: Colors.textPrimary,
    borderRadius: 1,
  },
});
