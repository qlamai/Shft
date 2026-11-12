import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Haptics } from '@/lib/haptics';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { supabase } from '@/lib/supabase';
import { getMyProfile } from '@/lib/api';
import { track } from '@/lib/analytics';
import { Colors, Spacing } from '@/theme';

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 30;
const DEMO_EMAIL = 'demo@shft.app';
const DEMO_CODE = '123456';
const DEMO_PASSWORD = 'shft-demo-reviewer-2026';

export default function VerifyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; phone?: string }>();
  const email = params.email ?? '';
  const phone = params.phone ?? '';
  const isPhoneMode = !!phone;
  const destinationLabel = isPhoneMode ? phone : email;

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SEC);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const shakeOffset = useSharedValue(0);

  const animatedShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeOffset.value }],
  }));

  // Countdown timer for resend
  useEffect(() => {
    if (countdown <= 0) return;
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdown]);

  const triggerShake = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    shakeOffset.value = withSequence(
      withTiming(-12, { duration: 50 }),
      withTiming(12, { duration: 50 }),
      withTiming(-10, { duration: 50 }),
      withTiming(10, { duration: 50 }),
      withTiming(-6, { duration: 50 }),
      withTiming(6, { duration: 50 }),
      withTiming(0, { duration: 50 }),
    );
  };

  const handleVerify = async (tokenToVerify: string) => {
    if (loading) return;
    setLoading(true);

    const isDemo = email.trim().toLowerCase() === DEMO_EMAIL;

    // Demo Reviewer Account: authenticate directly without SMTP
    if (isDemo) {
      if (tokenToVerify !== DEMO_CODE) {
        triggerShake();
        setToastMessage('Incorrect code. Use 123456 for demo.');
        setCode('');
        setLoading(false);
        return;
      }

      try {
        let activeSession = (
          await supabase.auth.signInWithPassword({
            email: DEMO_EMAIL,
            password: DEMO_PASSWORD,
          })
        ).data?.session;

        // If signIn fails (e.g. user does not exist in auth.users yet), attempt signUp
        if (!activeSession) {
          console.log('[Demo Auth] Attempting auto-signUp for demo user...');
          const { data: signUpData, error: signUpError } =
            await supabase.auth.signUp({
              email: DEMO_EMAIL,
              password: DEMO_PASSWORD,
            });

          if (signUpData?.session) {
            activeSession = signUpData.session;
          } else {
            // Retry login after signUp attempt
            const retryRes = await supabase.auth.signInWithPassword({
              email: DEMO_EMAIL,
              password: DEMO_PASSWORD,
            });
            activeSession = retryRes.data?.session;

            if (!activeSession && signUpError) {
              console.warn('[Demo Auth] Auto-signUp failed:', signUpError.message);
            }
          }
        }

        if (!activeSession) {
          triggerShake();
          setToastMessage(
            'Demo user not seeded yet. Run the SQL snippet in docs/APP_REVIEW_NOTES.md in Supabase SQL Editor.',
          );
          setCode('');
          setLoading(false);
          return;
        }

        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        void track('signed_up', { method: 'demo' });

        try {
          const profile = await getMyProfile();
          if (profile?.username) {
            router.replace('/(tabs)');
          } else {
            router.replace('/(auth)/setup');
          }
        } catch {
          router.replace('/(auth)/setup');
        }
        return;
      } catch (err: unknown) {
        triggerShake();
        const msg = err instanceof Error ? err.message : 'Demo sign in failed.';
        setToastMessage(msg);
        setCode('');
        setLoading(false);
        return;
      }
    }

    try {
      const verifyResponse = isPhoneMode
        ? await supabase.auth.verifyOtp({
            phone,
            token: tokenToVerify,
            type: 'sms',
          })
        : await supabase.auth.verifyOtp({
            email,
            token: tokenToVerify,
            type: 'email',
          });

      const { data, error } = verifyResponse;

      if (error || !data.session) {
        triggerShake();
        setToastMessage(error?.message ?? 'Incorrect code. Try again.');
        setCode('');
        setLoading(false);
        return;
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      void track('signed_up', { method: isPhoneMode ? 'sms' : 'otp' });

      // Check if profile exists for this user
      try {
        const profile = await getMyProfile();
        if (profile?.username) {
          router.replace('/(tabs)');
        } else {
          router.replace('/(auth)/setup');
        }
      } catch {
        // No profile exists yet -> proceed to profile setup
        router.replace('/(auth)/setup');
      }
    } catch (err: unknown) {
      triggerShake();
      const msg = err instanceof Error ? err.message : 'Verification failed.';
      setToastMessage(msg);
      setCode('');
      setLoading(false);
    }
  };

  const handleCodeChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH);
    setCode(cleaned);

    if (cleaned.length === CODE_LENGTH) {
      void handleVerify(cleaned);
    }
  };

  const handleResend = async () => {
    if (countdown > 0) return;

    if (email.trim().toLowerCase() === DEMO_EMAIL) {
      setCountdown(RESEND_COOLDOWN_SEC);
      setToastMessage('Demo code is 123456');
      setCode('');
      inputRef.current?.focus();
      return;
    }

    try {
      const { error } = isPhoneMode
        ? await supabase.auth.signInWithOtp({
            phone,
            options: { shouldCreateUser: true },
          })
        : await supabase.auth.signInWithOtp({
            email,
            options: { shouldCreateUser: true },
          });
      if (error) {
        const errorMsg = error.message.toLowerCase();
        if (
          errorMsg.includes('rate limit') ||
          errorMsg.includes('error sending confirmation email') ||
          errorMsg.includes('over_email_send_rate_limit')
        ) {
          setToastMessage('Email service busy. Please wait a moment before requesting another code.');
        } else {
          setToastMessage(error.message);
        }
      } else {
        setCountdown(RESEND_COOLDOWN_SEC);
        setToastMessage('New code sent.');
        setCode('');
        inputRef.current?.focus();
      }
    } catch {
      setToastMessage('Couldn’t resend code.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableWithoutFeedback onPress={() => inputRef.current?.focus()}>
          <View style={styles.container}>
            {/* Top Bar */}
            <View style={styles.topBar}>
              <TextButton
                label="‹ Back"
                onPress={() => router.back()}
                style={styles.backButton}
              />
            </View>

            {/* Content */}
            <View style={styles.content}>
              <View style={styles.header}>
                <AppText variant="largeTitle" style={styles.title}>
                  Enter code
                </AppText>
                <AppText variant="body" color="secondary" style={styles.subtitle}>
                  Sent to {destinationLabel}
                </AppText>
              </View>

              {/* 6 Digit Boxes */}
              <Animated.View style={[styles.boxesRow, animatedShakeStyle]}>
                {Array.from({ length: CODE_LENGTH }).map((_, index) => {
                  const digit = code[index] ?? '';
                  const isCurrent = index === code.length;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.box,
                        isCurrent && styles.boxActive,
                        digit ? styles.boxFilled : null,
                      ]}
                    >
                      <AppText variant="title" style={styles.boxText}>
                        {digit}
                      </AppText>
                    </View>
                  );
                })}

                {/* Hidden input overlay to capture keyboard and paste */}
                <TextInput
                  ref={inputRef}
                  style={styles.hiddenInput}
                  value={code}
                  onChangeText={handleCodeChange}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  maxLength={CODE_LENGTH}
                  autoFocus
                  editable={!loading}
                />
              </Animated.View>

              {/* Resend button */}
              <View style={styles.resendContainer}>
                {countdown > 0 ? (
                  <AppText variant="subhead" color="secondary" style={styles.timerText}>
                    Resend code in 0:{countdown < 10 ? `0${countdown}` : countdown}
                  </AppText>
                ) : (
                  <TextButton
                    label="Resend code"
                    onPress={handleResend}
                  />
                )}
              </View>
            </View>

            <View style={{ height: Spacing.xl }} />
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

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
  keyboardView: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
  },
  topBar: {
    paddingTop: Spacing.s,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    paddingHorizontal: 0,
    paddingVertical: Spacing.s,
  },
  content: {
    flex: 1,
    paddingTop: Spacing.xxl,
    gap: Spacing.xxl,
  },
  header: {
    gap: Spacing.xs,
  },
  title: {
    letterSpacing: -0.8,
  },
  subtitle: {
    lineHeight: 22,
  },
  boxesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    position: 'relative',
    marginTop: Spacing.m,
  },
  box: {
    width: 48,
    height: 58,
    borderRadius: 12,
    backgroundColor: Colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxActive: {
    borderColor: Colors.textPrimary,
  },
  boxFilled: {
    backgroundColor: Colors.surface2,
  },
  boxText: {
    fontSize: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: 'transparent',
  },
  resendContainer: {
    alignItems: 'center',
    paddingTop: Spacing.m,
  },
  timerText: {
    fontVariant: ['tabular-nums'],
  },
});
