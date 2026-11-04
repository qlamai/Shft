import React from 'react';
import { View, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import { AppText } from './AppText';
import { Colors, Radii, Spacing } from '@/theme';

export interface GroupedListProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  header?: string;
  footer?: string;
}

export function GroupedList({
  children,
  style,
  header,
  footer,
}: GroupedListProps) {
  return (
    <View style={[styles.groupWrapper, style]}>
      {header && (
        <AppText variant="footnote" color="secondary" style={styles.header}>
          {header.toUpperCase()}
        </AppText>
      )}
      <View style={styles.group}>{children}</View>
      {footer && (
        <AppText variant="footnote" color="secondary" style={styles.footer}>
          {footer}
        </AppText>
      )}
    </View>
  );
}

// Re-export ListRow for convenience
export { ListRow, ListRowProps } from './ListRow';

const styles = StyleSheet.create({
  groupWrapper: {
    marginHorizontal: Spacing.xl,
  },
  header: {
    marginBottom: Spacing.s,
    marginLeft: Spacing.m,
    letterSpacing: 0.5,
  },
  footer: {
    marginTop: Spacing.s,
    marginLeft: Spacing.m,
  },
  group: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.button,
    overflow: 'hidden',
  },
});
