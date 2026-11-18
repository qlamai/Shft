import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TextInput,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { HeroCard } from '@/components/HeroCard';
import { LiveDot } from '@/components/LiveDot';
import { UnwatchedDot } from '@/components/UnwatchedDot';
import { SegmentedProgress } from '@/components/SegmentedProgress';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Sheet } from '@/components/Sheet';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { InviteSheet } from '@/components/InviteSheet';
import { Skeleton } from '@/components/Skeleton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { ENABLE_PAYMENTS } from '@/config/features';

import { useQuery } from '@tanstack/react-query';
import { useMyProfile } from '@/hooks/useProfile';
import {
  useMyGroups,
  useCreateGroup,
  useGroupMembers,
  useGroupLatestVlogStatus,
  useHostPick,
} from '@/hooks/useGroups';
import { useGroupToday } from '@/hooks/useVlogs';
import { useGetBlocked } from '@/hooks/useSocial';
import { useSubscription } from '@/hooks/useSubscription';
import { getGroupToday, getOnThisDay, type Group } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useAppStore } from '@/store/useAppStore';
import { useTranslation } from '@/lib/i18n';
import { prefetchVideo } from '@/lib/videoCache';
import { updateWidgetData } from '@/lib/widgetBridge';
import { Colors, Spacing, Radii } from '@/theme';

const MUTED_COLORS = [
  '#FF7A2F', // Amber / Orange
  '#32ADE6', // Teal / Blue
  '#30D158', // Green
  '#AF52DE', // Purple
  '#FF375F', // Rose
  '#FF9F0A', // Gold
  '#5E5CE6', // Indigo
  '#A2845E', // Warm Ochre
];

// ─── Individual Live Pick Hero Card for a Group ──────────────────────────────

const GroupLiveHero = React.memo(function GroupLiveHero({
  group,
  currentUserId,
  blockedUserIds,
  onPressFilm,
  onPressCard,
  onHostPicked,
  onHostPickError,
}: {
  group: Group;
  currentUserId: string;
  blockedUserIds?: Set<string>;
  onPressFilm: () => void;
  onPressCard: () => void;
  onHostPicked: (memberName: string) => void;
  onHostPickError: (msg: string) => void;
}) {
  const { data: today } = useGroupToday(group.id);
  const { data: members } = useGroupMembers(group.id);
  const hostPickMutation = useHostPick();
  const hostSheetRef = useRef<BottomSheetModal>(null);

  const isOwner = members?.find((m) => m.user_id === currentUserId)?.role === 'owner';

  // Host picks mode: owner can choose today's filmmaker directly from Today screen
  if (!today && group.pick_mode === 'host' && isOwner && members && members.length > 0) {
    return (
      <>
        <View style={styles.hostCard}>
          <View style={styles.hostCardText}>
            <AppText variant="caption" color="secondary">
              {group.name.toUpperCase()}
            </AppText>
            <AppText variant="headline">Choose who films today</AppText>
          </View>
          <PrimaryButton
            label="Choose"
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              hostSheetRef.current?.present();
            }}
          />
        </View>
        <Sheet ref={hostSheetRef} snapPoints={['55%']}>
          <View style={styles.hostSheetBody}>
            <AppText variant="headline">Choose who films today in {group.name}</AppText>
            <GroupedList style={styles.hostSheetList}>
              {members.map((m, idx) => {
                const name = m.profile?.name ?? 'Member';
                return (
                  <ListRow
                    key={m.user_id}
                    left={
                      <Avatar
                        uri={m.profile?.avatar_url ?? undefined}
                        name={name}
                        size={32}
                      />
                    }
                    title={name}
                    showChevron
                    onPress={async () => {
                      try {
                        await hostPickMutation.mutateAsync({
                          groupId: group.id,
                          userId: m.user_id,
                        });
                        hostSheetRef.current?.dismiss();
                        void Haptics.notificationAsync(
                          Haptics.NotificationFeedbackType.Success,
                        ).catch(() => {});
                        onHostPicked(name);
                      } catch (err: unknown) {
                        onHostPickError(
                          err instanceof Error ? err.message : 'Could not pick member.',
                        );
                      }
                    }}
                    isLast={idx === members.length - 1}
                  />
                );
              })}
            </GroupedList>
          </View>
        </Sheet>
      </>
    );
  }

  // Only render if a pick exists for today and it's waiting/filming
  if (!today || today.status === 'missed' || today.status === 'posted' || today.status === 'skipped') {
    return null;
  }

  // Filter out if the filmmaker is blocked
  if (blockedUserIds && blockedUserIds.has(today.picked_user)) {
    return null;
  }

  const isMe = today.picked_user === currentUserId;
  const pickedMember = members?.find((m) => m.user_id === today.picked_user);
  const pickedName = pickedMember?.profile?.name ?? (isMe ? 'You' : 'Member');
  const pickedAvatar = pickedMember?.profile?.avatar_url ?? null;

  // Calculate hours left
  let hoursLeft = 0;
  if (today.deadline) {
    const diffMs = new Date(today.deadline).getTime() - Date.now();
    hoursLeft = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60)));
  }

  const title = isMe ? 'Today, it’s you.' : `${pickedName} is filming.`;
  const footnote = `${today.clip_count} moments · ${hoursLeft} h left`;

  return (
    <View style={styles.heroWrapper}>
      <HeroCard
        imageUri={pickedAvatar}
        overline={group.name}
        title={title}
        footnote={footnote}
        onPress={isMe ? undefined : onPressCard}
      >
        {/* Top "Live" Badge */}
        <View style={styles.liveChip}>
          <LiveDot />
          <AppText variant="caption" style={styles.liveChipText}>
            LIVE
          </AppText>
        </View>

        {/* Progress line */}
        <View style={styles.progressContainer}>
          <SegmentedProgress total={group.max_clips ?? 10} filled={today.clip_count} />
        </View>

        {/* Film button if it's my pick */}
        {isMe && (
          <View style={styles.filmButtonContainer}>
            <PrimaryButton label="Film" onPress={onPressFilm} />
          </View>
        )}
      </HeroCard>
    </View>
  );
});

