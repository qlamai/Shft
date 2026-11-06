import * as ExpoHaptics from 'expo-haptics';

/**
 * Safe Haptics wrapper that swallows UnavailabilityError
 * on platforms/devices where haptics are not supported.
 */
export const Haptics = {
  selectionAsync: () => ExpoHaptics.selectionAsync().catch(() => {}),
  notificationAsync: (type?: ExpoHaptics.NotificationFeedbackType) =>
    ExpoHaptics.notificationAsync(type).catch(() => {}),
  impactAsync: (style?: ExpoHaptics.ImpactFeedbackStyle) =>
    ExpoHaptics.impactAsync(style).catch(() => {}),
  NotificationFeedbackType: ExpoHaptics.NotificationFeedbackType,
  ImpactFeedbackStyle: ExpoHaptics.ImpactFeedbackStyle,
};

