import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Colors } from '@/theme';

export interface UnwatchedDotProps {
  size?: number;
}

// Small white dot indicating unwatched content
export function UnwatchedDot({ size = 6 }: UnwatchedDotProps) {
  return (
    <View
      style={[
        styles.unwatched,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  unwatched: {
    backgroundColor: Colors.textPrimary,
  },
});

