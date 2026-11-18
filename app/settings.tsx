import React, { useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Linking,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import * as Device from 'expo-device';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Sheet } from '@/components/Sheet';
import { DestructiveButton } from '@/components/DestructiveButton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { useAppStore } from '@/store/useAppStore';
import { useUploadStore } from '@/store/useUploadStore';
import { useDeleteAccount } from '@/hooks/useSocial';
import { useSubscription } from '@/hooks/useSubscription';
import { ENABLE_PAYMENTS } from '@/config/features';
import { updateMyQuietHours } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useTranslation } from '@/lib/i18n';
import {
  clearVideoCache,
  getVideoCacheSizeBytes,
  formatBytes,
} from '@/lib/videoCache';
import { Colors, Radii, Spacing } from '@/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const { t, language, setLanguage } = useTranslation();
  const { isPlus } = useSubscription();
  const soundsEnabled = useAppStore((state) => state.soundsEnabled);
  const setSoundsEnabled = useAppStore((state) => state.setSoundsEnabled);
  const analyticsEnabled = useAppStore((state) => state.analyticsEnabled);
  const setAnalyticsEnabled = useAppStore((state) => state.setAnalyticsEnabled);
  const quietHoursEnabled = useAppStore((state) => state.quietHoursEnabled);
  const setQuietHoursEnabled = useAppStore((state) => state.setQuietHoursEnabled);
  const reduceMotionOverride = useAppStore((state) => state.reduceMotionOverride);
  const setReduceMotionOverride = useAppStore((state) => state.setReduceMotionOverride);
  const resetOnboardingFlags = useAppStore((state) => state.resetOnboardingFlags);
  const clearStuckClips = useUploadStore((state) => state.clearStuckClips);

  const deleteAccountMutation = useDeleteAccount();

  const deleteSheetRef = useRef<BottomSheetModal>(null);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [cacheSizeText, setCacheSizeText] = useState<string>('0 B');

  React.useEffect(() => {
    void getVideoCacheSizeBytes().then((bytes) => {
      setCacheSizeText(formatBytes(bytes));
    });
  }, []);

  const handleClearCache = async () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const freed = await clearVideoCache();
    setCacheSizeText('0 B');
    setToastMessage(t('settings_cache_cleared', { size: formatBytes(freed) }));
  };

  const handleOpenSystemSettings = () => {
    void Haptics.selectionAsync().catch(() => {});
    void Linking.openSettings();
  };

  const handleToggleSounds = (val: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    setSoundsEnabled(val);
  };

  const handleToggleAnalytics = (val: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    setAnalyticsEnabled(val);
  };

  const handleToggleQuietHours = (val: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    setQuietHoursEnabled(val);
    void updateMyQuietHours(val);
  };

  const handleSendFeedback = async () => {
    void Haptics.selectionAsync().catch(() => {});
    const appVersion = Constants.expoConfig?.version ?? '1.0.0';
    const deviceModel = Device.modelName ?? 'Unknown Device';
    const osVersion = `${Platform.OS} ${Platform.Version}`;

    const subject = encodeURIComponent(`shft Feedback (v${appVersion})`);
    const body = encodeURIComponent(
      `\n\n---\nApp Version: ${appVersion}\nDevice: ${deviceModel}\nOS: ${osVersion}\n`,
    );
    const mailtoUrl = `mailto:tapinggamer6@gmail.com?subject=${subject}&body=${body}`;

    try {
      await Linking.openURL(mailtoUrl);
    } catch {
      setToastMessage('Could not open mail client.');
    }
  };

  const handleOpenLegalDoc = async (docType: 'privacy' | 'terms' | 'guidelines') => {
    void Haptics.selectionAsync().catch(() => {});
    const externalUrl = {
      privacy: process.env.EXPO_PUBLIC_PRIVACY_URL,
      terms: process.env.EXPO_PUBLIC_TERMS_URL,
      guidelines: process.env.EXPO_PUBLIC_GUIDELINES_URL,
    }[docType];
    if (externalUrl) {
      try {
        await WebBrowser.openBrowserAsync(externalUrl);
        return;
      } catch {
        // Fallback to internal reader
      }
    }
    router.push(`/legal/${docType}` as never);
  };

  const handleOpenDeleteSheet = () => {
    void Haptics.selectionAsync().catch(() => {});
    setDeleteConfirmationText('');
    deleteSheetRef.current?.present();
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmationText.trim() !== 'DELETE' || isDeleting) return;

    setIsDeleting(true);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});

    try {
      await deleteAccountMutation.mutateAsync();
      resetOnboardingFlags();
      clearStuckClips();
      void track('account_deleted');
      deleteSheetRef.current?.dismiss();
      router.replace('/(auth)/welcome');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Couldn’t delete account. Try again.';
      setToastMessage(msg);
      setIsDeleting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header with back button */}
      <View style={styles.header}>
        <View style={styles.backButtonRow}>
          <TextButton label="‹ You" onPress={() => router.back()} />
        </View>
        <AppText variant="largeTitle" style={styles.title}>
          Settings
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Membership */}
        {ENABLE_PAYMENTS && (
          <GroupedList header="Membership">
            <ListRow
              title="shft+"
              subtitle="Unlimited groups, 1080p, full archive"
              value={isPlus ? 'shft+ Active' : 'Free'}
              showChevron
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                router.push('/plus' as never);
              }}
              isLast
            />
          </GroupedList>
        )}

        {/* Preferences Group */}
        <GroupedList header={t('settings_preferences')}>
          <ListRow
            title={t('settings_language')}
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
            title={t('settings_reduce_motion')}
            subtitle={t('settings_reduce_motion_desc')}
            switchValue={reduceMotionOverride === true}
            onSwitchChange={(val) => {
              void Haptics.selectionAsync().catch(() => {});
              setReduceMotionOverride(val);
            }}
          />
          <ListRow
            title="Notifications"
            subtitle="System permissions and alerts"
            showChevron
            onPress={handleOpenSystemSettings}
          />
          <ListRow
            title={t('settings_quiet_hours')}
            subtitle="11 PM – 8 AM local time"
            switchValue={quietHoursEnabled}
            onSwitchChange={handleToggleQuietHours}
          />
          <ListRow
            title={t('settings_sounds')}
            subtitle="Play a soft tone on daily reveals"
            switchValue={soundsEnabled}
            onSwitchChange={handleToggleSounds}
          />
          <ListRow
            title={t('settings_clear_cache')}
            value={cacheSizeText}
            showChevron
            onPress={handleClearCache}
          />
          <ListRow
            title="Analytics"
            subtitle="Share anonymous usage events"
            switchValue={analyticsEnabled}
            onSwitchChange={handleToggleAnalytics}
          />
          <ListRow
            title="Blocked people"
            subtitle="Manage blocked members"
            showChevron
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              router.push('/blocked' as never);
            }}
          />
          <ListRow
            title="Send feedback"
            subtitle="Email the team"
            showChevron
            isLast
            onPress={handleSendFeedback}
          />
        </GroupedList>

        {/* Legal Group */}
        <GroupedList header="Legal">
          <ListRow
            title="Privacy Policy"
            showChevron
            onPress={() => handleOpenLegalDoc('privacy')}
          />
          <ListRow
            title="Terms of Service"
            showChevron
            onPress={() => handleOpenLegalDoc('terms')}
          />
          <ListRow
            title="Community Guidelines"
            showChevron
            isLast
            onPress={() => handleOpenLegalDoc('guidelines')}
          />
        </GroupedList>

        {/* Account Group */}
        <GroupedList header="Account">
          <ListRow
            title="Delete account"
            subtitle="Permanently remove your account and data"
            isLast
            onPress={handleOpenDeleteSheet}
          />
        </GroupedList>
      </ScrollView>

      {/* Delete Account Confirmation Sheet */}
      <Sheet ref={deleteSheetRef} snapPoints={['60%']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetContainer}
        >
          <View style={styles.sheetHeader}>
            <AppText variant="headline" style={styles.destructiveText}>
              Delete account
            </AppText>
            <AppText variant="subhead" color="secondary" style={styles.sheetSubtitle}>
              This cannot be undone. Your profile, filmed clips, posted vlogs, comments, reactions, and group memberships will be permanently deleted.
            </AppText>
          </View>

          <View style={styles.inputSection}>
            <AppText variant="caption" color="secondary" style={styles.inputInstruction}>
              Type DELETE to confirm:
            </AppText>
            <TextInput
              style={styles.textInput}
              value={deleteConfirmationText}
              onChangeText={setDeleteConfirmationText}
              placeholder="DELETE"
              placeholderTextColor={Colors.textSecondary}
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </View>

          <View style={styles.sheetFooter}>
            <DestructiveButton
              label="Delete Account"
              loading={isDeleting}
              disabled={deleteConfirmationText.trim() !== 'DELETE' || isDeleting}
              onPress={handleConfirmDeleteAccount}
            />
          </View>
        </KeyboardAvoidingView>
      </Sheet>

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
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.s,
    paddingBottom: Spacing.l,
  },
  backButtonRow: {
    alignItems: 'flex-start',
    marginLeft: -Spacing.m,
    marginBottom: Spacing.s,
  },
  title: {
    marginTop: Spacing.xs,
  },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: 60,
    gap: Spacing.xl,
  },
  sheetContainer: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    justifyContent: 'space-between',
  },
  sheetHeader: {
    paddingTop: Spacing.s,
    gap: Spacing.xs,
  },
  destructiveText: {
    color: Colors.red,
  },
  sheetSubtitle: {
    marginTop: Spacing.xs,
    lineHeight: 20,
  },
  inputSection: {
    marginVertical: Spacing.l,
    gap: Spacing.xs,
  },
  inputInstruction: {
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  textInput: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.m,
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: 1,
    borderWidth: 1,
    borderColor: Colors.hairline,
  },
  sheetFooter: {
    paddingTop: Spacing.s,
  },
});