// ─── Individual Group Row with Live Unwatched Status ─────────────────────────

const GroupRowItem = React.memo(function GroupRowItem({
  group,
  onPressGroup,
  onPressVlog,
}: {
  group: Group;
  onPressGroup: () => void;
  onPressVlog: (vlogId: string) => void;
}) {
  const { t } = useTranslation();
  const { data: status } = useGroupLatestVlogStatus(group.id);

  let subtitle = 'Next pick at 9:00';
  let hasUnwatched = false;

  if (status?.vlogId) {
    const mins = Math.floor(status.totalDurationSec / 60);
    const secs = status.totalDurationSec % 60;
    const durStr = `${mins}:${String(secs).padStart(2, '0')}`;

    if (status.hasWatched) {
      subtitle = t('today_author_day_watched', { name: status.authorName ?? '' });
    } else {
      subtitle = `${status.authorName}’s day · ${durStr}`;
      hasUnwatched = true;
    }
  }

  // Pre-fetch first clip/stitched vlog of unwatched groups
  useEffect(() => {
    if (status?.firstVideoSignedUrl && hasUnwatched) {
      void prefetchVideo(status.firstVideoSignedUrl);
    }
  }, [status?.firstVideoSignedUrl, hasUnwatched]);

  const handlePress = () => {
    if (hasUnwatched && status?.vlogId) {
      onPressVlog(status.vlogId);
    } else {
      onPressGroup();
    }
  };

  return (
    <ListRow
      left={
        <Avatar
          uri={status?.coverSignedUrl ?? undefined}
          name={group.name}
          backgroundColor={group.color}
          size={36}
        />
      }
      title={group.name}
      subtitle={subtitle}
      showChevron
      right={hasUnwatched ? <UnwatchedDot /> : null}
      onPress={handlePress}
    />
  );
});

// ─── Posted Vlog Hero Card for Today ──────────────────────────────────────────

