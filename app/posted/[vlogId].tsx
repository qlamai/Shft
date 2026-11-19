import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
} from 'react-native-reanimated';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { PreparingVideoModal } from '@/components/PreparingVideoModal';
import { Haptics } from '@/lib/haptics';
import { useVlog, useVlogClips } from '@/hooks/useVlogs';
import { useGroup, useGroupStreak } from '@/hooks/useGroups';
import { useShareVlog } from '@/hooks/useShareVlog';
import { Colors, Spacing } from '@/theme';

// ─── 500 ms Line Drawing Checkmark in Circle ──────────────────────────────────

function AnimatedCheckmark() {
  const circleScale = useSharedValue(0.7);
  const circleOpacity = useSharedValue(0);
  const stroke1Width = useSharedValue(0);
  const stroke2Width = useSharedValue(0);

  useEffect(() => {
    // 0-150 ms: Circle fades in & pops up
    circleOpacity.value = withTiming(1, { duration: 150 });
    circleScale.value = withTiming(1, { duration: 200 });

    // 150-300 ms: Downward short stroke (15 px)
    stroke1Width.value = withDelay(150, withTiming(15, { duration: 150 }));

    // 300-500 ms: Upward long stroke (28 px)
    stroke2Width.value = withDelay(300, withTiming(28, { duration: 200 }));

    // Trigger success haptic at completion
    const timer = setTimeout(() => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, 500);

    return () => clearTimeout(timer);
  }, [circleScale, circleOpacity, stroke1Width, stroke2Width]);

  const animatedCircleStyle = useAnimatedStyle(() => ({
    opacity: circleOpacity.value,
    transform: [{ scale: circleScale.value }],
  }));

  const animatedStroke1Style = useAnimatedStyle(() => ({
    width: stroke1Width.value,
  }));

  const animatedStroke2Style = useAnimatedStyle(() => ({
    width: stroke2Width.value,
  }));

  return (
    <Animated.View style={[styles.circle, animatedCircleStyle]}>
      {/* Downward stroke (starts at (20, 34) down to (30.6, 44.6)) */}
      <View style={styles.stroke1Container}>
        <Animated.View style={[styles.stroke, animatedStroke1Style]} />
      </View>

      {/* Upward stroke (starts at (30.6, 44.6) up to (49.3, 23.8)) */}
      <View style={styles.stroke2Container}>
        <Animated.View style={[styles.stroke, animatedStroke2Style]} />
      </View>
    </Animated.View>
  );
}

// ─── Posted Screen ────────────────────────────────────────────────────────────

export default function PostedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { vlogId } = useLocalSearchParams<{ vlogId: string }>();
  const [localToast, setLocalToast] = useState<string | null>(null);

  const { data: vlog } = useVlog(vlogId ?? '');
  const { data: group } = useGroup(vlog?.group_id ?? '');
  const { data: streak } = useGroupStreak(vlog?.group_id ?? '');
  const { data: clips } = useVlogClips(vlog?.pick_id ?? '');

  const MILESTONE_DAYS = [7, 30, 100, 365];
  const streakCurrent = streak?.current ?? 0;
  const isMilestone = MILESTONE_DAYS.includes(streakCurrent);

  useEffect(() => {
    if (isMilestone) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [isMilestone]);

  const {
    isPreparing,
    toastMessage: shareToast,
    clearToast: clearShareToast,
    handleShare,
    cancelShare,
  } = useShareVlog(vlog, clips);

  // Calculate moments and duration
  const momentsCount = clips?.length ?? 0;
  const totalDurationSec = Math.round(
    clips?.reduce((acc, c) => acc + (c.duration_sec ?? 0), 0) ?? 0,
  );

  const minutes = Math.floor(totalDurationSec / 60);
  const seconds = totalDurationSec % 60;
  const durationText = `${minutes}:${String(seconds).padStart(2, '0')}`;
  const momentsText = `${momentsCount} ${momentsCount === 1 ? 'moment' : 'moments'}`;

  const groupName = group?.name ?? 'Your group';
  const displayedToast = localToast || shareToast;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.centerContent}>
        <AnimatedCheckmark />

        <View style={styles.textBlock}>
          <AppText variant="largeTitle" style={styles.title}>
            Posted.
          </AppText>
          <AppText variant="body" color="secondary" style={styles.subtitle}>
            {groupName} can watch your day.
          </AppText>
          <AppText variant="footnote" color="secondary" style={styles.footnote}>
            {momentsText} · {durationText}
            {streakCurrent > 0 ? ` · Day ${streakCurrent}` : ''}
          </AppText>
          {isMilestone && (
            <AppText variant="footnote" color="secondary" style={styles.milestoneLine}>
              Day {streakCurrent}.
            </AppText>
          )}
        </View>
      </View>

      <View style={[styles.bottomBlock, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <PrimaryButton
          label="Done"
          onPress={() => router.replace('/(tabs)')}
        />
        <View style={styles.shareButtonWrapper}>
          <TextButton
            label="Share"
            onPress={handleShare}
          />
        </View>
      </View>

      <PreparingVideoModal
        visible={isPreparing}
        onCancel={cancelShare}
      />

      <Toast
        message={displayedToast ?? ''}
        visible={!!displayedToast}
        onHide={() => {
          setLocalToast(null);
          clearShareToast();
        }}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.black,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xl,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xxl,
    position: 'relative',
  },
  stroke: {
    height: 3.5,
    borderRadius: 1.75,
    backgroundColor: Colors.textPrimary,
  },
  stroke1Container: {
    position: 'absolute',
    left: 17.8,
    top: 37.5,
    width: 15,
    height: 3.5,
    transform: [{ rotate: '45deg' }],
    justifyContent: 'center',
  },
  stroke2Container: {
    position: 'absolute',
    left: 25.95,
    top: 32.45,
    width: 28,
    height: 3.5,
    transform: [{ rotate: '-48deg' }],
    justifyContent: 'center',
  },
  textBlock: {
    alignItems: 'center',
  },
  title: {
    marginBottom: Spacing.s,
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: Spacing.m,
  },
  footnote: {
    textAlign: 'center',
    opacity: 0.8,
  },
  milestoneLine: {
    textAlign: 'center',
    marginTop: Spacing.xs,
  },
  bottomBlock: {
    width: '100%',
    paddingBottom: Spacing.m,
  },
  shareButtonWrapper: {
    marginTop: Spacing.s,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
});
