// app/reveal/[pickId].tsx
// Daily pick reveal screen (calm, pure black, line-by-line reveal)

import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  StyleSheet,
  AccessibilityInfo,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  useReducedMotion,
} from 'react-native-reanimated';
import { createAudioPlayer } from 'expo-audio';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Sheet } from '@/components/Sheet';
import { Skeleton } from '@/components/Skeleton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { getTodayPrompt } from '@/lib/prompts';
import { useTranslation } from '@/lib/i18n';
import {
  skipTurn,
  notifyPicked,
  getRemainingSkips,
  getPersonalisedGroupPrompt,
} from '@/lib/api';

import { useMyProfile } from '@/hooks/useProfile';
import { useDailyPick } from '@/hooks/useVlogs';
import { useAppStore } from '@/store/useAppStore';
import { Colors, Spacing, Radii } from '@/theme';

export default function RevealScreen() {
  const router = useRouter();
  const { pickId } = useLocalSearchParams<{ pickId: string }>();
  const { t, language } = useTranslation();

  const { data: myProfile } = useMyProfile();
  const { data: pick, isLoading } = useDailyPick(pickId ?? '');

  const soundsEnabled = useAppStore((state) => state.soundsEnabled);
  const markPickSeen = useAppStore((state) => state.markPickSeen);
  const reduceMotionOverride = useAppStore((state) => state.reduceMotionOverride);
  const systemReducedMotion = useReducedMotion();
  const reduceMotion = reduceMotionOverride !== null ? reduceMotionOverride : Boolean(systemReducedMotion);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [remainingSkips, setRemainingSkips] = useState<number | null>(null);
  const [isSkipping, setIsSkipping] = useState(false);
  const [promptText, setPromptText] = useState<string>(() => {
    const p = getTodayPrompt();
    return p[language] || p.en;
  });
  const passSheetRef = useRef<BottomSheetModal>(null);

  // Mark pick as seen so it does not auto-open again
  useEffect(() => {
    if (pickId) {
      markPickSeen(pickId);
      const isMe = pick?.user_id === myProfile?.id;
      void track('reveal_seen', { pickId, isMe });
    }
  }, [pickId, pick, myProfile, markPickSeen]);

  const isMe = pick?.user_id === myProfile?.id;
  const groupName = pick?.groups?.name ?? 'Group';
  const pickedProfile = pick?.profiles;
  const pickedName = isMe ? (language === 'hi' ? 'आप' : 'you') : pickedProfile?.name ?? 'Someone';
  const pickedAvatar = isMe
    ? myProfile?.avatar_url
    : pickedProfile?.avatar_url;

  // Day of week in Asia/Kolkata timezone
  const dayOfWeek = useMemo(() => {
    if (!pick?.pick_date) return '';
    const dateObj = new Date(`${pick.pick_date}T00:00:00`);
    const locale = language === 'hi' ? 'hi-IN' : 'en-US';
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      timeZone: 'Asia/Kolkata',
    })
      .format(dateObj)
      .toUpperCase();
  }, [pick?.pick_date, language]);

  const overlineText = `${groupName.toUpperCase()} · ${dayOfWeek}`;

  // Fetch DB/personalised prompt if AI is enabled (fallback to local deterministic 365-prompt bank)
  useEffect(() => {
    if (!pick?.group_id) return;
    const tz = pick.groups?.timezone ?? 'Asia/Kolkata';
    const aiEnabled = pick.groups?.ai_features_enabled ?? true;
    void getPersonalisedGroupPrompt(pick.group_id, aiEnabled, tz, language).then((text) => {
      if (text) setPromptText(text);
    });
  }, [pick?.group_id, pick?.groups?.timezone, pick?.groups?.ai_features_enabled, language]);

  // Compute remaining skips this week when it is the user's turn
  useEffect(() => {
    if (!isMe || !pick?.group_id) return;
    const skipsPerWeek = pick.groups?.skips_per_week ?? 1;
    void getRemainingSkips(pick.group_id, skipsPerWeek).then(setRemainingSkips);
  }, [isMe, pick?.group_id, pick?.groups?.skips_per_week]);

  const handleConfirmPass = async () => {
    if (!pick) return;
    setIsSkipping(true);
    try {
      const nextUser = await skipTurn(pick.id);
      passSheetRef.current?.dismiss();
      if (nextUser) {
        void notifyPicked(pick.id, myProfile?.id);
        setToastMessage('Turn passed.');
      } else {
        setToastMessage('Nobody left to pass to — today is a rest day.');
      }
      setTimeout(() => {
        router.replace('/(tabs)');
      }, 1100);
    } catch (err: unknown) {
      passSheetRef.current?.dismiss();
      setToastMessage(err instanceof Error ? err.message : 'Could not pass turn.');
    } finally {
      setIsSkipping(false);
    }
  };

  // Live countdown
  const [timeLeft, setTimeLeft] = useState('00:00:00');

  useEffect(() => {
    if (!pick?.deadline) return;

    const updateTimer = () => {
      const deadlineMs = new Date(pick.deadline).getTime();
      const nowMs = Date.now();
      const diff = Math.max(0, deadlineMs - nowMs);

      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);

      setTimeLeft(
        `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
      );
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [pick?.deadline]);

  // Animation values
  const avatarOpacity = useSharedValue(0);
  const avatarScale = useSharedValue(0.95);
  const line1Opacity = useSharedValue(0);
  const line2Opacity = useSharedValue(0);
  const detailsOpacity = useSharedValue(0);

  const hapticFiredRef = useRef(false);
  const audioPlayerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);

  useEffect(() => {
    return () => {
      try {
        audioPlayerRef.current?.release();
        audioPlayerRef.current = null;
      } catch {
        // Fail silently
      }
    };
  }, []);

  useEffect(() => {
    if (isLoading || !pick) return;

    if (reduceMotion) {
      // Skip animations if reduce motion is enabled
      avatarOpacity.value = 1;
      avatarScale.value = 1;
      line1Opacity.value = 1;
      line2Opacity.value = 1;
      detailsOpacity.value = 1;

      if (!hapticFiredRef.current) {
        hapticFiredRef.current = true;
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
      }
      return;
    }

    // Line-by-line reveal sequence
    // t = 0: Avatar & Line 1 ("Today,") fade in
    avatarOpacity.value = withTiming(1, { duration: 350 });
    avatarScale.value = withTiming(1, { duration: 350 });
    line1Opacity.value = withTiming(1, { duration: 300 });

    // t = 600 ms: Line 2 ("it's you." or "it's {Name}.") fades in
    line2Opacity.value = withDelay(600, withTiming(1, { duration: 350 }));
    detailsOpacity.value = withDelay(600, withTiming(1, { duration: 400 }));

    const timer = setTimeout(() => {
      if (!hapticFiredRef.current) {
        hapticFiredRef.current = true;
        // ONE rigid haptic as line 2 appears
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});

        // Optional soft tone if enabled in settings
        if (soundsEnabled) {
          try {
            const player = createAudioPlayer(require('@/assets/sounds/reveal.wav'));
            audioPlayerRef.current = player;
            player.play();
          } catch {
            // Fail silently
          }
        }
      }
    }, 600);

    return () => {
      clearTimeout(timer);
      try {
        audioPlayerRef.current?.release();
        audioPlayerRef.current = null;
      } catch {
        // Fail silently
      }
    };
  }, [
    isLoading,
    pick,
    reduceMotion,
    soundsEnabled,
    avatarOpacity,
    avatarScale,
    line1Opacity,
    line2Opacity,
    detailsOpacity,
  ]);

  // Reanimated styles (NO dependency arrays on native)
  const animatedAvatarStyle = useAnimatedStyle(() => ({
    opacity: avatarOpacity.value,
    transform: [{ scale: avatarScale.value }],
  }));

  const animatedLine1Style = useAnimatedStyle(() => ({
    opacity: line1Opacity.value,
  }));

  const animatedLine2Style = useAnimatedStyle(() => ({
    opacity: line2Opacity.value,
  }));

  const animatedDetailsStyle = useAnimatedStyle(() => ({
    opacity: detailsOpacity.value,
  }));

  if (isLoading || !pick) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <Skeleton width={180} height={20} borderRadius={10} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Overline */}
      <View style={styles.topBar}>
        <AppText variant="caption" color="secondary" style={styles.overline}>
          {overlineText}
        </AppText>
      </View>

      {/* Center Content */}
      <View style={styles.centerSection}>
        {/* Avatar with thin white ring */}
        <Animated.View style={[styles.avatarWrapper, animatedAvatarStyle]}>
          <View style={styles.avatarRing}>
            <Avatar
              uri={pickedAvatar ?? undefined}
              name={pickedName}
              size={84}
            />
          </View>
        </Animated.View>

        {/* Title: Line 1 + Line 2 */}
        <View style={styles.titleBlock}>
          <Animated.View style={animatedLine1Style}>
            <AppText variant="largeTitle" color="secondary" style={styles.titleLine1}>
              Today,
            </AppText>
          </Animated.View>
          <Animated.View style={animatedLine2Style}>
            <AppText variant="largeTitle" style={styles.titleLine2}>
              {isMe ? "it's you." : `it's ${pickedName}.`}
            </AppText>
          </Animated.View>
        </View>

        {/* Countdown & Footnote */}
        <Animated.View style={[styles.countdownBlock, animatedDetailsStyle]}>
          {isMe ? (
            <>
              <AppText variant="largeTitle" style={styles.countdownText}>
                {timeLeft}
              </AppText>
              <AppText variant="footnote" color="secondary" style={styles.footnote}>
                left to film your day
              </AppText>
              <View style={styles.promptBox}>
                <AppText variant="subhead" color="secondary" style={styles.promptText}>
                  {promptText}
                </AppText>
              </View>
            </>
          ) : (
            <AppText variant="body" color="secondary" style={styles.otherNote}>
              You’ll be told when their day is ready.
            </AppText>
          )}
        </Animated.View>
      </View>

      {/* Action Buttons */}
      <Animated.View style={[styles.bottomSection, animatedDetailsStyle]}>
        {isMe ? (
          <>
            <PrimaryButton
              label={t('today_start_filming')}
              accessibilityLabel={t('today_start_filming')}
              accessibilityRole="button"
              accessibilityHint="Opens camera to record up to 10 clips before midnight"
              onPress={() => {
                router.replace({
                  pathname: '/record/[groupId]',
                  params: { groupId: pick.group_id },
                });
              }}
            />
            {(pick.groups?.skips_per_week ?? 1) > 0 &&
              (remainingSkips === null || remainingSkips > 0) && (
              <View style={styles.passButtonWrapper}>
                <TextButton
                  label={
                    language === 'hi'
                      ? `बारी छोड़ें · ${remainingSkips ?? pick.groups?.skips_per_week ?? 1} बाकी`
                      : `Pass my turn · ${remainingSkips ?? pick.groups?.skips_per_week ?? 1} left this week`
                  }
                  accessibilityLabel="Pass turn to another member"
                  accessibilityRole="button"
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    passSheetRef.current?.present();
                  }}
                />
              </View>
            )}
          </>
        ) : (
          <PrimaryButton
            label={t('got_it')}
            accessibilityLabel={t('got_it')}
            accessibilityRole="button"
            onPress={() => router.replace('/(tabs)')}
          />
        )}
      </Animated.View>

      <Sheet ref={passSheetRef} snapPoints={['40%']}>
        <View style={styles.passSheetBody}>
          <AppText variant="headline">Pass your turn?</AppText>
          <AppText variant="subhead" color="secondary" style={styles.passSheetText}>
            Your turn passes to whoever has waited longest. You have{' '}
            {remainingSkips ?? pick.groups?.skips_per_week ?? 1}{' '}
            {(remainingSkips ?? 1) === 1 ? 'pass' : 'passes'} left this week.
          </AppText>
          <View style={styles.passSheetActions}>
            <PrimaryButton
              label="Keep my turn"
              onPress={() => passSheetRef.current?.dismiss()}
            />
            <TextButton
              label={isSkipping ? 'Passing…' : 'Pass my turn'}
              onPress={handleConfirmPass}
              disabled={isSkipping}
            />
          </View>
        </View>
      </Sheet>

      <Toast
        message={toastMessage ?? ''}
        visible={!!toastMessage}
        onHide={() => setToastMessage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.black,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.l,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: Colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    alignItems: 'center',
    paddingTop: Spacing.m,
  },
  overline: {
    letterSpacing: 1.2,
    textAlign: 'center',
  },
  centerSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarWrapper: {
    marginBottom: Spacing.xl,
  },
  avatarRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    alignItems: 'center',
    marginBottom: Spacing.xxl,
  },
  titleLine1: {
    textAlign: 'center',
  },
  titleLine2: {
    textAlign: 'center',
  },
  countdownBlock: {
    alignItems: 'center',
  },
  countdownText: {
    fontVariant: ['tabular-nums'],
    letterSpacing: 1.5,
    marginBottom: Spacing.xs,
  },
  footnote: {
    textAlign: 'center',
  },
  otherNote: {
    textAlign: 'center',
    maxWidth: 260,
  },
  bottomSection: {
    width: '100%',
    paddingBottom: Spacing.m,
  },
  passButtonWrapper: {
    marginTop: Spacing.s,
    alignItems: 'center',
  },
  promptBox: {
    marginTop: Spacing.xl,
    backgroundColor: Colors.surface1,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.s,
    maxWidth: 300,
  },
  promptText: {
    textAlign: 'center',
  },
  passSheetBody: {
    gap: Spacing.m,
    paddingTop: Spacing.s,
  },
  passSheetText: {
    lineHeight: 20,
  },
  passSheetActions: {
    gap: Spacing.m,
    marginTop: Spacing.s,
    alignItems: 'center',
  },
});
