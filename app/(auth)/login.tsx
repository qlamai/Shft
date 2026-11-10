import React, { useState } from 'react';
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
import { useRouter } from 'expo-router';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing } from '@/theme';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
  };

  const handleSendCode = async () => {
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
              <View style={styles.header}>
                <AppText variant="largeTitle" style={styles.title}>
                  What’s your email?
                </AppText>
                <AppText variant="body" color="secondary" style={styles.subtitle}>
                  We’ll send a 6-digit confirmation code.
                </AppText>
              </View>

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
            </View>

            {/* Bottom button */}
            <View style={styles.footer}>
              <PrimaryButton
                label="Send code"
                loading={loading}
                disabled={!email.trim() || loading}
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
    paddingTop: Spacing.xxl,
    gap: Spacing.xl,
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
  footer: {
    paddingBottom: Spacing.m,
  },
});
