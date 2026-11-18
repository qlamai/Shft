import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, TextInput, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import * as Updates from 'expo-updates';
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMyProfile } from '@/hooks/useProfile';
import { useSubscription } from '@/hooks/useSubscription';
import {
  getMyBadges,
  getMyContactDiscoverability,
  setMyContactDiscoverability,
  updateMyQuietHours,
} from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { useTranslation } from '@/lib/i18n';
import { supabase, signOutUser } from '@/lib/supabase';
import { logOutPurchases } from '@/lib/purchases';
import { clearWidgetData } from '@/lib/widgetBridge';
import { ENABLE_PAYMENTS } from '@/config/features';
import { Colors, Radii, Spacing } from '@/theme';

export default function ProfileScreen() {
  const router = useRouter();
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

    if (authPhone || hasHash) {
      setDiscoverable(true);
      try {
        if (authPhone) {
          await setMyContactDiscoverability(true, authPhone);
          setHasHash(true);
        } else {
          const { error } = await supabase
            .from('contact_hashes')
            .update({ discoverable: true })
            .eq('user_id', session?.user?.id ?? '');
          if (error) throw new Error(error.message);
        }
      } catch (err: unknown) {
        setDiscoverable(false);
        setToastMessage(
          err instanceof Error ? err.message : 'Could not enable discovery.',
        );
      }
    } else {
      setPhoneInput('');
      phoneSheetRef.current?.present();
    }
  };

  const handleConfirmPhoneDiscovery = async () => {
    if (!phoneInput.trim() || savingPhone) return;
    setSavingPhone(true);
    try {
      await setMyContactDiscoverability(true, phoneInput);
      setDiscoverable(true);
      setHasHash(true);
      phoneSheetRef.current?.dismiss();
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
      setToastMessage('Friends with your number can now find you.');
    } catch (err: unknown) {
      setToastMessage(
        err instanceof Error ? err.message : 'Enter a valid phone number.',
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
    router.push({ pathname: '/(auth)/setup', params: { mode: 'edit' } });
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

      {/* Phone Prompt Sheet for Contact Discovery */}
      <Sheet ref={phoneSheetRef} snapPoints={['46%']}>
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
});
