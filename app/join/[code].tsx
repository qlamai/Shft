import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { joinGroup } from '@/lib/api';
import { groupKeys, useMyGroups } from '@/hooks/useGroups';
import { useSubscription } from '@/hooks/useSubscription';
import { track } from '@/lib/analytics';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/store/useAppStore';
import { ENABLE_PAYMENTS } from '@/config/features';
import { Colors, Spacing } from '@/theme';

const CODE_LENGTH = 8;

export default function JoinGroupScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ code?: string }>();

  const setPendingInviteCode = useAppStore((state) => state.setPendingInviteCode);
  const setJoinIntent = useAppStore((state) => state.setJoinIntent);

  const initialCode =
    params.code && params.code !== 'CODE'
      ? params.code.trim().toUpperCase().slice(0, CODE_LENGTH)
      : '';

  const { data: groups } = useMyGroups();
  const { isPlus } = useSubscription();

  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const shakeOffset = useSharedValue(0);

  const animatedShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeOffset.value }],
  }));

  const triggerShake = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
      () => {},
    );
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

  const handleJoin = async (codeToJoin: string) => {
    if (loading) return;

    if (ENABLE_PAYMENTS && groups && groups.length >= 3 && !isPlus) {
      setToastMessage('Free accounts include up to 3 groups.');
      router.push('/plus' as never);
      return;
    }

    const cleanCode = codeToJoin.trim().toUpperCase();
    if (cleanCode.length !== CODE_LENGTH) {
      setToastMessage('Enter an 8-character invite code.');
      return;
    }

    setLoading(true);

    try {
      const groupId = await joinGroup(cleanCode);
      void track('group_joined', { groupId });
      void track('joined_from_invite', { groupId, code: cleanCode });
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});

      // Invalidate my groups list so the new group appears immediately
      void queryClient.invalidateQueries({ queryKey: groupKeys.mine });

      // Navigate to the joined group
      router.replace({
        pathname: '/group/[id]',
        params: { id: groupId },
      });
    } catch (err: unknown) {
      triggerShake();
      const rawMsg = err instanceof Error ? err.message : 'Couldn’t join group.';

      let userMsg = rawMsg;
      if (rawMsg.toLowerCase().includes('group is full')) {
        userMsg = 'This group is full.';
      } else if (rawMsg.toLowerCase().includes('invalid')) {
        userMsg = 'Invalid invite code.';
      }

      setToastMessage(userMsg);
      setCode('');
      setLoading(false);
    }
  };

  const handleCodeChange = (text: string) => {
    const cleaned = text
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, CODE_LENGTH);

    setCode(cleaned);

    if (cleaned.length === CODE_LENGTH) {
      void handleJoin(cleaned);
    }
  };

  const handlePasteCode = async () => {
    try {
      void Haptics.selectionAsync().catch(() => {});
      const clipText = await Clipboard.getStringAsync();
      if (!clipText) {
        setToastMessage('Clipboard is empty.');
        return;
      }
      const cleaned = clipText.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
      if (cleaned.length > 0) {
        handleCodeChange(cleaned);
      } else {
        setToastMessage('No valid invite code in clipboard.');
      }
    } catch {
      setToastMessage('Could not read clipboard.');
    }
  };

  // Gate /join/[code] behind authentication; redirect unauthenticated users to welcome with pending invite saved
  useEffect(() => {
    let isMounted = true;
    async function checkAuthAndJoin() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!isMounted) return;

      if (!session) {
        if (initialCode) {
          setPendingInviteCode(initialCode);
        }
        setJoinIntent(true);
        router.replace('/(auth)/welcome');
        return;
      }

      if (initialCode.length === CODE_LENGTH) {
        void track('invite_link_opened', { code: initialCode });
        void handleJoin(initialCode);
      }
    }

    void checkAuthAndJoin();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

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
                  Join with a code
                </AppText>
                <AppText variant="body" color="secondary" style={styles.subtitle}>
                  Enter the 8-character invite code from a group member.
                </AppText>
              </View>

              {/* 8 Character Code Boxes */}
              <Animated.View style={[styles.boxesRow, animatedShakeStyle]}>
                {Array.from({ length: CODE_LENGTH }).map((_, index) => {
                  const char = code[index] ?? '';
                  const isCurrent = index === code.length;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.box,
                        isCurrent && styles.boxActive,
                        char ? styles.boxFilled : null,
                      ]}
                    >
                      <AppText variant="headline" style={styles.boxText}>
                        {char}
                      </AppText>
                    </View>
                  );
                })}

                {/* Hidden input overlay */}
                <TextInput
                  ref={inputRef}
                  style={styles.hiddenInput}
                  value={code}
                  onChangeText={handleCodeChange}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={CODE_LENGTH}
                  autoFocus
                  editable={!loading}
                />
              </Animated.View>

              <TextButton
                label="Paste code"
                onPress={handlePasteCode}
                style={styles.pasteButton}
              />
            </View>

            {/* Bottom action button */}
            <View style={styles.footer}>
              <PrimaryButton
                label="Join Group"
                loading={loading}
                disabled={code.length !== CODE_LENGTH || loading}
                onPress={() => handleJoin(code)}
              />
            </View>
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
    justifyContent: 'space-between',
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
    paddingTop: Spacing.xl,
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
    marginTop: Spacing.s,
  },
  box: {
    width: 36,
    height: 48,
    borderRadius: 8,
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
    fontSize: 20,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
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
  footer: {
    paddingBottom: Spacing.m,
  },
  pasteButton: {
    marginTop: Spacing.l,
    alignSelf: 'center',
  },
});
