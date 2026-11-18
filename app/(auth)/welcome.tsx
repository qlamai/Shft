import React, { useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Updates from 'expo-updates';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { useAppStore } from '@/store/useAppStore';
import { Colors, Spacing } from '@/theme';

export default function WelcomeScreen() {
  const router = useRouter();
  const setJoinIntent = useAppStore((state) => state.setJoinIntent);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleContinue = () => {
    setJoinIntent(false);
    router.push('/(auth)/login');
  };

  const handleJoinWithCode = () => {
    setJoinIntent(true);
    router.push('/(auth)/login');
  };

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    void Haptics.selectionAsync().catch(() => {});
    if (!Updates.isEnabled) {
      setToastMessage('Updates disabled in development mode');
      return;
    }
    setCheckingUpdate(true);
    try {
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        setToastMessage('Downloading update…');
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        setToastMessage('Up to date');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Update check failed';
      setToastMessage(msg);
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Top wordmark */}
        <View style={styles.wordmarkContainer}>
          <AppText variant="headline" style={styles.wordmark}>
            shft
          </AppText>
        </View>

        {/* Hero text block */}
        <View style={styles.heroBlock}>
          <Animated.View entering={FadeIn.duration(400).delay(100)}>
            <AppText variant="largeTitle" style={styles.heroLine}>
              One friend.
            </AppText>
          </Animated.View>

          <Animated.View entering={FadeIn.duration(400).delay(400)}>
            <AppText variant="largeTitle" style={styles.heroLine}>
              One day.
            </AppText>
          </Animated.View>

          <Animated.View entering={FadeIn.duration(400).delay(700)}>
            <AppText
              variant="largeTitle"
              color="secondary"
              style={styles.heroLine}
            >
              Every day.
            </AppText>
          </Animated.View>

          <Animated.View
            entering={FadeIn.duration(400).delay(1000)}
            style={styles.footnoteContainer}
          >
            <AppText variant="footnote" color="secondary" style={styles.footnote}>
              Each morning, shft chooses one person in your group to film their
              day. Only your group can watch.
            </AppText>
          </Animated.View>
        </View>

        {/* Action buttons */}
        <View style={styles.actions}>
          <PrimaryButton label="Continue" onPress={handleContinue} />
          <TextButton
            label="Join with a code"
            onPress={handleJoinWithCode}
            style={styles.joinButton}
          />
          <Pressable onPress={handleCheckUpdate} hitSlop={10} style={styles.versionPressable}>
            <AppText variant="caption" color="secondary" style={styles.versionText}>
              {Updates.channel ? `v1.0.0 (ota-3) · ${Updates.channel}` : 'v1.0.0 (ota-3)'}
            </AppText>
          </Pressable>
        </View>
      </View>

      <Toast
        message={toastMessage ?? ''}
        visible={toastMessage !== null}
        onHide={() => setToastMessage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  container: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.l,
    paddingBottom: Spacing.xl,
    justifyContent: 'space-between',
  },
  wordmarkContainer: {
    paddingTop: Spacing.s,
  },
  wordmark: {
    fontWeight: '700',
    letterSpacing: -0.5,
    color: Colors.textPrimary,
  },
  heroBlock: {
    gap: Spacing.xs,
    marginTop: -Spacing.xxl,
  },
  heroLine: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '700',
    letterSpacing: -1,
  },
  footnoteContainer: {
    marginTop: Spacing.xl,
    maxWidth: 320,
  },
  footnote: {
    lineHeight: 20,
  },
  actions: {
    gap: Spacing.s,
    alignItems: 'center',
    width: '100%',
  },
  joinButton: {
    marginTop: Spacing.xs,
  },
  versionPressable: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  versionText: {
    marginTop: Spacing.s,
    opacity: 0.6,
  },
});
