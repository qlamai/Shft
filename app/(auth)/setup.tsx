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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Haptics } from '@/lib/haptics';

import { Feather } from '@expo/vector-icons';
import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { normalizePhoneToE164, hashPhoneE164 } from '@/lib/phoneHash';
import {
  uploadAvatar,
  upsertMyProfile,
  isUsernameAvailable,
  saveMyPhoneHash,
  removeMyPhoneHash,
  getMyContactDiscoverability,
} from '@/lib/api';
import { useMyProfile, profileKeys } from '@/hooks/useProfile';
import { track } from '@/lib/analytics';
import { Colors, Spacing, Radii } from '@/theme';

const USERNAME_REGEX = /^[a-z0-9_.]{3,20}$/;

export default function SetupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isEditMode = mode === 'edit';
  const queryClient = useQueryClient();
  const { data: myProfile } = useMyProfile();

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [isThirteen, setIsThirteen] = useState(false);

  // Phone discovery state
  const [hasLinkedPhone, setHasLinkedPhone] = useState(false);
  const [isChangingPhone, setIsChangingPhone] = useState(false);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const removePhoneExplicitlyRef = useRef(false);

  // Check if profile already has a linked phone hash
  useEffect(() => {
    let isMounted = true;
    void getMyContactDiscoverability().then((status) => {
      if (isMounted && status.hasHash) {
        setHasLinkedPhone(true);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Initialize existing profile in edit mode
  const initializedRef = useRef(false);
  useEffect(() => {
    if (isEditMode && myProfile && !initializedRef.current) {
      initializedRef.current = true;
      if (myProfile.name) setName(myProfile.name);
      if (myProfile.username) {
        setUsername(myProfile.username);
        setUsernameStatus('available');
      }
      if (myProfile.avatar_url) {
        setAvatarUri(myProfile.avatar_url);
      }
      setIsThirteen(true);
    }
  }, [isEditMode, myProfile]);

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

    // In edit mode, if user keeps their existing username, it is immediately available
    if (isEditMode && myProfile?.username && trimmed === myProfile.username.toLowerCase()) {
      setUsernameStatus('available');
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
  }, [username, isEditMode, myProfile?.username]);

  const handlePickAvatar = async () => {
    void Haptics.selectionAsync().catch(() => {});

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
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

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedUsername = username.trim().toLowerCase();

    // Explicit validation check with clear feedback
    if (!trimmedName || !trimmedUsername) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage('Please enter your name and username');
      return;
    }

    if (usernameStatus === 'invalid' || usernameError) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage(usernameError || 'Please choose a valid username');
      return;
    }

    if (usernameStatus === 'taken') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage('Username already taken.');
      return;
    }

    if (!isEditMode && !isThirteen) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage('Please confirm you are 13 or older');
      return;
    }

    // Optional phone validation: non-blocking when blank
    const rawPhoneTrimmed = phoneDigits.trim();
    let normalizedPhone: string | null = null;

    if (rawPhoneTrimmed) {
      normalizedPhone = normalizePhoneToE164(rawPhoneTrimmed, '+91');
      if (!normalizedPhone) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        setPhoneError('Please enter a valid 10-digit phone number.');
        setToastMessage('Please enter a valid 10-digit phone number, or leave it blank.');
        return;
      }
    }

    if (saving) return;
    setSaving(true);

    try {
      let finalAvatarUrl: string | null = avatarUri;
      if (avatarUri && (avatarUri.startsWith('file:') || avatarUri.startsWith('content:') || avatarUri.startsWith('ph:'))) {
        finalAvatarUrl = await uploadAvatar(avatarUri);
      }

      await upsertMyProfile({
        name: trimmedName,
        username: trimmedUsername,
        avatar_url: finalAvatarUrl,
      });

      // Handle optional phone hash linking
      if (normalizedPhone) {
        const phoneHash = await hashPhoneE164(normalizedPhone);
        await saveMyPhoneHash(phoneHash, true);
      } else if (removePhoneExplicitlyRef.current) {
        await removeMyPhoneHash();
      }

      void queryClient.invalidateQueries({ queryKey: profileKeys.me });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      if (isEditMode) {
        setToastMessage('Profile saved');
        setTimeout(() => {
          router.back();
        }, 300);
      } else {
        void track('profile_completed', { hasAvatar: !!finalAvatarUrl });
        router.replace('/(auth)/permissions');
      }
    } catch (err: unknown) {
      console.warn('[SetupScreen] Save error:', err);
      const isDuplicatePhone =
        (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === '23505') ||
        (err instanceof Error && (err.message.includes('23505') || err.message.toLowerCase().includes('already linked')));

      const msg = isDuplicatePhone
        ? 'This phone number is already linked to another account.'
        : err instanceof Error
          ? err.message
          : 'Couldn’t save profile.';

      if (isDuplicatePhone) {
        setPhoneError('This phone number is already linked to another account.');
      }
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
          {isEditMode && (
            <View style={styles.topBackRow}>
              <TextButton label="‹ Cancel" onPress={() => router.back()} />
              <Pressable
                onPress={handleSave}
                disabled={saving}
                hitSlop={12}
                style={({ pressed }) => [pressed && { opacity: 0.6 }]}
              >
                <AppText variant="headline" style={styles.headerSaveText}>
                  {saving ? '...' : 'Save'}
                </AppText>
              </Pressable>
            </View>
          )}

          <View style={styles.header}>
            <AppText variant="largeTitle" style={styles.title}>
              {isEditMode ? 'Edit profile' : 'Profile'}
            </AppText>
            <AppText variant="body" color="secondary" style={styles.subtitle}>
              {isEditMode ? 'Update your name, username, or photo.' : 'Your friend group will see this.'}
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

            <View style={styles.separator} />

            {/* Optional Phone Section: either Linked Status Row or Phone Input */}
            {hasLinkedPhone && !isChangingPhone ? (
              <View style={styles.phoneLinkedRow}>
                <View style={styles.phoneLinkedLeft}>
                  <View style={styles.phoneBadge}>
                    <Feather name="check" size={13} color={Colors.textPrimary} />
                  </View>
                  <View style={styles.phoneLinkedInfo}>
                    <AppText variant="subhead" style={styles.phoneLinkedTitle}>
                      Phone number linked
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      Hashed on device · Friends can find you
                    </AppText>
                  </View>
                </View>
                <View style={styles.phoneActions}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setIsChangingPhone(true);
                      setPhoneDigits('');
                      setPhoneError(null);
                    }}
                    hitSlop={8}
                  >
                    <AppText variant="subhead" style={styles.actionChangeText}>
                      Change
                    </AppText>
                  </Pressable>
                  <AppText variant="caption" color="secondary" style={styles.actionDot}>
                    ·
                  </AppText>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      removePhoneExplicitlyRef.current = true;
                      setHasLinkedPhone(false);
                      setIsChangingPhone(false);
                      setPhoneDigits('');
                      setPhoneError(null);
                      setToastMessage('Phone number unlinked.');
                    }}
                    hitSlop={8}
                  >
                    <AppText variant="subhead" style={styles.actionRemoveText}>
                      Remove
                    </AppText>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.formRow}>
                <View style={styles.phonePrefixWrap}>
                  <AppText variant="subhead" color="secondary" style={styles.phonePrefixText}>
                    +91
                  </AppText>
                </View>
                <TextInput
                  style={styles.rowInput}
                  value={phoneDigits}
                  onChangeText={(val) => {
                    setPhoneDigits(val);
                    setPhoneError(null);
                  }}
                  placeholder="Phone number (optional)"
                  placeholderTextColor={Colors.textSecondary}
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={15}
                />
                {isChangingPhone && (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setIsChangingPhone(false);
                      setPhoneDigits('');
                      setPhoneError(null);
                    }}
                    hitSlop={8}
                  >
                    <AppText variant="caption" color="secondary">
                      Cancel
                    </AppText>
                  </Pressable>
                )}
              </View>
            )}
          </View>

          {/* Username / Phone Feedback Messages */}
          {usernameError && (
            <AppText variant="caption" style={styles.errorText}>
              {usernameError}
            </AppText>
          )}

          {phoneError ? (
            <AppText variant="caption" style={styles.errorText}>
              {phoneError}
            </AppText>
          ) : !hasLinkedPhone || isChangingPhone ? (
            <AppText variant="caption" color="secondary" style={styles.phoneHelperText}>
              Optional — lets friends find you from their contacts. Phone numbers are hashed on your device.
            </AppText>
          ) : null}

          {/* Age Checkbox Row — hidden in edit mode */}
          {!isEditMode && (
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
          )}

          <View style={{ flex: 1 }} />

          {/* Save Button */}
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <PrimaryButton
              label={isEditMode ? 'Save changes' : 'Done'}
              loading={saving}
              disabled={saving}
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
  topBackRow: {
    marginBottom: -Spacing.m,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  headerSaveText: {
    color: Colors.textPrimary,
    fontWeight: '700',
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
  phonePrefixWrap: {
    marginRight: Spacing.s,
    justifyContent: 'center',
  },
  phonePrefixText: {
    fontSize: 17,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  phoneHelperText: {
    marginTop: -Spacing.m,
    marginLeft: Spacing.xs,
    lineHeight: 18,
  },
  phoneLinkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.m,
    minHeight: 52,
  },
  phoneLinkedLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.m,
  },
  phoneBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneLinkedInfo: {
    flex: 1,
  },
  phoneLinkedTitle: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  phoneActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginLeft: Spacing.s,
  },
  actionChangeText: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  actionDot: {
    color: Colors.textSecondary,
  },
  actionRemoveText: {
    color: Colors.red,
    fontWeight: '600',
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
