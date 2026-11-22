import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, TextInput, Pressable } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BottomSheetModal, BottomSheetScrollView, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import * as Updates from 'expo-updates';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { Haptics } from '@/lib/haptics';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Sheet } from '@/components/Sheet';
import { Skeleton } from '@/components/Skeleton';
import { Toast } from '@/components/Toast';
import { FindFriendsModal } from '@/components/FindFriendsModal';
import { normalizePhoneToE164 } from '@/lib/phoneHash';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMyProfile, profileKeys } from '@/hooks/useProfile';
import { useSubscription } from '@/hooks/useSubscription';
import {
  getMyBadges,
  getMyContactDiscoverability,
  setMyContactDiscoverability,
  updateMyQuietHours,
  uploadAvatar,
  upsertMyProfile,
  isUsernameAvailable,
} from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { useTranslation } from '@/lib/i18n';
import { supabase, signOutUser } from '@/lib/supabase';
import { logOutPurchases } from '@/lib/purchases';
import { clearWidgetData } from '@/lib/widgetBridge';
import { ENABLE_PAYMENTS } from '@/config/features';
import { Colors, Radii, Spacing } from '@/theme';

const USERNAME_REGEX = /^[a-z0-9_.]{3,20}$/;

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { t, language, setLanguage } = useTranslation();
  const { data: profile, isLoading } = useMyProfile();
  const { isPlus } = useSubscription();
  const { data: badges } = useQuery({
    queryKey: ['my-badges'],
    queryFn: getMyBadges,
  });

  const quietHoursEnabled = useAppStore((state) => state.quietHoursEnabled);
  const setQuietHoursEnabled = useAppStore((state) => state.setQuietHoursEnabled);

  const [discoverable, setDiscoverable] = useState(false);
  const [hasHash, setHasHash] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [findFriendsVisible, setFindFriendsVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const phoneSheetRef = useRef<BottomSheetModal>(null);
  const editProfileSheetRef = useRef<BottomSheetModal>(null);

  // Edit Profile Sheet State
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editAvatarUri, setEditAvatarUri] = useState<string | null>(null);
  const [editUsernameStatus, setEditUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [editUsernameError, setEditUsernameError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const usernameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced username availability check for Edit Profile
  useEffect(() => {
    if (usernameDebounceRef.current) {
      clearTimeout(usernameDebounceRef.current);
    }

    const trimmed = editUsername.trim().toLowerCase();
    if (!trimmed) {
      setEditUsernameStatus('idle');
      setEditUsernameError(null);
      return;
    }

    if (profile?.username && trimmed === profile.username.toLowerCase()) {
      setEditUsernameStatus('available');
      setEditUsernameError(null);
      return;
    }

    if (trimmed.length < 3) {
      setEditUsernameStatus('invalid');
      setEditUsernameError('At least 3 characters.');
      return;
    }

    if (!USERNAME_REGEX.test(trimmed)) {
      setEditUsernameStatus('invalid');
      setEditUsernameError('Use letters, numbers, dot, or underscore.');
      return;
    }

    setEditUsernameStatus('checking');
    setEditUsernameError(null);

    usernameDebounceRef.current = setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(trimmed);
        if (available) {
          setEditUsernameStatus('available');
          setEditUsernameError(null);
        } else {
          setEditUsernameStatus('taken');
          setEditUsernameError('Username already taken.');
        }
      } catch {
        setEditUsernameStatus('idle');
      }
    }, 400);

    return () => {
      if (usernameDebounceRef.current) {
        clearTimeout(usernameDebounceRef.current);
      }
    };
  }, [editUsername, profile?.username]);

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
        setEditAvatarUri(manipulated.uri);
      }
    } catch {
      setToastMessage('Couldn’t pick photo.');
    }
  };

  const handleSaveProfile = async () => {
    const trimmedName = editName.trim();
    const trimmedUsername = editUsername.trim().toLowerCase();

    if (!trimmedName || !trimmedUsername) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage('Please enter your name and username');
      return;
    }

    if (editUsernameStatus === 'invalid' || editUsernameError) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage(editUsernameError || 'Please choose a valid username');
      return;
    }

    if (editUsernameStatus === 'taken') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setToastMessage('Username already taken.');
      return;
    }

    if (savingProfile) return;
    setSavingProfile(true);

    try {
      let finalAvatarUrl: string | null = editAvatarUri;
      if (
        editAvatarUri &&
        (editAvatarUri.startsWith('file:') ||
          editAvatarUri.startsWith('content:') ||
          editAvatarUri.startsWith('ph:'))
      ) {
        finalAvatarUrl = await uploadAvatar(editAvatarUri);
      }

      await upsertMyProfile({
        name: trimmedName,
        username: trimmedUsername,
        avatar_url: finalAvatarUrl,
      });

      void queryClient.invalidateQueries({ queryKey: profileKeys.me });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      editProfileSheetRef.current?.dismiss();
      setToastMessage('Profile saved');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Couldn’t save profile.';
      setToastMessage(msg);
    } finally {
      setSavingProfile(false);
    }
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

  useEffect(() => {
    void getMyContactDiscoverability().then((state) => {
      setDiscoverable(state.discoverable);
      setHasHash(state.hasHash);
    });
  }, []);

  const handleToggleDiscoverable = async (nextVal: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    if (!nextVal) {
      setDiscoverable(false);
      try {
        await setMyContactDiscoverability(false);
      } catch (err: unknown) {
        setDiscoverable(true);
        setToastMessage(
          err instanceof Error ? err.message : 'Could not update setting.',
        );
      }
      return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    const authPhone = session?.user?.phone;

    if (hasHash || authPhone) {
      setDiscoverable(true);
      try {
        if (hasHash) {
          const { error } = await supabase
            .from('contact_hashes')
            .update({ discoverable: true })
            .eq('user_id', session?.user?.id ?? '');
          if (error) throw new Error(error.message);
        } else if (authPhone) {
          await setMyContactDiscoverability(true, authPhone);
          setHasHash(true);
        }
      } catch (err: unknown) {
        setDiscoverable(false);
        setToastMessage(
          err instanceof Error ? err.message : 'Could not enable discovery.',
        );
      }
    } else {
      // Profile has no phone hash yet -> prompt to enter phone number without turning toggle ON
      setDiscoverable(false);
      setPhoneInput('');
      phoneSheetRef.current?.present();
    }
  };

  const handleConfirmPhoneDiscovery = async () => {
    const rawTrimmed = phoneInput.trim();
    if (!rawTrimmed || savingPhone) return;

    const normalized = normalizePhoneToE164(rawTrimmed, '+91');
    if (!normalized) {
      setToastMessage('Please enter a valid 10-digit phone number.');
      return;
    }

    setSavingPhone(true);
    try {
      await setMyContactDiscoverability(true, normalized);
      setDiscoverable(true);
      setHasHash(true);
      phoneSheetRef.current?.dismiss();
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
      setToastMessage('Friends with your number can now find you.');
    } catch (err: unknown) {
      const isDuplicate =
        (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === '23505') ||
        (err instanceof Error && (err.message.includes('23505') || err.message.toLowerCase().includes('already linked')));

      setToastMessage(
        isDuplicate
          ? 'This phone number is already linked to another account.'
          : err instanceof Error
            ? err.message
            : 'Could not link phone number.',
      );
    } finally {
      setSavingPhone(false);
    }
  };

  const handleToggleQuietHours = (val: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    setQuietHoursEnabled(val);
    void updateMyQuietHours(val);
  };

  const handleLogout = async () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    useAppStore.getState().clearUserSessionState();
    queryClient.clear();
    void logOutPurchases().catch(() => {});
    void clearWidgetData().catch(() => {});
    await signOutUser();
    router.replace('/(auth)/welcome');
  };

  const handleEditProfile = () => {
    void Haptics.selectionAsync().catch(() => {});
    setEditName(profile?.name || '');
    setEditUsername(profile?.username || '');
    setEditAvatarUri(profile?.avatar_url || null);
    setEditUsernameStatus('available');
    setEditUsernameError(null);
    editProfileSheetRef.current?.present();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Screen Title */}
        <View style={styles.header}>
          <AppText variant="largeTitle">{t('tab_you')}</AppText>
        </View>

        {/* User Card */}
        <View style={styles.profileCard}>
          {isLoading ? (
            <View style={styles.profileLoading}>
              <Skeleton width={64} height={64} borderRadius={32} />
              <View style={styles.profileTextLoading}>
                <Skeleton width={140} height={20} />
                <Skeleton width={90} height={16} />
              </View>
            </View>
          ) : (
            <View style={styles.profileInfo}>
              <Avatar
                uri={profile?.avatar_url ?? undefined}
                name={profile?.name ?? 'You'}
                size={64}
              />
              <View style={styles.profileText}>
                <AppText variant="title2" style={styles.name}>
                  {profile?.name || 'Your name'}
                </AppText>
                <AppText variant="subhead" color="secondary">
                  @{profile?.username || 'username'}
                </AppText>
              </View>
            </View>
          )}
        </View>

        {/* Options */}
        <GroupedList>
          {ENABLE_PAYMENTS && (
            <ListRow
              title="shft+"
              subtitle={t('profile_plus_features_summary')}
              value={isPlus ? t('profile_plus_active') : 'Free'}
              showChevron
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                router.push('/plus' as never);
              }}
            />
          )}
          <ListRow
            title={t('profile_edit_profile')}
            showChevron
            onPress={handleEditProfile}
          />
          <ListRow
            title={t('profile_language')}
            value={language === 'hi' ? t('profile_language_hi') : t('profile_language_en')}
            showChevron
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              const next = language === 'hi' ? 'en' : 'hi';
              setLanguage(next);
              setToastMessage(next === 'hi' ? 'भाषा: हिन्दी' : 'Language: English');
            }}
          />
          <ListRow
            title={t('profile_quiet_hours')}
            subtitle={t('profile_quiet_hours_sub')}
            switchValue={quietHoursEnabled}
            onSwitchChange={handleToggleQuietHours}
          />
          <ListRow
            title={t('profile_settings')}
            showChevron
            value=""
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              router.push('/settings' as never);
            }}
            isLast
          />
        </GroupedList>

        {/* Friends Discovery (Opt-in & Hashed) */}
        <GroupedList header={t('profile_friends_header')}>
          <ListRow
            title={t('profile_allow_discovery')}
            switchValue={discoverable}
            onSwitchChange={(val) => {
              void handleToggleDiscoverable(val);
            }}
          />
          <ListRow
            title={t('profile_find_from_contacts')}
            subtitle={t('profile_contacts_hashed')}
            showChevron
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              setFindFriendsVisible(true);
            }}
            isLast
          />
        </GroupedList>

        {/* Milestones (plain-text inset grouped list) */}
        {badges && badges.length > 0 && (
          <GroupedList header={t('profile_milestones_header')}>
            {badges.map((ub, i) => {
              const dateStr = new Date(ub.earned_at).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              });
              const label = `${ub.badge?.title ?? ub.badge_code} · ${dateStr}`;
              return (
                <ListRow
                  key={`${ub.badge_code}-${ub.group_id}`}
                  title={label}
                  isLast={i === badges.length - 1}
                />
              );
            })}
          </GroupedList>
        )}

        {/* Developer Group — only visible in local development */}
        {__DEV__ && (
          <GroupedList header={t('profile_developer_header')}>
            <ListRow
              title={t('profile_design_gallery')}
              subtitle={t('profile_design_gallery_sub')}
              value="dev/gallery"
              showChevron
              onPress={() => router.push('/dev/gallery')}
              isLast
            />
          </GroupedList>
        )}

        {/* Log Out */}
        <GroupedList>
          <ListRow
            title={t('profile_log_out')}
            destructive
            onPress={handleLogout}
            isLast
          />
        </GroupedList>

        {/* OTA Version Badge */}
        <Pressable
          onPress={handleCheckUpdate}
          hitSlop={10}
          style={styles.versionContainer}
        >
          <AppText variant="caption" color="secondary" style={styles.versionText}>
            {Updates.channel ? `v1.0.0 (ota-3) · ${Updates.channel}` : 'v1.0.0 (ota-3)'}
          </AppText>
        </Pressable>
      </ScrollView>

      {/* Edit Profile Sheet */}
      <Sheet ref={editProfileSheetRef} snapPoints={['90%']}>
        <View style={styles.sheetHeaderRow}>
          <TextButton label="Cancel" onPress={() => editProfileSheetRef.current?.dismiss()} />
          <AppText variant="headline" style={styles.sheetHeaderTitle}>Edit profile</AppText>
          <Pressable
            onPress={() => { void handleSaveProfile(); }}
            disabled={savingProfile}
            hitSlop={12}
            style={({ pressed }) => [styles.headerSaveBtn, pressed && { opacity: 0.6 }]}
          >
            <AppText variant="headline" style={styles.headerSaveText}>
              {savingProfile ? '...' : 'Save'}
            </AppText>
          </Pressable>
        </View>

        <BottomSheetScrollView
          contentContainerStyle={[
            styles.editSheetContent,
            { paddingBottom: Math.max(insets.bottom, 20) },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Avatar Section */}
          <View style={styles.avatarSection}>
            <Pressable
              onPress={() => { void handlePickAvatar(); }}
              style={({ pressed }) => [
                styles.avatarButton,
                pressed && styles.avatarPressed,
              ]}
              accessibilityLabel="Choose profile photo"
              accessibilityRole="button"
            >
              {editAvatarUri ? (
                <Image
                  source={{ uri: editAvatarUri }}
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

          {/* Form Group */}
          <View style={styles.formGroup}>
            <View style={styles.formRow}>
              <AppText variant="subhead" color="secondary" style={styles.rowLabel}>
                Name
              </AppText>
              <BottomSheetTextInput
                style={styles.rowInput}
                value={editName}
                onChangeText={setEditName}
                placeholder="First & last"
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="words"
                autoCorrect={false}
              />
            </View>

            <View style={styles.separator} />

            <View style={styles.formRow}>
              <AppText variant="subhead" color="secondary" style={styles.rowLabel}>
                Username
              </AppText>
              <BottomSheetTextInput
                style={styles.rowInput}
                value={editUsername}
                onChangeText={(val) => setEditUsername(val.toLowerCase())}
                placeholder="username"
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {editUsernameStatus === 'available' && (
                <AppText variant="headline" style={styles.tickText}>
                  ✓
                </AppText>
              )}
            </View>
          </View>

          {editUsernameError && (
            <AppText variant="caption" style={styles.errorText}>
              {editUsernameError}
            </AppText>
          )}

          {/* Full-width "Save changes" PrimaryButton at the bottom */}
          <View style={styles.editSaveButtonContainer}>
            <PrimaryButton
              label="Save changes"
              loading={savingProfile}
              disabled={savingProfile}
              onPress={() => { void handleSaveProfile(); }}
            />
          </View>
        </BottomSheetScrollView>
      </Sheet>

      {/* Phone Prompt Sheet for Contact Discovery */}
      <Sheet
        ref={phoneSheetRef}
        snapPoints={['46%']}
        onDismiss={() => {
          if (!hasHash) {
            setDiscoverable(false);
          }
        }}
      >
        <View style={styles.phoneSheetBody}>
          <AppText variant="headline">Your phone number</AppText>
          <AppText variant="subhead" color="secondary" style={styles.phoneSheetSub}>
            We hash your number on your phone with SHA-256. Your raw number is never uploaded.
          </AppText>
          <TextInput
            style={styles.phoneInput}
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder="+91 98765 43210"
            placeholderTextColor={Colors.textSecondary}
            keyboardType="phone-pad"
            autoFocus
          />
          <View style={styles.phoneSheetActions}>
            <PrimaryButton
              label="Enable discovery"
              loading={savingPhone}
              disabled={!phoneInput.trim() || savingPhone}
              onPress={() => {
                void handleConfirmPhoneDiscovery();
              }}
            />
            <TextButton
              label="Cancel"
              onPress={() => phoneSheetRef.current?.dismiss()}
            />
          </View>
        </View>
      </Sheet>

      {/* Contacts Friend Finder */}
      <FindFriendsModal
        visible={findFriendsVisible}
        onClose={() => setFindFriendsVisible(false)}
      />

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
  content: {
    paddingBottom: 120,
    gap: Spacing.xl,
  },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.m,
  },
  profileCard: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.s,
  },
  profileInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.l,
  },
  profileText: {
    gap: 4,
  },
  name: {
    fontWeight: '700',
  },
  profileLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.l,
  },
  profileTextLoading: {
    gap: Spacing.s,
  },
  phoneSheetBody: {
    gap: Spacing.m,
    paddingTop: Spacing.s,
  },
  phoneSheetSub: {
    lineHeight: 20,
  },
  phoneInput: {
    backgroundColor: Colors.surface2,
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    height: 48,
    paddingHorizontal: Spacing.m,
    color: Colors.textPrimary,
    fontSize: 17,
  },
  phoneSheetActions: {
    gap: Spacing.s,
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  versionContainer: {
    alignItems: 'center',
    paddingVertical: Spacing.l,
    marginTop: -Spacing.m,
  },
  versionText: {
    opacity: 0.6,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
  },
  sheetHeaderTitle: {
    textAlign: 'center',
    fontWeight: '700',
  },
  headerSaveBtn: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.s,
  },
  headerSaveText: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  editSheetContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.l,
    gap: Spacing.xl,
  },
  avatarSection: {
    alignItems: 'center',
    gap: Spacing.s,
    marginVertical: Spacing.xs,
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
  editSaveButtonContainer: {
    paddingTop: Spacing.m,
  },
});
