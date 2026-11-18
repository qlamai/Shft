import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { ENABLE_PHONE_AUTH } from '@/config/features';
import { Colors, Spacing } from '@/theme';

type AuthMode = 'email' | 'phone';

function normalizeE164(raw: string, countryPrefix: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  const prefix = countryPrefix.startsWith('+')
    ? `+${countryPrefix.slice(1).replace(/\D/g, '')}`
    : `+${countryPrefix.replace(/\D/g, '')}`;
  // Strip leading 0 if domestic format
  const trimmedDigits = digits.startsWith('0') && digits.length === 11 ? digits.slice(1) : digits;
  return `${prefix}${trimmedDigits}`;
}

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AuthMode>('email');
  const activeMode: AuthMode = ENABLE_PHONE_AUTH ? mode : 'email';
  const [email, setEmail] = useState('');
  const [countryPrefix, setCountryPrefix] = useState('+91');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
  };

  const handleModeChange = (nextMode: AuthMode) => {
    if (!ENABLE_PHONE_AUTH || nextMode === mode) return;
    void Haptics.selectionAsync().catch(() => { });
    setMode(nextMode);
  };

  const handleSendCode = async () => {
    if (!isSupabaseConfigured) {
      showToast('Configuration missing: Set EXPO_PUBLIC_SUPABASE_URL and KEY.');
      return;
    }
    if (activeMode === 'phone') {
      const e164 = normalizeE164(phone, countryPrefix);
      if (!/^\+[1-9]\d{7,14}$/.test(e164)) {
        showToast('Enter a valid phone number.');
        return;
      }

      setLoading(true);
      try {
        const { error } = await supabase.auth.signInWithOtp({
          phone: e164,
          options: { shouldCreateUser: true },
        });
        if (error) {
          showToast(error.message);
        } else {
          router.push({
            pathname: '/(auth)/verify',
            params: { phone: e164 },
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Couldn’t send SMS code.';
        showToast(msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      showToast('Enter a valid email address.');
      return;
    }

    // Demo Reviewer Account bypass: Skip SMTP delivery to avoid email errors & rate limits
    if (trimmed === 'demo@shft.app') {
      router.push({
        pathname: '/(auth)/verify',
        params: { email: trimmed },
      });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: { shouldCreateUser: true },
      });

      if (error) {
        const errorMsg = error.message.toLowerCase();
        if (
          errorMsg.includes('rate limit') ||
          errorMsg.includes('error sending confirmation email') ||
          errorMsg.includes('over_email_send_rate_limit')
        ) {
          showToast('Email service busy. Please wait a moment before trying again.');
        } else {
          showToast(error.message);
        }
      } else {
        router.push({
          pathname: '/(auth)/verify',
          params: { email: trimmed },
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Couldn’t send code.';
      showToast(msg);
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = activeMode === 'email' ? !!email.trim() : !!phone.trim();

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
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
              {!isSupabaseConfigured && (
                <View style={styles.configBanner}>
                  <AppText variant="subhead" style={styles.configBannerText}>
                    Backend configuration missing. Add EXPO_PUBLIC_SUPABASE_URL to your build environment.
                  </AppText>
                </View>
              )}

              {/* Calm Email / Phone Toggle — only shown when phone auth is enabled */}
              {ENABLE_PHONE_AUTH && (
                <View style={styles.segmentedControl}>
                  <Pressable
                    onPress={() => handleModeChange('email')}
                    style={[
                      styles.segmentTab,
                      activeMode === 'email' && styles.segmentTabActive,
                    ]}
                  >
                    <AppText
                      variant="subhead"
                      style={[
                        styles.segmentText,
                        activeMode === 'email' && styles.segmentTextActive,
                      ]}
                    >
                      Email
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => handleModeChange('phone')}
                    style={[
                      styles.segmentTab,
                      activeMode === 'phone' && styles.segmentTabActive,
                    ]}
                  >
                    <AppText
                      variant="subhead"
                      style={[
                        styles.segmentText,
                        activeMode === 'phone' && styles.segmentTextActive,
                      ]}
                    >
                      Phone
                    </AppText>
                  </Pressable>
                </View>
              )}

              <View style={styles.header}>
                <AppText variant="largeTitle" style={styles.title}>
                  {activeMode === 'email' ? 'What’s your email?' : 'What’s your number?'}
                </AppText>
                <AppText variant="body" color="secondary" style={styles.subtitle}>
                  {activeMode === 'email'
                    ? 'We’ll send a 6-digit confirmation code.'
                    : 'We’ll text you a 6-digit confirmation code.'}
                </AppText>
              </View>

              {activeMode === 'email' ? (
                <View style={styles.inputContainer}>
                  <TextInput
                    style={styles.input}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    placeholderTextColor={Colors.textSecondary}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus
                    returnKeyType="go"
                    onSubmitEditing={handleSendCode}
                  />
                </View>
              ) : (
                <View style={styles.phoneRow}>
                  <View style={[styles.inputContainer, styles.prefixBox]}>
                    <TextInput
                      style={styles.prefixInput}
                      value={countryPrefix}
                      onChangeText={setCountryPrefix}
                      placeholder="+91"
                      placeholderTextColor={Colors.textSecondary}
                      keyboardType="phone-pad"
                      maxLength={5}
                    />
                  </View>
                  <View style={[styles.inputContainer, styles.phoneBox]}>
                    <TextInput
                      style={styles.input}
                      value={phone}
                      onChangeText={setPhone}
                      placeholder="98765 43210"
                      placeholderTextColor={Colors.textSecondary}
                      keyboardType="phone-pad"
                      autoFocus
                      returnKeyType="go"
                      onSubmitEditing={handleSendCode}
                    />
                  </View>
                </View>
              )}
            </View>

            {/* Bottom button with safe-area spacing */}
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.m) }]}>
              <PrimaryButton
                label="Send code"
                loading={loading}
                disabled={!canSubmit || loading}
                onPress={handleSendCode}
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
    paddingTop: Spacing.l,
    gap: Spacing.xl,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: Colors.surface1,
    borderRadius: 10,
    padding: 3,
  },
  segmentTab: {
    flex: 1,
    paddingVertical: Spacing.s,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  segmentTabActive: {
    backgroundColor: Colors.surface3,
  },
  segmentText: {
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  segmentTextActive: {
    color: Colors.textPrimary,
    fontWeight: '600',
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
  inputContainer: {
    backgroundColor: Colors.surface1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
  },
  input: {
    height: 52,
    paddingHorizontal: Spacing.l,
    fontSize: 17,
    color: Colors.textPrimary,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: Spacing.s,
  },
  prefixBox: {
    width: 76,
  },
  prefixInput: {
    height: 52,
    textAlign: 'center',
    fontSize: 17,
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  phoneBox: {
    flex: 1,
  },
  footer: {
    paddingBottom: Spacing.m,
  },
  configBanner: {
    backgroundColor: '#1C1C1E',
    borderColor: Colors.amber,
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.m,
    marginBottom: Spacing.m,
  },
  configBannerText: {
    color: Colors.amber,
    textAlign: 'center',
    lineHeight: 20,
  },
});
