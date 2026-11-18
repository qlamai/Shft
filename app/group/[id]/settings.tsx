import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  BottomSheetModal,
  BottomSheetFlatList,
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { BlurView } from 'expo-blur';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { DestructiveButton } from '@/components/DestructiveButton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Sheet } from '@/components/Sheet';
import { InviteSheet } from '@/components/InviteSheet';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';

import {
  useGroup,
  useGroupMembers,
  useLeaveGroup,
  useUpdateGroupSettings,
  useUpdateMyMembership,
} from '@/hooks/useGroups';
import { useMyProfile } from '@/hooks/useProfile';
import { useSubscription, useSetGroupBoost } from '@/hooks/useSubscription';
import { ENABLE_PAYMENTS } from '@/config/features';
import type { GroupSettings } from '@/lib/api';
import { Colors, Spacing, Radii } from '@/theme';

interface TimezoneOption {
  id: string;
  label: string;
}

const TIMEZONES: TimezoneOption[] = [
  { id: 'Asia/Kolkata', label: 'India — Kolkata / Mumbai / Delhi' },
  { id: 'Asia/Colombo', label: 'Sri Lanka — Colombo' },
  { id: 'Asia/Kathmandu', label: 'Nepal — Kathmandu' },
  { id: 'Asia/Dhaka', label: 'Bangladesh — Dhaka' },
  { id: 'Asia/Karachi', label: 'Pakistan — Karachi' },
  { id: 'Asia/Dubai', label: 'UAE — Dubai' },
  { id: 'Asia/Riyadh', label: 'Saudi Arabia — Riyadh' },
  { id: 'Asia/Singapore', label: 'Singapore' },
  { id: 'Asia/Bangkok', label: 'Thailand — Bangkok' },
  { id: 'Asia/Jakarta', label: 'Indonesia — Jakarta' },
  { id: 'Asia/Tokyo', label: 'Japan — Tokyo' },
  { id: 'Asia/Seoul', label: 'South Korea — Seoul' },
  { id: 'Asia/Shanghai', label: 'China — Shanghai' },
  { id: 'Australia/Sydney', label: 'Australia — Sydney' },
  { id: 'Australia/Melbourne', label: 'Australia — Melbourne' },
  { id: 'Pacific/Auckland', label: 'New Zealand — Auckland' },
  { id: 'Europe/London', label: 'UK — London' },
  { id: 'Europe/Paris', label: 'France — Paris' },
  { id: 'Europe/Berlin', label: 'Germany — Berlin' },
  { id: 'Africa/Cairo', label: 'Egypt — Cairo' },
  { id: 'America/New_York', label: 'US Eastern — New York' },
  { id: 'America/Chicago', label: 'US Central — Chicago' },
  { id: 'America/Denver', label: 'US Mountain — Denver' },
  { id: 'America/Los_Angeles', label: 'US Pacific — Los Angeles' },
  { id: 'America/Toronto', label: 'Canada — Toronto' },
  { id: 'America/Sao_Paulo', label: 'Brazil — Sao Paulo' },
  { id: 'UTC', label: 'UTC' },
];

interface OptionSheetProps<T extends string | number> {
  sheetRef: React.RefObject<BottomSheetModal | null>;
  title: string;
  options: Array<{ value: T; label: string }>;
  current: T;
  onSelect: (value: T) => void;
}

function OptionSheet<T extends string | number>({
  sheetRef,
  title,
  options,
  current,
  onSelect,
}: OptionSheetProps<T>) {
  return (
    <Sheet ref={sheetRef} snapPoints={['52%']}>
      <AppText variant="headline" style={styles.sheetTitle}>
        {title}
      </AppText>
      {options.map((opt, idx) => (
        <TouchableOpacity
          key={String(opt.value)}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => {});
            onSelect(opt.value);
            sheetRef.current?.dismiss();
          }}
          style={[
            styles.optionRow,
            idx < options.length - 1 && styles.optionBorder,
          ]}
        >
          <AppText variant="body">{opt.label}</AppText>
          {current === opt.value && (
            <AppText variant="body" style={styles.selectedMark}>
              {'✓'}
            </AppText>
          )}
        </TouchableOpacity>
      ))}
    </Sheet>
  );
}

