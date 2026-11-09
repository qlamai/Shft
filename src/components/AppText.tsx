import React from 'react';
import { Text, TextStyle, StyleSheet, Platform, StyleProp } from 'react-native';
import { Colors, Typography } from '@/theme';

export type TextVariant =
  | 'largeTitle'
  | 'title'
  | 'title2'
  | 'headline'
  | 'body'
  | 'subhead'
  | 'footnote'
  | 'caption';

export type TextColor = 'primary' | 'secondary';

export interface AppTextProps {
  variant?: TextVariant;
  color?: TextColor;
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
  numberOfLines?: number;
  tabular?: boolean;
  maxFontSizeMultiplier?: number;
}

const androidFontByWeight: Record<string, string> = {
  '400': 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
};

export function AppText({
  variant = 'body',
  color = 'primary',
  style,
  children,
  numberOfLines,
  tabular = false,
  maxFontSizeMultiplier = 1.3,
}: AppTextProps) {
  const typo = Typography[variant];
  const textColor =
    color === 'primary' ? Colors.textPrimary : Colors.textSecondary;

  const platformFont =
    Platform.OS === 'android'
      ? { fontFamily: androidFontByWeight[typo.fontWeight] ?? 'Inter_400Regular' }
      : {};

  const tabularStyle = tabular ? Typography.tabular : {};

  return (
    <Text
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        styles.base,
        typo,
        platformFont,
        tabularStyle,
        { color: textColor },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    includeFontPadding: false,
  },
});
