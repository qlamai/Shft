// app/group/[id]/index.tsx
// Group detail screen with Days grid (3-column, edge-to-edge, 2-pt gap) and People tab.

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Image } from 'expo-image';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { supabase } from '@/lib/supabase';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { IconButton } from '@/components/IconButton';
import { TextButton } from '@/components/TextButton';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { LiveDot } from '@/components/LiveDot';
import { InviteSheet } from '@/components/InviteSheet';
import { Sheet } from '@/components/Sheet';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Toast } from '@/components/Toast';
import { ReportSheet, ReportTarget } from '@/components/ReportSheet';
import { ModerationActionSheet, ModerationTarget } from '@/components/ModerationActionSheet';
import { Haptics } from '@/lib/haptics';

import {
  useGroup,
  useGroupMembers,
  useGroupDays,
  useInfiniteGroupDays,
  useGroupStreak,
  useYesterdayMissed,
  useHostPick,
} from '@/hooks/useGroups';
import { useGroupToday } from '@/hooks/useVlogs';
import { useGetBlocked, useBlockUser } from '@/hooks/useSocial';
import { useMyProfile } from '@/hooks/useProfile';
import { useHasPlusAccess } from '@/hooks/useSubscription';
import { ENABLE_PAYMENTS } from '@/config/features';
import { Colors, Spacing, Radii } from '@/theme';

type TabSelection = 'days' | 'people';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const TILE_GAP = 2;
const TILE_WIDTH = Math.floor((SCREEN_WIDTH - TILE_GAP * 2) / 3);
const TILE_HEIGHT = Math.floor(TILE_WIDTH * 1.35);

function formatTileDate(dateStr: string): string {
  try {
    const d = new Date(`${dateStr}T00:00:00`);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const weekday = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      timeZone: tz,
    }).format(d);
    const dayNum = d.getDate();
    return `${weekday} ${dayNum}`;
  } catch {
    return dateStr;
  }
}

function DayTileCover({
  coverSignedUrl,
  coverUrl,
  firstVideoUrl,
  videoSignedUrl,
  thumbStoragePath,
}: {
  coverSignedUrl?: string;
  coverUrl?: string;
  firstVideoUrl?: string;
  videoSignedUrl?: string;
  thumbStoragePath?: string;
}) {
  const effectiveCover = coverSignedUrl || coverUrl;
  const targetVideoUrl = firstVideoUrl || videoSignedUrl;
  const [imageUri, setImageUri] = useState<string | undefined>(effectiveCover);
  const [loadFailed, setLoadFailed] = useState(!effectiveCover);

  useEffect(() => {
    setImageUri(effectiveCover);
    setLoadFailed(!effectiveCover);
  }, [effectiveCover]);

  // If cover image is missing or fails (404), extract first frame from video & backfill to storage
  useEffect(() => {
    if (loadFailed && targetVideoUrl) {
      let isMounted = true;
      VideoThumbnails.getThumbnailAsync(targetVideoUrl, {
        time: 200,
        quality: 0.8,
      })
        .then(async (result) => {
          if (!isMounted) return;
          setImageUri(result.uri);
          setLoadFailed(false);

          if (thumbStoragePath) {
            try {
              const base64 = await LegacyFileSystem.readAsStringAsync(result.uri, {
                encoding: LegacyFileSystem.EncodingType.Base64,
              });
              const binaryString = atob(base64);
              const bytes = new Uint8Array(binaryString.length);
              for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
              }
              await supabase.storage
                .from('clips')
                .upload(thumbStoragePath, bytes.buffer, {
                  contentType: 'image/jpeg',
                  upsert: true,
                });
              console.log('[Days Grid] Backfilled missing thumbnail to storage:', thumbStoragePath);
            } catch {
              // Ignore backfill error if already present or permission error
            }
          }
        })
        .catch((err) => {
          console.warn('[DayTileCover] VideoThumbnails error:', err);
        });

      return () => {
        isMounted = false;
      };
    }
  }, [loadFailed, targetVideoUrl, thumbStoragePath]);

  if (imageUri && !loadFailed) {
    return (
      <Image
        source={{ uri: imageUri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={200}
        onError={() => {
          setLoadFailed(true);
        }}
      />
    );
  }

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: Colors.surface2 },
      ]}
    />
  );
}