export default function GroupSettingsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';

  const { data: group } = useGroup(groupId);
  const { data: members } = useGroupMembers(groupId);
  const { data: profile } = useMyProfile();
  const { isPlus } = useSubscription();
  const setGroupBoostMutation = useSetGroupBoost();

  const isGroupBoosted = Boolean(group?.boosted_by);
  const isMyBoost = Boolean(
    group?.boosted_by && profile?.id && group.boosted_by === profile.id,
  );
  const boosterMember = members?.find((m) => m.user_id === group?.boosted_by);
  const boosterName = boosterMember?.profile?.name || 'a member';

  const leaveGroupMutation = useLeaveGroup();
  const updateSettingsMutation = useUpdateGroupSettings();
  const updateMembershipMutation = useUpdateMyMembership();

  const myMembership = members?.find((m) => m.user_id === profile?.id);
  const isOwner = myMembership?.role === 'owner';

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [tzSearch, setTzSearch] = useState('');

  const [pickHour, setPickHour] = useState(group?.pick_hour ?? 9);
  const [deadlineHour, setDeadlineHour] = useState(group?.deadline_hour ?? 24);
  const [timezone, setTimezone] = useState(group?.timezone ?? 'Asia/Kolkata');
  const [clipSeconds, setClipSeconds] = useState(group?.clip_seconds ?? 10);
  const [maxClips, setMaxClips] = useState(group?.max_clips ?? 10);
  const [skipsPerWeek, setSkipsPerWeek] = useState(group?.skips_per_week ?? 1);
  const [pickMode, setPickMode] = useState(group?.pick_mode ?? 'fair');
  const [invitePolicy, setInvitePolicy] = useState(
    group?.invite_policy ?? 'everyone',
  );
  const [aiFeaturesEnabled, setAiFeaturesEnabled] = useState(
    group?.ai_features_enabled ?? true,
  );
  const [muted, setMuted] = useState(myMembership?.muted ?? false);
  const [reminders, setReminders] = useState(myMembership?.reminders ?? true);

  useEffect(() => {
    if (group) {
      setPickHour(group.pick_hour ?? 9);
      setDeadlineHour(group.deadline_hour ?? 24);
      setTimezone(group.timezone ?? 'Asia/Kolkata');
      setClipSeconds(group.clip_seconds ?? 10);
      setMaxClips(group.max_clips ?? 10);
      setSkipsPerWeek(group.skips_per_week ?? 1);
      setPickMode(group.pick_mode ?? 'fair');
      setInvitePolicy(group.invite_policy ?? 'everyone');
      setAiFeaturesEnabled(group.ai_features_enabled ?? true);
    }
  }, [group]);

  useEffect(() => {
    if (myMembership) {
      setMuted(myMembership.muted ?? false);
      setReminders(myMembership.reminders ?? true);
    }
  }, [myMembership]);

  const inviteSheetRef = useRef<BottomSheetModal>(null);
  const leaveSheetRef = useRef<BottomSheetModal>(null);
  const tzSheetRef = useRef<BottomSheetModal>(null);
  const pickHourSheetRef = useRef<BottomSheetModal>(null);
  const deadlineSheetRef = useRef<BottomSheetModal>(null);
  const clipSecSheetRef = useRef<BottomSheetModal>(null);
  const maxClipsSheetRef = useRef<BottomSheetModal>(null);
  const skipsSheetRef = useRef<BottomSheetModal>(null);
  const pickModeSheetRef = useRef<BottomSheetModal>(null);
  const invitePolicySheetRef = useRef<BottomSheetModal>(null);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        opacity={0.6}
      />
    ),
    [],
  );

  const applySetting = async (patch: Partial<GroupSettings>) => {
    if (!isOwner) return;
    try {
      await updateSettingsMutation.mutateAsync({ groupId, settings: patch });
    } catch (err: unknown) {
      setToastMessage(
        err instanceof Error ? err.message : 'Could not update setting.',
      );
    }
  };

  const handleRemindersToggle = async (val: boolean) => {
    setReminders(val);
    try {
      await updateMembershipMutation.mutateAsync({
        groupId,
        updates: { reminders: val },
      });
    } catch {
      setReminders(!val);
      setToastMessage('Could not update reminders.');
    }
  };

  const handleMutedToggle = async (val: boolean) => {
    setMuted(val);
    try {
      await updateMembershipMutation.mutateAsync({
        groupId,
        updates: { muted: val },
      });
    } catch {
      setMuted(!val);
      setToastMessage('Could not update mute setting.');
    }
  };

  const [localBoostState, setLocalBoostState] = useState<boolean | null>(null);

  useEffect(() => {
    setLocalBoostState(null);
  }, [group?.boosted_by]);

  const handleToggleBoost = async (val: boolean) => {
    if (!ENABLE_PAYMENTS) return;
    void Haptics.selectionAsync().catch(() => {});
    const previous = localBoostState !== null ? localBoostState : isMyBoost;
    setLocalBoostState(val);
    try {
      await setGroupBoostMutation.mutateAsync({ groupId, boost: val });
      setToastMessage(val ? 'Group boosted for all members' : 'Group boost removed');
    } catch (err: unknown) {
      // Rollback optimistic update on error
      setLocalBoostState(previous);
      const msg = err instanceof Error ? err.message : 'Could not update group boost.';
      setToastMessage(msg);
    }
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

  const formatPickHour = (h: number) => {
    if (h === 12) return '12:00 PM';
    return `${h}:00 AM`;
  };

  const formatDeadline = (h: number) => {
    if (h === 20) return '8:00 PM';
    if (h === 22) return '10:00 PM';
    return 'Midnight';
  };

  const formatPickMode = (m: string) => {
    if (m === 'random') return 'Pure random';
    if (m === 'host') return 'Host picks';
    return 'Fair rotation';
  };

  const formatInvitePolicy = (p: string) => {
    return p === 'owner' ? 'Owner only' : 'Everyone';
  };

  const formatTimezone = (tz: string) => {
    const city = tz.includes('/') ? tz.split('/')[1] : tz;
    return city.replace(/_/g, ' ');
  };

  const canInvite = isOwner || invitePolicy === 'everyone';

  const filteredTimezones = TIMEZONES.filter(
    (tz) =>
      tz.id.toLowerCase().includes(tzSearch.trim().toLowerCase()) ||
      tz.label.toLowerCase().includes(tzSearch.trim().toLowerCase()),
  );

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
          {!isOwner && members && (
            <AppText variant="footnote" color="secondary" style={styles.readOnlyNote}>
              Only the group owner can change schedule and rules.
            </AppText>
          )}
        </View>

        {/* SCHEDULE */}
        <GroupedList header="SCHEDULE">
          <ListRow
            title="Pick time"
            value={formatPickHour(pickHour)}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    pickHourSheetRef.current?.present();
                  }
                : undefined
            }
          />
          <ListRow
            title="Deadline"
            value={formatDeadline(deadlineHour)}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    deadlineSheetRef.current?.present();
                  }
                : undefined
            }
          />
          <ListRow
            title="Time zone"
            value={formatTimezone(timezone)}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    setTzSearch('');
                    tzSheetRef.current?.present();
                  }
                : undefined
            }
            isLast
          />
        </GroupedList>

        {/* CLIPS */}
        <GroupedList header="CLIPS">
          <ListRow
            title="Clip length"
            value={`${clipSeconds} sec`}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    clipSecSheetRef.current?.present();
                  }
                : undefined
            }
          />
          <ListRow
            title="Clips per day"
            value={`${maxClips}`}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    maxClipsSheetRef.current?.present();
                  }
                : undefined
            }
            isLast
          />
        </GroupedList>

        {/* RULES */}
        <GroupedList header="RULES">
          <ListRow
            title="Passes per week"
            value={`${skipsPerWeek}`}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    skipsSheetRef.current?.present();
                  }
                : undefined
            }
          />
          <ListRow
            title="Order"
            value={formatPickMode(pickMode)}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    pickModeSheetRef.current?.present();
                  }
                : undefined
            }
          />
          <ListRow
            title="Who can invite"
            value={formatInvitePolicy(invitePolicy)}
            showChevron={isOwner}
            onPress={
              isOwner
                ? () => {
                    void Haptics.selectionAsync().catch(() => {});
                    invitePolicySheetRef.current?.present();
                  }
                : undefined
            }
          />
          <ListRow
            title="AI features"
            subtitle="Magic cut, subtitles, recaps & prompts"
            switchValue={isOwner ? aiFeaturesEnabled : undefined}
            onSwitchChange={
              isOwner
                ? (val) => {
                    void Haptics.selectionAsync().catch(() => {});
                    setAiFeaturesEnabled(val);
                    void applySetting({ ai_features_enabled: val });
                  }
                : undefined
            }
            value={!isOwner ? (aiFeaturesEnabled ? 'On' : 'Off') : undefined}
            isLast
          />
        </GroupedList>

        {/* MEMBERS (hidden/disabled invite if invite_policy === 'owner' for non-owners) */}
        {canInvite && (
          <GroupedList header="MEMBERS">
            <ListRow
              title="Invite code"
              value={group?.invite_code ?? '••••••••'}
              showChevron
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                inviteSheetRef.current?.present();
              }}
              isLast
            />
          </GroupedList>
        )}

        {/* YOU */}
        <GroupedList header="YOU">
          <ListRow
            title="Reminders"
            switchValue={reminders}
            onSwitchChange={handleRemindersToggle}
          />
          <ListRow
            title="Mute group"
            switchValue={muted}
            onSwitchChange={handleMutedToggle}
            isLast
          />
        </GroupedList>

        {/* Group Boost */}
        {ENABLE_PAYMENTS && (
          <GroupedList header="GROUP BOOST">
            <ListRow
              title="Group Boost"
              subtitle={
                isGroupBoosted
                  ? isMyBoost
                    ? 'Boosted by you · all members have shft+'
                    : `Boosted by ${boosterName} · all members have shft+`
                  : 'shft+ members can boost one group for all members'
              }
              value={isGroupBoosted ? 'Active' : ''}
              switchValue={isPlus ? (localBoostState !== null ? localBoostState : isMyBoost) : undefined}
              onSwitchChange={
                isPlus
                  ? (val) => {
                      void handleToggleBoost(val);
                    }
                  : undefined
              }
              showChevron={ENABLE_PAYMENTS && !isPlus}
              onPress={
                ENABLE_PAYMENTS && !isPlus
                  ? () => {
                      void Haptics.selectionAsync().catch(() => {});
                      router.push('/plus' as never);
                    }
                  : undefined
              }
              isLast
            />
          </GroupedList>
        )}

        {/* Leave Group */}
        <GroupedList>
          <ListRow
            title="Leave Group"
            destructive
            onPress={() => {
              void Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Warning,
              ).catch(() => {});
              leaveSheetRef.current?.present();
            }}
            isLast
          />
        </GroupedList>
      </ScrollView>

      {/* Invite Sheet */}
      {group && canInvite && (
        <InviteSheet
          ref={inviteSheetRef}
          groupName={group.name}
          inviteCode={group.invite_code}
        />
      )}

      {/* Leave Confirmation Sheet */}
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

      {/* Owner Setting Option Sheets */}
      <OptionSheet
        sheetRef={pickHourSheetRef}
        title="Pick time"
        options={[6, 7, 8, 9, 10, 11, 12].map((h) => ({
          value: h,
          label: formatPickHour(h),
        }))}
        current={pickHour}
        onSelect={(v) => {
          setPickHour(v);
          void applySetting({ pick_hour: v });
        }}
      />

      <OptionSheet
        sheetRef={deadlineSheetRef}
        title="Deadline"
        options={[
          { value: 20, label: '8:00 PM' },
          { value: 22, label: '10:00 PM' },
          { value: 24, label: 'Midnight' },
        ]}
        current={deadlineHour}
        onSelect={(v) => {
          setDeadlineHour(v);
          void applySetting({ deadline_hour: v });
        }}
      />

      <OptionSheet
        sheetRef={clipSecSheetRef}
        title="Clip length"
        options={[
          { value: 5, label: '5 seconds' },
          { value: 10, label: '10 seconds' },
          { value: 15, label: '15 seconds' },
        ]}
        current={clipSeconds}
        onSelect={(v) => {
          setClipSeconds(v);
          void applySetting({ clip_seconds: v });
        }}
      />

      <OptionSheet
        sheetRef={maxClipsSheetRef}
        title="Clips per day"
        options={[
          { value: 5, label: '5 clips' },
          { value: 10, label: '10 clips' },
          { value: 20, label: '20 clips' },
        ]}
        current={maxClips}
        onSelect={(v) => {
          setMaxClips(v);
          void applySetting({ max_clips: v });
        }}
      />

      <OptionSheet
        sheetRef={skipsSheetRef}
        title="Passes per week"
        options={[
          { value: 0, label: '0 — no passes' },
          { value: 1, label: '1 per week' },
          { value: 2, label: '2 per week' },
        ]}
        current={skipsPerWeek}
        onSelect={(v) => {
          setSkipsPerWeek(v);
          void applySetting({ skips_per_week: v });
        }}
      />

      <OptionSheet
        sheetRef={pickModeSheetRef}
        title="Order"
        options={[
          { value: 'fair', label: 'Fair rotation' },
          { value: 'random', label: 'Pure random' },
          { value: 'host', label: 'Host picks' },
        ]}
        current={pickMode}
        onSelect={(v) => {
          setPickMode(v);
          void applySetting({ pick_mode: v });
        }}
      />

      <OptionSheet
        sheetRef={invitePolicySheetRef}
        title="Who can invite"
        options={[
          { value: 'everyone', label: 'Everyone' },
          { value: 'owner', label: 'Owner only' },
        ]}
        current={invitePolicy}
        onSelect={(v) => {
          setInvitePolicy(v);
          void applySetting({ invite_policy: v });
        }}
      />

      {/* Searchable Time Zone Sheet */}
      <BottomSheetModal
        ref={tzSheetRef}
        snapPoints={['75%']}
        backdropComponent={renderBackdrop}
        backgroundComponent={({ style: bgStyle }) => (
          <BlurView
            intensity={90}
            tint="dark"
            style={[bgStyle, styles.tzSheetBg]}
          />
        )}
        handleIndicatorStyle={styles.tzHandle}
      >
        <View style={styles.tzHeader}>
          <AppText variant="headline" style={styles.sheetTitle}>
            Time zone
          </AppText>
          <TextInput
            value={tzSearch}
            onChangeText={setTzSearch}
            placeholder="Search city or region"
            placeholderTextColor={Colors.textSecondary}
            style={styles.tzSearch}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <BottomSheetFlatList
          data={filteredTimezones}
          keyExtractor={(item: TimezoneOption) => item.id}
          contentContainerStyle={styles.tzListContent}
          renderItem={({ item, index }: { item: TimezoneOption; index: number }) => (
            <TouchableOpacity
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                setTimezone(item.id);
                void applySetting({ timezone: item.id });
                tzSheetRef.current?.dismiss();
              }}
              style={[
                styles.optionRow,
                index < filteredTimezones.length - 1 && styles.optionBorder,
              ]}
            >
              <View style={styles.tzLabelCol}>
                <AppText variant="body">{item.label}</AppText>
                <AppText variant="caption" color="secondary">
                  {item.id}
                </AppText>
              </View>
              {timezone === item.id && (
                <AppText variant="body" style={styles.selectedMark}>
                  {'✓'}
                </AppText>
              )}
            </TouchableOpacity>
          )}
        />
      </BottomSheetModal>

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
    gap: Spacing.xs,
  },
  readOnlyNote: {
    marginTop: Spacing.xs,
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
  sheetTitle: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.m,
  },
  optionRow: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  optionBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
  },
  selectedMark: {
    color: Colors.amber,
  },
  tzSheetBg: {
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    backgroundColor: 'rgba(28,28,30,0.85)',
    overflow: 'hidden',
  },
  tzHandle: {
    backgroundColor: Colors.surface3,
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  tzHeader: {
    paddingTop: Spacing.s,
    paddingBottom: Spacing.s,
  },
  tzSearch: {
    marginHorizontal: Spacing.xl,
    backgroundColor: Colors.surface2,
    borderRadius: Radii.button,
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.s,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  tzListContent: {
    paddingBottom: 40,
  },
  tzLabelCol: {
    flex: 1,
    gap: 2,
    paddingRight: Spacing.m,
  },
});
