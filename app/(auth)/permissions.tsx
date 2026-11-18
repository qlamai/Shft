import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Camera } from 'expo-camera';
import * as Notifications from 'expo-notifications';
import { Haptics } from '@/lib/haptics';
import { syncPushToken } from '@/lib/notifications';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { useAppStore } from '@/store/useAppStore';
import { Colors, Spacing } from '@/theme';

type PermissionStep = 'camera' | 'notifications';

export default function PermissionsScreen() {
  const router = useRouter();
  const [step, setStep] = useState<PermissionStep>('camera');
  const [requesting, setRequesting] = useState(false);

  const joinIntent = useAppStore((state) => state.joinIntent);
  const pendingInviteCode = useAppStore((state) => state.pendingInviteCode);
  const setPendingInviteCode = useAppStore((state) => state.setPendingInviteCode);
  const setCameraAgreed = useAppStore((state) => state.setCameraAgreed);
  const setNotificationsAgreed = useAppStore((state) => state.setNotificationsAgreed);

  const finishFlow = () => {
    if (pendingInviteCode) {
      const code = pendingInviteCode;
      setPendingInviteCode(null);
      router.replace(`/join/${code}` as never);
    } else if (joinIntent) {
      router.replace('/join/CODE');
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleCameraContinue = async () => {
    setRequesting(true);
    void Haptics.selectionAsync().catch(() => {});

    try {
      await Camera.requestCameraPermissionsAsync();
      await Camera.requestMicrophonePermissionsAsync();
      setCameraAgreed(true);
    } catch {
      // User dismissed or failed
    } finally {
      setRequesting(false);
      setStep('notifications');
    }
  };

  const handleCameraSkip = () => {
    void Haptics.selectionAsync().catch(() => {});
    setStep('notifications');
  };

  const handleNotificationsContinue = async () => {
    setRequesting(true);
    void Haptics.selectionAsync().catch(() => {});
    try {
      await Notifications.requestPermissionsAsync();
      setNotificationsAgreed(true);
      void syncPushToken().catch(() => {});
    } catch {
      // User dismissed or denied
    } finally {
      setRequesting(false);
      finishFlow();
    }
  };

  const handleNotificationsSkip = () => {
    void Haptics.selectionAsync().catch(() => {});
    finishFlow();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.content}>
          {step === 'camera' ? (
            <>
              {/* Thin Line Camera Icon */}
              <View style={styles.iconContainer}>
                <View style={styles.cameraBody}>
                  <View style={styles.cameraLens} />
                </View>
                <View style={styles.cameraBump} />
              </View>

              <View style={styles.textContainer}>
                <AppText variant="largeTitle" style={styles.title}>
                  Camera & microphone
                </AppText>
                <AppText variant="body" color="secondary" style={styles.sentence}>
                  To film your day when it’s your turn.
                </AppText>
              </View>
            </>
          ) : (
            <>
              {/* Thin Line Bell Icon */}
              <View style={styles.iconContainer}>
                <View style={styles.bellBody}>
                  <View style={styles.bellDome} />
                  <View style={styles.bellClapper} />
                </View>
              </View>

              <View style={styles.textContainer}>
                <AppText variant="largeTitle" style={styles.title}>
                  Notifications
                </AppText>
                <AppText variant="body" color="secondary" style={styles.sentence}>
                  To tell you when it’s your day.
                </AppText>
              </View>
            </>
          )}
        </View>

        {/* Action buttons */}
        <View style={styles.actions}>
          <PrimaryButton
            label="Continue"
            loading={requesting}
            onPress={
              step === 'camera'
                ? handleCameraContinue
                : handleNotificationsContinue
            }
          />
          <TextButton
            label="Not now"
            onPress={
              step === 'camera' ? handleCameraSkip : handleNotificationsSkip
            }
            style={styles.skipButton}
          />
        </View>
      </View>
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
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.xl,
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xxl,
    marginTop: -Spacing.xxl,
  },
  iconContainer: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Camera Icon
  cameraBody: {
    width: 44,
    height: 32,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraLens: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: Colors.textPrimary,
  },
  cameraBump: {
    position: 'absolute',
    top: 10,
    right: 14,
    width: 6,
    height: 3,
    backgroundColor: Colors.textPrimary,
    borderRadius: 1.5,
  },
  // Bell Icon
  bellBody: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDome: {
    width: 32,
    height: 28,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: Colors.textPrimary,
  },
  bellClapper: {
    width: 8,
    height: 4,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: Colors.textPrimary,
    marginTop: 2,
  },
  textContainer: {
    alignItems: 'center',
    gap: Spacing.s,
    maxWidth: 280,
  },
  title: {
    textAlign: 'center',
    letterSpacing: -0.8,
  },
  sentence: {
    textAlign: 'center',
    lineHeight: 22,
  },
  actions: {
    gap: Spacing.s,
    alignItems: 'center',
    width: '100%',
    paddingBottom: Spacing.m,
  },
  skipButton: {
    marginTop: Spacing.xs,
  },
});

