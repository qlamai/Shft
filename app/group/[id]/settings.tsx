import React, { useRef, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { DestructiveButton } from '@/components/DestructiveButton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Sheet } from '@/components/Sheet';
import { InviteSheet } from '@/components/InviteSheet';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';

import { useGroup, useLeaveGroup } from '@/hooks/useGroups';
import { Colors, Spacing } from '@/theme';

export default function GroupSettingsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';

  const { data: group } = useGroup(groupId);
  const leaveGroupMutation = useLeaveGroup();

  const inviteSheetRef = useRef<BottomSheetModal>(null);
  const leaveSheetRef = useRef<BottomSheetModal>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleOpenInviteSheet = () => {
    void Haptics.selectionAsync().catch(() => {});
    inviteSheetRef.current?.present();
  };

  const handleOpenLeaveSheet = () => {
    void Haptics.notificationAsync(
      Haptics.NotificationFeedbackType.Warning,
    ).catch(() => {});
    leaveSheetRef.current?.present();
  };

  const handleConfirmLeave = async () => {
    try {
      await leaveGroupMutation.mutateAsync(groupId);
      leaveSheetRef.current?.dismiss();
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
      router.replace('/(tabs)');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Couldn’t leave group.';
      setToastMessage(msg);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Navigation Bar */}
        <View style={styles.topBar}>
          <TextButton
            label="‹ Back"
            onPress={() => router.back()}
            style={styles.backButton}
          />
        </View>

        {/* Screen Title */}
        <View style={styles.header}>
          <AppText variant="largeTitle">Settings</AppText>
        </View>

        {/* Schedule Info (read-only until Stage 2) */}
        <GroupedList header="SCHEDULE">
          <ListRow title="Time" value="9:00 AM" />
          <ListRow title="Deadline" value="Midnight" />
          <ListRow title="Clip length" value="10 sec" isLast />
        </GroupedList>

        {/* Invite Code */}
        <GroupedList header="MEMBERS">
          <ListRow
            title="Invite code"
            value={group?.invite_code ?? '••••••••'}
            showChevron
            onPress={handleOpenInviteSheet}
            isLast
          />
        </GroupedList>

        {/* Leave Group */}
        <GroupedList>
          <ListRow
            title="Leave Group"
            destructive
            onPress={handleOpenLeaveSheet}
            isLast
          />
        </GroupedList>
      </ScrollView>

      {/* ── Invite Sheet ──────────────────────────────────────────────────── */}
      {group && (
        <InviteSheet
          ref={inviteSheetRef}
          groupName={group.name}
          inviteCode={group.invite_code}
        />
      )}

      {/* ── Leave Confirmation Sheet ──────────────────────────────────────── */}
      <Sheet ref={leaveSheetRef} snapPoints={['42%']}>
        <View style={styles.sheetContainer}>
          <View style={styles.sheetHeader}>
            <AppText variant="headline">
              Leave {group?.name || 'this group'}?
            </AppText>
            <AppText variant="subhead" color="secondary" style={styles.sheetSubtitle}>
              You won’t be able to see this group’s daily vlogs anymore unless
              someone invites you back.
            </AppText>
          </View>

          <View style={styles.sheetActions}>
            <PrimaryButton
              label="Cancel"
              onPress={() => leaveSheetRef.current?.dismiss()}
            />
            <DestructiveButton
              label="Leave Group"
              loading={leaveGroupMutation.isPending}
              onPress={handleConfirmLeave}
            />
          </View>
        </View>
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
  content: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.s,
    paddingBottom: 80,
    gap: Spacing.xl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.s,
  },
  backButton: {
    paddingHorizontal: 0,
    paddingVertical: Spacing.s,
  },
  header: {
    marginBottom: Spacing.xs,
  },
  sheetContainer: {
    gap: Spacing.xl,
    paddingTop: Spacing.s,
  },
  sheetHeader: {
    gap: Spacing.xs,
  },
  sheetSubtitle: {
    lineHeight: 20,
  },
  sheetActions: {
    gap: Spacing.m,
    alignItems: 'center',
  },
});
