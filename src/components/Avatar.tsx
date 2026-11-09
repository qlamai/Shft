import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Image, ImageSource } from 'expo-image';
import { AppText } from './AppText';
import { Colors } from '@/theme';

export interface AvatarProps {
  /** If provided, renders a photo; otherwise renders an initial */
  uri?: string | ImageSource;
  /** Name from which we extract the first character */
  name: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  backgroundColor?: string;
}

export function Avatar({
  uri,
  name,
  size = 36,
  style,
  backgroundColor,
}: AvatarProps) {
  const initial = name.trim().charAt(0).toUpperCase();
  const radius = size / 2;

  if (uri) {
    const source = typeof uri === 'string' ? { uri } : uri;
    return (
      <View
        style={[
          styles.base,
          { width: size, height: size, borderRadius: radius },
          style,
        ]}
      >
        <Image
          source={source}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={200}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.base,
        styles.placeholder,
        backgroundColor ? { backgroundColor } : null,
        { width: size, height: size, borderRadius: radius },
        style,
      ]}
    >
      <AppText
        variant="footnote"
        style={{ color: Colors.textPrimary, fontSize: Math.round(size * 0.42), fontWeight: '600' }}
      >
        {initial}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
  placeholder: {
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