export default function GroupScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';

  const { data: myProfile } = useMyProfile();
  const { hasPlus } = useHasPlusAccess(groupId);
  const { data: group, isLoading: groupLoading } = useGroup(groupId);
  const { data: members, isLoading: membersLoading } = useGroupMembers(groupId);
  const { data: streak } = useGroupStreak(groupId);
  const { data: yesterdayMissed } = useYesterdayMissed(groupId, group?.timezone);
  const { data: today } = useGroupToday(groupId);
  const hostPickMutation = useHostPick();

  const {
    data: infiniteDaysData,
    isLoading: daysLoading,
    isError: daysError,
    refetch: refetchDays,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useInfiniteGroupDays(groupId, 30);

  const rawDays = useMemo(() => {
    return infiniteDaysData?.pages?.flatMap((page) => page) ?? [];
  }, [infiniteDaysData]);

  const { data: blockedList } = useGetBlocked();
  const blockedIds = useMemo(() => (blockedList ?? []).map((b) => b.blocked_id), [blockedList]);

  // Hide days from blocked users
  const days = useMemo(() => {
    return (rawDays ?? []).filter((d) => !blockedIds.includes(d.userId));
  }, [rawDays, blockedIds]);

  const [activeTab, setActiveTab] = useState<TabSelection>('days');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const inviteSheetRef = useRef<BottomSheetModal>(null);
  const hostPickSheetRef = useRef<BottomSheetModal>(null);
  const moderationSheetRef = useRef<BottomSheetModal>(null);
  const reportSheetRef = useRef<BottomSheetModal>(null);

  const [moderationTarget, setModerationTarget] = useState<ModerationTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const blockMutation = useBlockUser();

  const handleModerationReportPress = () => {
    if (!moderationTarget) return;
    setReportTarget({
      type: moderationTarget.type,
      id: moderationTarget.id,
      reportedUserId: moderationTarget.reportedUserId,
      name: moderationTarget.userName,
    });
    reportSheetRef.current?.present();
  };

  const handleModerationBlockPress = async (target: ModerationTarget) => {
    if (!target.reportedUserId) return;
    try {
      await blockMutation.mutateAsync(target.reportedUserId);
      setToastMessage(`${target.userName ?? 'Member'} blocked.`);
    } catch {
      setToastMessage('Couldn’t block member.');
    }
  };

  const memberCount = members?.length ?? 0;
  const unfilmedCount = Math.max(1, memberCount > 1 ? memberCount - 1 : 1);
  const isOwner = members?.find((m) => m.user_id === myProfile?.id)?.role === 'owner';
  const showHostPickBanner = group?.pick_mode === 'host' && isOwner && !today;

  const handleHostSelectMember = async (targetUserId: string, targetName: string) => {
    try {
      await hostPickMutation.mutateAsync({ groupId, userId: targetUserId });
      hostPickSheetRef.current?.dismiss();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setToastMessage(`${targetName} chosen for today.`);
    } catch (err: unknown) {
      setToastMessage(err instanceof Error ? err.message : 'Could not pick member.');
    }
  };

  const handleOpenSettings = () => {
    router.push({
      pathname: '/group/[id]/settings',
      params: { id: groupId },
    });
  };

  const handleTabPress = (tab: TabSelection) => {
    void Haptics.selectionAsync().catch(() => {});
    setActiveTab(tab);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
          const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 300;
          if (isCloseToBottom && hasNextPage && !isFetchingNextPage) {
            void fetchNextPage();
          }
        }}
      >
        {/* Top Navigation Bar */}
        <View style={styles.topBar}>
          <TextButton
            label="‹ Back"
            onPress={() => router.back()}
            style={styles.backButton}
          />
          <IconButton onPress={handleOpenSettings}>
            <View style={styles.moreIconRow}>
              <View style={styles.moreDot} />
              <View style={styles.moreDot} />
              <View style={styles.moreDot} />
            </View>
          </IconButton>
        </View>

        {/* Group Header */}
        <View style={styles.header}>
          {groupLoading ? (
            <Skeleton width={180} height={34} />
          ) : (
            <AppText variant="largeTitle" style={styles.groupTitle}>
              {group?.name || 'Group'}
            </AppText>
          )}

          <AppText variant="subhead" color="secondary" style={styles.memberCount}>
            {memberCount} {memberCount === 1 ? 'member' : 'members'}
            {streak && streak.current > 0 ? ` · Day ${streak.current}` : ''}
          </AppText>

          {/* Overlapping Avatars */}
          <View style={styles.avatarRow}>
            {members &&
              members.slice(0, 5).map((m, index) => (
                <View
                  key={m.user_id}
                  style={[
                    styles.avatarOverlap,
                    index > 0 && styles.avatarShift,
                  ]}
                >
                  <Avatar
                    uri={m.profile?.avatar_url ?? undefined}
                    name={m.profile?.name ?? 'Member'}
                    size={28}
                  />
                </View>
              ))}

            {memberCount > 5 && (
              <View style={[styles.avatarOverlap, styles.avatarShift, styles.avatarMore]}>
                <AppText variant="caption" style={styles.avatarMoreText}>
                  +{memberCount - 5}
                </AppText>
              </View>
            )}
          </View>
        </View>

        {/* Streak Freeze Notice */}
        {yesterdayMissed && streak && streak.current > 0 && (
          <View style={styles.freezeBanner}>
            <AppText variant="footnote" color="secondary">
              Yesterday was missed. The streak is safe this week.
            </AppText>
          </View>
        )}

        {/* Host Pick Prompt (host mode, owner only, no pick yet today) */}
        {showHostPickBanner && (
          <View style={styles.hostPickCard}>
            <View style={styles.hostPickTextCol}>
              <AppText variant="headline">Choose who films today</AppText>
              <AppText variant="footnote" color="secondary">
                Host picks mode is on for this group.
              </AppText>
            </View>
            <PrimaryButton
              label="Choose"
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                hostPickSheetRef.current?.present();
              }}
            />
          </View>
        )}

        {/* Status Card */}
        <View style={styles.statusCard}>
          <AppText variant="subhead" style={styles.statusCardText}>
            <AppText variant="subhead" style={styles.statusCardHighlight}>
              NEXT —{' '}
            </AppText>
            {unfilmedCount === 1
              ? 'One person hasn’t filmed this round.'
              : `${unfilmedCount} people haven’t filmed this round.`}
          </AppText>
        </View>

        {/* Weekly Recap Entry Row */}
        {group && group.ai_features_enabled !== false && (
          <GroupedList style={styles.recapGroup}>
            <ListRow
              title={`This week in ${group.name}`}
              subtitle="Weekly recap"
              showChevron
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                router.push({
                  pathname: '/recap/[groupId]',
                  params: { groupId: group.id, kind: 'weekly' },
                } as never);
              }}
              isLast={new Date().getMonth() !== 11}
            />
            {new Date().getMonth() === 11 && (
              <ListRow
                title={`This year in ${group.name}`}
                subtitle="Yearly wrapped"
                showChevron
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  router.push({
                    pathname: '/recap/[groupId]',
                    params: { groupId: group.id, kind: 'yearly' },
                  } as never);
                }}
                isLast
              />
            )}
          </GroupedList>
        )}

        {/* Segmented Control: Days | People */}
        <View style={styles.segmentedControl}>
          <Pressable
            onPress={() => handleTabPress('days')}
            style={[
              styles.segmentTab,
              activeTab === 'days' && styles.segmentTabActive,
            ]}
          >
            <AppText
              variant="subhead"
              style={[
                styles.segmentTabText,
                activeTab === 'days' && styles.segmentTabTextActive,
              ]}
            >
              Days
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => handleTabPress('people')}
            style={[
              styles.segmentTab,
              activeTab === 'people' && styles.segmentTabActive,
            ]}
          >
            <AppText
              variant="subhead"
              style={[
                styles.segmentTabText,
                activeTab === 'people' && styles.segmentTabTextActive,
              ]}
            >
              People
            </AppText>
          </Pressable>
        </View>

        {/* ─── TAB CONTENT ─────────────────────────────────────────────────── */}
        {activeTab === 'days' ? (
          <View style={styles.daysTabContent}>
            {daysLoading ? (
              /* Shimmer 3-Column Skeleton Grid */
              <View style={styles.daysGrid}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.tile,
                      { width: TILE_WIDTH, height: TILE_HEIGHT },
                    ]}
                  >
                    <Skeleton width="100%" height={TILE_HEIGHT} borderRadius={0} />
                  </View>
                ))}
              </View>
            ) : daysError ? (
              <View style={styles.errorBox}>
                <AppText variant="body" color="secondary">
                  Couldn’t load.
                </AppText>
                <TextButton label="Try again" onPress={() => refetchDays()} />
              </View>
            ) : days.length === 0 ? (
              <EmptyState message="No days yet. Tomorrow at 9:00, someone is chosen." />
            ) : (
              /* 3-Column Edge-to-Edge Grid with 2-pt Gaps */
              <View style={styles.daysGrid}>
                {days.map((day) => {
                  const isTodayLive = day.status === 'waiting';
                  const isPosted = day.status === 'posted';
                  const isMissed = day.status === 'missed';
                  const isMe = day.userId === myProfile?.id;
                  const targetVlogId = day.vlogId || day.pickId;

                  if (isTodayLive) {
                    // Tile Type 1: Today Live Filming Tile (graphite tile, LiveDot "Today")
                    return (
                      <Pressable
                        key={day.pickDate || day.pickId}
                        accessibilityRole="button"
                        accessibilityLabel={`Today filming by ${day.authorName ?? 'member'}`}
                        onPress={() => {
                          if (isMe) {
                            router.push({
                              pathname: '/record/[groupId]',
                              params: { groupId },
                            });
                          } else {
                            setToastMessage(`${day.authorName ?? 'Someone'} is filming today.`);
                          }
                        }}
                        style={[
                          styles.tile,
                          styles.todayTile,
                          { width: TILE_WIDTH, height: TILE_HEIGHT },
                        ]}
                      >
                        <View style={styles.todayTileContent}>
                          <View style={styles.todayLiveRow}>
                            <LiveDot size={7} />
                            <AppText variant="caption" style={styles.todayLiveText}>
                              Today
                            </AppText>
                          </View>
                          <AppText variant="caption" color="secondary" style={styles.todayFilmingText}>
                            Filming
                          </AppText>
                        </View>
                      </Pressable>
                    );
                  }

                  if (isPosted) {
                    const isOlderThan90Days =
                      Date.now() - new Date(`${day.pickDate}T12:00:00Z`).getTime() >
                      90 * 24 * 60 * 60 * 1000;
                    const isLockedArchive = ENABLE_PAYMENTS && isOlderThan90Days && !hasPlus;

                    if (isLockedArchive) {
                      return (
                        <Pressable
                          key={day.pickDate || day.pickId}
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => {});
                            setToastMessage(
                              '90-day archive is included. Upgrade to shft+ for full-year history.',
                            );
                            router.push('/plus' as never);
                          }}
                          style={[
                            styles.tile,
                            styles.lockedTile,
                            { width: TILE_WIDTH, height: TILE_HEIGHT },
                          ]}
                        >
                          <View style={styles.lockedTileContent}>
                            <AppText variant="caption" color="secondary" style={styles.lockText}>
                              shft+
                            </AppText>
                          </View>
                          <View style={styles.tileDateBadge}>
                            <AppText variant="caption" style={styles.tileDateText}>
                              {formatTileDate(day.pickDate)}
                            </AppText>
                          </View>
                        </Pressable>
                      );
                    }

                    // Tile Type 2: Posted Day (first clip cover thumbnail + date badge)
                    return (
                      <Pressable
                        key={day.pickDate || day.pickId}
                        accessibilityRole="button"
                        accessibilityLabel={`Vlog for ${formatTileDate(day.pickDate)}`}
                        onPress={() => {
                          if (targetVlogId) {
                            router.push({
                              pathname: '/vlog/[id]',
                              params: { id: targetVlogId },
                            });
                          }
                        }}
                        style={[
                          styles.tile,
                          { width: TILE_WIDTH, height: TILE_HEIGHT },
                        ]}
                      >
                        <DayTileCover
                          coverSignedUrl={day.coverSignedUrl}
                          coverUrl={day.coverUrl}
                          firstVideoUrl={day.firstVideoUrl}
                          videoSignedUrl={day.videoSignedUrl}
                          thumbStoragePath={day.coverStoragePath}
                        />

                        {/* Date Badge: e.g. "Sun 1" */}
                        <View style={styles.tileDateBadge}>
                          <AppText variant="caption" style={styles.tileDateText}>
                            {formatTileDate(day.pickDate)}
                          </AppText>
                        </View>
                      </Pressable>
                    );
                  }

                  if (isMissed) {
                    // Tile Type 3: Missed Day (near-black tile with a grey dash)
                    return (
                      <View
                        key={day.pickDate || day.pickId}
                        style={[
                          styles.tile,
                          styles.missedTile,
                          { width: TILE_WIDTH, height: TILE_HEIGHT },
                        ]}
                      >
                        <AppText variant="headline" color="secondary" style={styles.dashText}>
                          —
                        </AppText>
                      </View>
                    );
                  }

                  return null;
                })}
              </View>
            )}

            {hasNextPage && (
              <View style={styles.loadMoreRow}>
                <TextButton
                  label={isFetchingNextPage ? 'Loading...' : 'Load older days'}
                  onPress={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                />
              </View>
            )}
          </View>
        ) : (
          <View style={styles.tabContent}>
            {membersLoading ? (
              <Skeleton width="100%" height={120} borderRadius={12} />
            ) : (
              <GroupedList>
                {members?.map((m, idx) => {
                  const isMe = m.user_id === myProfile?.id;
                  const memberName = m.profile?.name ?? 'Member';
                  return (
                    <ListRow
                      key={m.user_id}
                      left={
                        <Avatar
                          uri={m.profile?.avatar_url ?? undefined}
                          name={memberName}
                          size={36}
                        />
                      }
                      title={memberName}
                      subtitle={`@${m.profile?.username ?? 'user'}`}
                      value={m.role === 'owner' ? 'Owner' : ''}
                      showChevron={!isMe}
                      onPress={
                        !isMe
                          ? () => {
                              void Haptics.selectionAsync().catch(() => {});
                              setModerationTarget({
                                type: 'user',
                                id: m.user_id,
                                reportedUserId: m.user_id,
                                userName: memberName,
                              });
                              moderationSheetRef.current?.present();
                            }
                          : undefined
                      }
                      isLast={idx === members.length - 1}
                    />
                  );
                })}
              </GroupedList>
            )}
          </View>
        )}

        <View style={{ height: Spacing.xxxl }} />
      </ScrollView>

      {/* Host Pick Member Sheet */}
      <Sheet ref={hostPickSheetRef} snapPoints={['55%']}>
        <View style={styles.hostSheetBody}>
          <AppText variant="headline" style={styles.hostSheetTitle}>
            Choose who films today
          </AppText>
          <GroupedList style={styles.hostSheetList}>
            {(members ?? []).map((m, idx) => {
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
                  subtitle={m.profile?.username ? `@${m.profile.username}` : undefined}
                  showChevron
                  onPress={() => {
                    void handleHostSelectMember(m.user_id, name);
                  }}
                  isLast={idx === (members?.length ?? 0) - 1}
                />
              );
            })}
          </GroupedList>
        </View>
      </Sheet>

      {/* Invite Sheet */}
      {group && (
        <InviteSheet
          ref={inviteSheetRef}
          groupName={group.name}
          inviteCode={group.invite_code}
        />
      )}

      {/* ─── MODERATION ACTION SHEET ───────────────────────────────────────── */}
      <ModerationActionSheet
        ref={moderationSheetRef}
        target={moderationTarget}
        onReportPress={handleModerationReportPress}
        onBlockPress={handleModerationBlockPress}
      />

      {/* ─── REPORT SHEET ─────────────────────────────────────────────────── */}
      <ReportSheet
        ref={reportSheetRef}
        target={reportTarget}
        onSuccess={(msg) => setToastMessage(msg)}
        onError={(err) => setToastMessage(err)}
      />

      {toastMessage ? (
        <Toast
          message={toastMessage}
          visible={!!toastMessage}
          onHide={() => setToastMessage(null)}
        />
      ) : null}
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
    justifyContent: 'space-between',
    paddingVertical: Spacing.s,
  },
  backButton: {
    paddingHorizontal: 0,
    paddingVertical: Spacing.s,
  },
  moreIconRow: {
    flexDirection: 'row',
    gap: 3,
    alignItems: 'center',
    padding: Spacing.xs,
  },
  moreDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.textPrimary,
  },
  header: {
    gap: Spacing.xs,
  },
  groupTitle: {
    letterSpacing: -0.8,
  },
  memberCount: {
    marginBottom: Spacing.xs,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Spacing.xs,
  },
  avatarOverlap: {
    borderWidth: 1.5,
    borderColor: Colors.black,
    borderRadius: 14,
    overflow: 'hidden',
  },
  avatarShift: {
    marginLeft: -8,
  },
  avatarMore: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarMoreText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  statusCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    padding: Spacing.l,
  },
  statusCardText: {
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  statusCardHighlight: {
    fontWeight: '700',
    color: Colors.textPrimary,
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
  segmentTabText: {
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  segmentTabTextActive: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  daysTabContent: {
    paddingTop: Spacing.xs,
  },
  tabContent: {
    paddingTop: Spacing.xs,
  },
  // ─── Edge-to-edge 3-column Grid (2-pt gap) ──────────────────────────────────
  daysGrid: {
    marginHorizontal: -Spacing.xl,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TILE_GAP,
  },
  tile: {
    backgroundColor: Colors.surface1,
    overflow: 'hidden',
    position: 'relative',
  },
  todayTile: {
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayTileContent: {
    alignItems: 'center',
    gap: 4,
  },
  todayLiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  todayLiveText: {
    color: Colors.textPrimary,
    fontWeight: '600',
    fontSize: 12,
  },
  todayFilmingText: {
    fontSize: 11,
  },
  tileDateBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tileDateText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  missedTile: {
    backgroundColor: '#161618',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedTile: {
    backgroundColor: '#161618',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  lockedTileContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockText: {
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  dashText: {
    color: Colors.textSecondary,
    fontSize: 18,
  },
  errorBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.s,
  },
  freezeBanner: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.button,
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.s,
  },
  hostPickCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    padding: Spacing.l,
    gap: Spacing.m,
  },
  hostPickTextCol: {
    gap: Spacing.xs,
  },
  hostSheetBody: {
    gap: Spacing.m,
  },
  hostSheetTitle: {
    paddingTop: Spacing.xs,
  },
  hostSheetList: {
    marginHorizontal: 0,
  },
  recapGroup: {
    marginHorizontal: 0,
  },
  loadMoreRow: {
    paddingVertical: Spacing.l,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