const GroupPostedHero = React.memo(function GroupPostedHero({
  group,
  currentUserId,
  blockedUserIds,
  onPressVlog,
}: {
  group: Group;
  currentUserId: string;
  blockedUserIds?: Set<string>;
  onPressVlog: (vlogId: string) => void;
}) {
  const { data: today } = useGroupToday(group.id);
  const { data: status } = useGroupLatestVlogStatus(group.id);
  const { data: members } = useGroupMembers(group.id);

  // Pre-fetch stitched video for instant playback
  useEffect(() => {
    if (status?.firstVideoSignedUrl) {
      void prefetchVideo(status.firstVideoSignedUrl);
    }
  }, [status?.firstVideoSignedUrl]);

  // Render when today's vlog is posted and not yet watched
  if (!today || today.status !== 'posted' || !status?.vlogId || status.hasWatched) {
    return null;
  }

  // Filter out if the filmmaker is blocked
  if (blockedUserIds && blockedUserIds.has(today.picked_user)) {
    return null;
  }

  const isMe = today.picked_user === currentUserId;
  const pickedMember = members?.find((m) => m.user_id === today.picked_user);
  const pickedName = pickedMember?.profile?.name ?? status.authorName ?? (isMe ? 'You' : 'Member');

  const mins = Math.floor(status.totalDurationSec / 60);
  const secs = status.totalDurationSec % 60;
  const durationText = `${mins}:${String(secs).padStart(2, '0')}`;
  const momentsText = `${today.clip_count} ${today.clip_count === 1 ? 'moment' : 'moments'}`;

  const title = isMe ? 'Your day is posted.' : `${pickedName}’s day is ready.`;
  const footnote = `${momentsText} · ${durationText}`;

  return (
    <View style={styles.heroWrapper}>
      <HeroCard
        imageUri={status.coverSignedUrl}
        overline={group.name}
        title={title}
        footnote={footnote}
        onPress={() => onPressVlog(status.vlogId!)}
      >
        <View style={styles.liveChip}>
          <LiveDot />
          <AppText variant="caption" style={styles.liveChipText}>
            TODAY
          </AppText>
        </View>
      </HeroCard>
    </View>
  );
});

// ─── Today Screen ────────────────────────────────────────────────────────────

