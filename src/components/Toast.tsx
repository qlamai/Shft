import React, { useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Animated as RNAnimated,
  ViewStyle,
  StyleProp,
  TouchableWithoutFeedback,
} from 'react-native';
import { AppText } from './AppText';
import { Colors, Radii, Spacing, Motion, ZIndex } from '@/theme';

export interface ToastProps {
  message: string;
  visible: boolean;
  onHide?: () => void;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

export function Toast({
  message,
  visible,
  onHide,
  duration = 2500,
  style,
}: ToastProps) {
  const opacity = useRef(new RNAnimated.Value(0)).current;
  const translateY = useRef(new RNAnimated.Value(16)).current;

  const hide = useCallback(() => {
    RNAnimated.parallel([
      RNAnimated.timing(opacity, {
        toValue: 0,
        duration: Motion.fast,
        useNativeDriver: true,
      }),
      RNAnimated.timing(translateY, {
        toValue: 16,
        duration: Motion.fast,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onHide?.();
    });
  }, [opacity, translateY, onHide]);

  useEffect(() => {
    if (visible) {
      RNAnimated.parallel([
        RNAnimated.timing(opacity, {
          toValue: 1,
          duration: Motion.fast,
          useNativeDriver: true,
        }),
        RNAnimated.timing(translateY, {
          toValue: 0,
          duration: Motion.fast,
          useNativeDriver: true,
        }),
      ]).start();

      const timer = setTimeout(() => {
        hide();
      }, duration);

      return () => clearTimeout(timer);
    } else {
      opacity.setValue(0);
      translateY.setValue(16);
    }
  }, [visible, duration, hide, opacity, translateY]);

  if (!visible) return null;

  return (
    <TouchableWithoutFeedback onPress={hide}>
      <RNAnimated.View
        style={[
          styles.toast,
          { opacity, transform: [{ translateY }] },
          style,
        ]}
      >
        <AppText variant="footnote" style={styles.text}>
          {message}
        </AppText>
      </RNAnimated.View>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    backgroundColor: Colors.surface2,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.s + 2,
    zIndex: ZIndex.toast,
    maxWidth: '85%',
  },
  text: {
    color: Colors.textPrimary,
    textAlign: 'center',
  },
});
