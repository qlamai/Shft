import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Haptics } from '@/lib/haptics';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Toast } from '@/components/Toast';
import { uploadAvatar, upsertMyProfile, isUsernameAvailable } from '@/lib/api';
import { track } from '@/lib/analytics';
import { Colors, Spacing, Radii } from '@/theme';

const USERNAME_REGEX = /^[a-z0-9_.]{3,20}$/;

export default function SetupScreen() {
  const router = useRouter();

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [isThirteen, setIsThirteen] = useState(false);

  // Username validation & availability state
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [usernameError, setUsernameError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced username availability check
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const trimmed = username.trim().toLowerCase();
    if (!trimmed) {
      setUsernameStatus('idle');
      setUsernameError(null);
      return;
    }

    if (trimmed.length < 3) {
      setUsernameStatus('invalid');
      setUsernameError('At least 3 characters.');
      return;
    }

    if (!USERNAME_REGEX.test(trimmed)) {
      setUsernameStatus('invalid');
      setUsernameError('Use letters, numbers, dot, or underscore.');
      return;
    }

    setUsernameStatus('checking');
    setUsernameError(null);

    debounceTimerRef.current = setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(trimmed);
        if (available) {
          setUsernameStatus('available');
          setUsernameError(null);
        } else {
          setUsernameStatus('taken');
          setUsernameError('Username already taken.');
        }
      } catch {
        setUsernameStatus('idle');
      }
    }, 400);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [username]);

  const handlePickAvatar = async () => {
    void Haptics.selectionAsync().catch(() => {});

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        const manipulated = await ImageManipulator.manipulateAsync(
          result.assets[0].uri,
          [{ resize: { width: 512, height: 512 } }],
          { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
        );
        setAvatarUri(manipulated.uri);
      }
    } catch {
      setToastMessage('Couldn’t pick photo.');
    }
  };

  const handleToggleAge = () => {
    void Haptics.selectionAsync().catch(() => {});
    setIsThirteen((prev) => !prev);
  };

  const isValid =
    name.trim().length > 0 &&
    usernameStatus === 'available' &&
    isThirteen &&
    !saving;

  const handleSave = async () => {
    if (!isValid) return;
    setSaving(true);

    try {
      let finalAvatarUrl: string | null = null;
      if (avatarUri) {
        finalAvatarUrl = await uploadAvatar(avatarUri);
      }

      await upsertMyProfile({
        name: name.trim(),
        username: username.trim().toLowerCase(),
        avatar_url: finalAvatarUrl,
      });

      void track('profile_completed', { hasAvatar: !!finalAvatarUrl });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace('/(auth)/permissions');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Couldn’t save profile.';
      setToastMessage(msg);
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            <AppText variant="largeTitle" style={styles.title}>
              Profile
            </AppText>
            <AppText variant="body" color="secondary" style={styles.subtitle}>
              Your friend group will see this.
            </AppText>
          </View>

          {/* Big Avatar Circle */}
          <View style={styles.avatarSection}>
            <Pressable
              onPress={handlePickAvatar}
              style={({ pressed }) => [
                styles.avatarButton,
                pressed && styles.avatarPressed,
              ]}
              accessibilityLabel="Choose profile photo"
              accessibilityRole="button"
            >
              {avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={styles.avatarImage}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <View style={styles.cameraIcon}>
                    <View style={styles.cameraIconBody} />
                    <View style={styles.cameraIconLens} />
                  </View>
                </View>
              )}
            </Pressable>
            <AppText variant="caption" color="secondary" style={styles.avatarHint}>
              Tap to choose photo
            </AppText>
          </View>

          {/* Inset Grouped Form */}
          <View style={styles.formGroup}>
            {/* Name Input */}
            <View style={styles.formRow}>
              <AppText variant="subhead" color="secondary" style={styles.rowLabel}>
                Name
              </AppText>
              <TextInput
                style={styles.rowInput}
                value={name}
                onChangeText={setName}
                placeholder="First & last"
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="words"
                autoCorrect={false}
              />
            </View>

            <View style={styles.separator} />

            {/* Username Input */}
            <View style={styles.formRow}>
              <AppText variant="subhead" color="secondary" style={styles.rowLabel}>
                Username
              </AppText>
              <TextInput
                style={styles.rowInput}
                value={username}
                onChangeText={(val) => setUsername(val.toLowerCase())}
                placeholder="username"
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {usernameStatus === 'available' && (
                <AppText variant="headline" style={styles.tickText}>
                  ✓
                </AppText>
              )}
            </View>
          </View>

          {/* Username Feedback Message */}
          {usernameError && (
            <AppText variant="caption" style={styles.errorText}>
              {usernameError}
            </AppText>
          )}

          {/* Age Checkbox Row */}
          <Pressable
            onPress={handleToggleAge}
            style={({ pressed }) => [
              styles.ageRow,
              pressed && { opacity: 0.7 },
            ]}
          >
            <View
              style={[
                styles.checkbox,
                isThirteen && styles.checkboxActive,
              ]}
            >
              {isThirteen && (
                <AppText variant="caption" style={styles.checkboxTick}>
                  ✓
                </AppText>
              )}
            </View>
            <AppText variant="subhead" style={styles.ageLabel}>
              I am 13 or older
            </AppText>
          </Pressable>

          <View style={{ flex: 1 }} />

          {/* Save Button */}
          <View style={styles.footer}>
            <PrimaryButton
              label="Done"
              loading={saving}
              disabled={!isValid}
              onPress={handleSave}
            />
          </View>
        </ScrollView>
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
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xl,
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
  avatarSection: {
    alignItems: 'center',
    gap: Spacing.s,
    marginVertical: Spacing.s,
  },
  avatarButton: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarPressed: {
    opacity: 0.7,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHint: {
    fontSize: 12,
  },
  cameraIcon: {
    width: 32,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraIconBody: {
    width: 28,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: Colors.textSecondary,
  },
  cameraIconLens: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: Colors.textSecondary,
  },
  formGroup: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    overflow: 'hidden',
  },
  formRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.l,
    height: 52,
  },
  rowLabel: {
    width: 90,
  },
  rowInput: {
    flex: 1,
    fontSize: 17,
    color: Colors.textPrimary,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.separator,
    marginLeft: Spacing.l,
  },
  tickText: {
    color: Colors.green,
    fontWeight: '700',
    marginLeft: Spacing.s,
  },
  errorText: {
    color: Colors.red,
    marginTop: -Spacing.m,
    marginLeft: Spacing.xs,
  },
  ageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.m,
    paddingVertical: Spacing.xs,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: Colors.textPrimary,
    borderColor: Colors.textPrimary,
  },
  checkboxTick: {
    color: Colors.black,
    fontWeight: '800',
    fontSize: 12,
    lineHeight: 14,
  },
  ageLabel: {
    color: Colors.textPrimary,
  },
  footer: {
    paddingTop: Spacing.l,
    paddingBottom: Spacing.m,
  },
});