export default function TodayScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();

  const { data: myProfile } = useMyProfile();
  const {
    data: groups,
    isLoading: groupsLoading,
    refetch: refetchGroups,
  } = useMyGroups();
  const createGroupMutation = useCreateGroup();
  const { isPlus } = useSubscription();

  const [refreshing, setRefreshing] = useState(false);

  const { data: blockedList } = useGetBlocked();
  const blockedUserIds = useMemo(() => {
    return new Set((blockedList ?? []).map((b) => b.blocked_id));
  }, [blockedList]);

  // Sync today's widget data with real pick status
  useEffect(() => {
    let isMounted = true;
    async function syncWidget() {
      if (!groups || groups.length === 0) {
        void updateWidgetData({
          groupId: '',
          groupName: 'shft',
          status: 'none',
          statusText: t('today_no_groups'),
          authorName: '',
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      const primary = groups[0];
      try {
        const today = await getGroupToday(primary.id);
        if (!isMounted) return;

        if (!today) {
          void updateWidgetData({
            groupId: primary.id,
            groupName: primary.name,
            status: 'none',
            statusText: `${primary.name}: No pick today`,
            authorName: '',
            updatedAt: new Date().toISOString(),
          });
          return;
        }

        const isMe = today.picked_user === myProfile?.id;
        const authorName = isMe ? 'You' : (myProfile?.name ?? 'Member');
        const clipsCount = today.clip_count ?? 0;

        let status: 'filming' | 'filmed' | 'waiting' | 'missed' | 'none' = 'waiting';
        let statusText = `${authorName}'s turn`;

        if (today.status === 'posted' || today.status === 'filmed') {
          status = 'filmed';
          statusText = `${authorName} posted`;
        } else if (today.status === 'waiting') {
          if (clipsCount > 0) {
            status = 'filming';
            statusText = `${authorName} is filming (${clipsCount}/10)`;
          } else {
            status = 'waiting';
            statusText = isMe ? "It's your turn today" : `Waiting for ${authorName}`;
          }
        } else if (today.status === 'missed') {
          status = 'missed';
          statusText = `${authorName} missed`;
        }

        void updateWidgetData({
          groupId: primary.id,
          groupName: primary.name,
          status,
          statusText,
          authorName,
          authorAvatarUrl: isMe ? myProfile?.avatar_url : null,
          deadline: today.deadline,
          updatedAt: new Date().toISOString(),
        });
      } catch {
        if (!isMounted) return;
        void updateWidgetData({
          groupId: primary.id,
          groupName: primary.name,
          status: 'waiting',
          statusText: `${primary.name}: ${t('today_title')}`,
          authorName: myProfile?.name ?? 'Member',
          updatedAt: new Date().toISOString(),
        });
      }
    }

    void syncWidget();
    return () => {
      isMounted = false;
    };
  }, [groups, myProfile, t]);

  // Unseen reveal auto-open
  const isPickSeen = useAppStore((state) => state.isPickSeen);
  const hasAutoOpenedRef = useRef(false);

  useEffect(() => {
    if (hasAutoOpenedRef.current || !groups || groups.length === 0) return;

    let isMounted = true;
    const checkUnseenPicks = async () => {
      for (const g of groups) {
        try {
          const today = await getGroupToday(g.id);
          if (
            isMounted &&
            today?.pick_id &&
            today.status === 'waiting' &&
            !isPickSeen(today.pick_id) &&
            (!today.picked_user || !blockedUserIds.has(today.picked_user))
          ) {
            hasAutoOpenedRef.current = true;
            router.push({
              pathname: '/reveal/[pickId]',
              params: { pickId: today.pick_id },
            });
            break;
          }
        } catch {
          // Ignore individual group error
        }
      }
    };

    void checkUnseenPicks();

    return () => {
      isMounted = false;
    };
  }, [groups, isPickSeen, blockedUserIds, router]);

  // Sheets
  const createSheetRef = useRef<BottomSheetModal>(null);
  const inviteSheetRef = useRef<BottomSheetModal>(null);

  // Create Group Form State
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedColor, setSelectedColor] = useState(MUTED_COLORS[0]);
  const [createdGroup, setCreatedGroup] = useState<Group | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const formattedDate = useMemo(() => {
    const locale = language === 'hi' ? 'hi-IN' : 'en-US';
    return new Date()
      .toLocaleDateString(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
      .toUpperCase();
  }, [language]);

  const { data: onThisDayEntries, refetch: refetchOnThisDay } = useQuery({
    queryKey: ['on-this-day'],
    queryFn: getOnThisDay,
    staleTime: 60 * 60 * 1000,
  });

  const filteredOnThisDay = useMemo(() => {
    return (onThisDayEntries ?? []).filter(
      (entry) => !entry.posterUserId || !blockedUserIds.has(entry.posterUserId),
    );
  }, [onThisDayEntries, blockedUserIds]);

  const handleRefresh = async () => {
    setRefreshing(true);
    hasAutoOpenedRef.current = false;
    await Promise.all([refetchGroups(), refetchOnThisDay()]);
    setRefreshing(false);
  };

  const handleOpenCreateSheet = () => {
    void Haptics.selectionAsync().catch(() => {});
    if (ENABLE_PAYMENTS && groups && groups.length >= 3 && !isPlus) {
      setToastMessage('Free accounts include up to 3 groups.');
      router.push('/plus' as never);
      return;
    }
    setNewGroupName('');
    setSelectedColor(MUTED_COLORS[0]);
    createSheetRef.current?.present();
  };

  const handleCreateGroup = async () => {
    const trimmed = newGroupName.trim();
    if (!trimmed) return;

    if (ENABLE_PAYMENTS && groups && groups.length >= 3 && !isPlus) {
      setToastMessage('Free accounts include up to 3 groups.');
      router.push('/plus' as never);
      return;
    }

    try {
      const group = await createGroupMutation.mutateAsync({
        name: trimmed,
        color: selectedColor,
      });

      void track('group_created', { groupId: group.id });

      createSheetRef.current?.dismiss();
      setCreatedGroup(group);

      // Open invite sheet automatically
      setTimeout(() => {
        inviteSheetRef.current?.present();
      }, 350);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Couldn’t create group.';
      setToastMessage(msg);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={Colors.textSecondary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <AppText variant="caption" color="secondary" style={styles.dateText}>
              {formattedDate}
            </AppText>
            <AppText variant="largeTitle" style={styles.title}>
              {t('today_title')}
            </AppText>
          </View>
          <Pressable
            onPress={() => router.push('/(tabs)/profile')}
            accessibilityLabel="Open profile"
          >
            <Avatar
              uri={myProfile?.avatar_url ?? undefined}
              name={myProfile?.name ?? 'You'}
              size={36}
            />
          </Pressable>
        </View>

        {/* Live Pick Hero Cards & Today Posted Hero Cards */}
        {groups && groups.length > 0 && myProfile && (
          <View style={styles.liveSection}>
            {groups.map((group) => (
              <React.Fragment key={group.id}>
                <GroupLiveHero
                  group={group}
                  currentUserId={myProfile.id}
                  blockedUserIds={blockedUserIds}
                  onPressFilm={() => router.push({ pathname: '/record/[groupId]', params: { groupId: group.id } })}
                  onPressCard={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
                  onHostPicked={(name) => setToastMessage(`${name} chosen for today.`)}
                  onHostPickError={(msg) => setToastMessage(msg)}
                />
                <GroupPostedHero
                  group={group}
                  currentUserId={myProfile.id}
                  blockedUserIds={blockedUserIds}
                  onPressVlog={(vlogId) =>
                    router.push({
                      pathname: '/vlog/[id]',
                      params: { id: vlogId },
                    })
                  }
                />
              </React.Fragment>
            ))}
          </View>
        )}

        {/* Groups Inset List */}
        {groupsLoading ? (
          <View style={styles.loadingContainer}>
            <Skeleton width="100%" height={120} borderRadius={12} />
          </View>
        ) : groups && groups.length > 0 ? (
          <GroupedList header={t('today_groups_header')}>
            {groups.map((group) => (
              <GroupRowItem
                key={group.id}
                group={group}
                onPressGroup={() =>
                  router.push({
                    pathname: '/group/[id]',
                    params: { id: group.id },
                  })
                }
                onPressVlog={(vlogId) =>
                  router.push({
                    pathname: '/vlog/[id]',
                    params: { id: vlogId },
                  })
                }
              />
            ))}
            <ListRow
              title={t('today_new_group')}
              showChevron
              onPress={handleOpenCreateSheet}
            />
            <ListRow
              title={t('today_join_with_code')}
              showChevron
              isLast
              onPress={() => router.push({ pathname: '/join/[code]', params: { code: 'CODE' } })}
            />
          </GroupedList>
        ) : (
          /* Empty State: No groups yet */
          <View style={styles.emptyCard}>
            <AppText variant="body" color="secondary" style={styles.emptyText}>
              {t('today_no_groups_desc')}
            </AppText>
            <View style={styles.emptyActions}>
              <PrimaryButton
                label={t('today_new_group')}
                onPress={handleOpenCreateSheet}
              />
              <TextButton
                label={t('today_join_with_code')}
                onPress={() => router.push({ pathname: '/join/[code]', params: { code: 'CODE' } })}
              />
            </View>
          </View>
        )}

        {/* Recaps (Weekly & December Yearly Wrapped) */}
        {groups &&
          groups.some((g) => g.ai_features_enabled !== false) && (
            <GroupedList header={t('today_recaps_header')}>
              {groups
                .filter((g) => g.ai_features_enabled !== false)
                .map((g, idx, arr) => {
                  const isDecember = new Date().getMonth() === 11;
                  const isLastGroup = idx === arr.length - 1;
                  return (
                    <React.Fragment key={`recap-${g.id}`}>
                      <ListRow
                        title={t('today_this_week_in', { group: g.name })}
                        showChevron
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          router.push({
                            pathname: '/recap/[groupId]',
                            params: { groupId: g.id, kind: 'weekly' },
                          } as never);
                        }}
                        isLast={isLastGroup && !isDecember}
                      />
                      {isDecember && (
                        <ListRow
                          title={`This year in ${g.name}`}
                          showChevron
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => {});
                            router.push({
                              pathname: '/recap/[groupId]',
                              params: { groupId: g.id, kind: 'yearly' },
                            } as never);
                          }}
                          isLast={isLastGroup}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
            </GroupedList>
          )}

        {/* On This Day */}
        {filteredOnThisDay && filteredOnThisDay.length > 0 && (
          <GroupedList header={t('today_on_this_day_header')}>
            {filteredOnThisDay.map((entry, idx) => {
              const labelPrefix =
                entry.label === 'week'
                  ? t('today_one_week_ago')
                  : entry.label === 'month'
                    ? 'One month ago today'
                    : t('today_one_year_ago');
              return (
                <ListRow
                  key={entry.vlogId}
                  title={`${labelPrefix} · ${entry.posterName}`}
                  subtitle={entry.groupName}
                  showChevron
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    router.push({
                      pathname: '/vlog/[id]',
                      params: { id: entry.vlogId },
                    });
                  }}
                  isLast={idx === filteredOnThisDay.length - 1}
                />
              );
            })}
          </GroupedList>
        )}

        <View style={{ height: Spacing.xxxl }} />
      </ScrollView>

      {/* ── Create Group Frosted Sheet ─────────────────────────────────────── */}
      <Sheet ref={createSheetRef} snapPoints={['60%']}>
        <View style={styles.sheetContainer}>
          <View style={styles.sheetHeader}>
            <AppText variant="headline">New Group</AppText>
            <AppText variant="subhead" color="secondary">
              Friend groups are capped at 10 members.
            </AppText>
          </View>

          {/* Group Avatar Preview */}
          <View style={styles.avatarPreviewSection}>
            <Avatar
              name={newGroupName.trim() || 'G'}
              backgroundColor={selectedColor}
              size={56}
            />
          </View>

          {/* Group Name Field */}
          <View style={styles.inputContainer}>
            <TextInput
              style={styles.nameInput}
              value={newGroupName}
              onChangeText={setNewGroupName}
              maxLength={30}
              placeholder="Group name"
              placeholderTextColor={Colors.textSecondary}
              autoFocus
              returnKeyType="done"
            />
          </View>

          {/* 8 Muted Color Swatches */}
          <View style={styles.colorsSection}>
            <AppText variant="caption" color="secondary">
              COLOUR
            </AppText>
            <View style={styles.colorSwatches}>
              {MUTED_COLORS.map((col) => {
                const isSelected = selectedColor === col;
                return (
                  <Pressable
                    key={col}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setSelectedColor(col);
                    }}
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: col },
                      isSelected && styles.colorSwatchSelected,
                    ]}
                  />
                );
              })}
            </View>
          </View>

          {/* Submit Button */}
          <View style={styles.sheetFooter}>
            <PrimaryButton
              label="Create Group"
              loading={createGroupMutation.isPending}
              disabled={!newGroupName.trim() || createGroupMutation.isPending}
              onPress={handleCreateGroup}
            />
          </View>
        </View>
      </Sheet>

      {/* ── Invite Sheet ──────────────────────────────────────────────────── */}
      {createdGroup && (
        <InviteSheet
          ref={inviteSheetRef}
          groupName={createdGroup.name}
          inviteCode={createdGroup.invite_code}
        />
      )}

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
    paddingTop: Spacing.m,
    paddingBottom: 100,
    gap: Spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingBottom: Spacing.s,
  },
  headerLeft: {
    gap: 2,
  },
  dateText: {
    letterSpacing: 0.8,
  },
  title: {
    letterSpacing: -0.8,
  },
  liveSection: {
    gap: Spacing.l,
  },
  heroWrapper: {
    position: 'relative',
  },
  liveChip: {
    position: 'absolute',
    top: Spacing.m,
    left: Spacing.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: Spacing.s,
    paddingVertical: 4,
    borderRadius: 12,
  },
  liveChipText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: Colors.textPrimary,
  },
  progressContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  filmButtonContainer: {
    position: 'absolute',
    bottom: Spacing.m,
    right: Spacing.m,
    width: 88,
  },
  loadingContainer: {
    marginTop: Spacing.m,
  },
  emptyCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.l,
    marginTop: Spacing.l,
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 22,
  },
  emptyActions: {
    width: '100%',
    alignItems: 'center',
    gap: Spacing.s,
  },
  sheetContainer: {
    gap: Spacing.xl,
    paddingTop: Spacing.s,
  },
  sheetHeader: {
    gap: Spacing.xs,
  },
  avatarPreviewSection: {
    alignItems: 'center',
  },
  inputContainer: {
    backgroundColor: Colors.surface1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
  },
  nameInput: {
    height: 50,
    paddingHorizontal: Spacing.l,
    fontSize: 17,
    color: Colors.textPrimary,
  },
  colorsSection: {
    gap: Spacing.s,
  },
  colorSwatches: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
  },
  colorSwatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  colorSwatchSelected: {
    borderWidth: 2,
    borderColor: Colors.textPrimary,
    transform: [{ scale: 1.15 }],
  },
  sheetFooter: {
    paddingTop: Spacing.s,
  },
  hostCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    padding: Spacing.l,
    gap: Spacing.m,
  },
  hostCardText: {
    gap: Spacing.xs,
  },
  hostSheetBody: {
    gap: Spacing.m,
    paddingTop: Spacing.xs,
  },
  hostSheetList: {
    marginHorizontal: 0,
  },
});
