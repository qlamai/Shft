import React, { useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { IconButton } from '@/components/IconButton';
import { TextButton } from '@/components/TextButton';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { InviteSheet } from '@/components/InviteSheet';
import { Haptics } from '@/lib/haptics';

import { useGroup, useGroupMembers } from '@/hooks/useGroups';
import { Colors, Spacing, Radii } from '@/theme';

type TabSelection = 'days' | 'people';

export default function GroupScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';

  const { data: group, isLoading: groupLoading } = useGroup(groupId);
  const { data: members, isLoading: membersLoading } = useGroupMembers(groupId);

  const [activeTab, setActiveTab] = useState<TabSelection>('days');
  const inviteSheetRef = useRef<BottomSheetModal>(null);

  const memberCount = members?.length ?? 0;
  const unfilmedCount = Math.max(1, memberCount > 1 ? memberCount - 1 : 1);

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
      >
        {/* Top Navigation Bar */}
        <View style={styles.topBar}>
          <TextButton
            label="‹ Back"
            onPress={() => router.back()}
            style={styles.backButton}
          />
          <IconButton
            onPress={handleOpenSettings}
          >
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

        {/* Tab Content */}
        {activeTab === 'days' ? (
          <View style={styles.tabContent}>
            <EmptyState message="No days yet. Tomorrow at 9:00, someone is chosen." />
          </View>
        ) : (
          <View style={styles.tabContent}>
            {membersLoading ? (
              <Skeleton width="100%" height={120} borderRadius={12} />
            ) : (
              <GroupedList>
                {members?.map((m, idx) => (
                  <ListRow
                    key={m.user_id}
                    left={
                      <Avatar
                        uri={m.profile?.avatar_url ?? undefined}
                        name={m.profile?.name ?? 'Member'}
                        size={36}
                      />
                    }
                    title={m.profile?.name ?? 'Member'}
                    subtitle={`@${m.profile?.username ?? 'user'}`}
                    value={m.role === 'owner' ? 'Owner' : ''}
                    isLast={idx === members.length - 1}
                  />
                ))}
              </GroupedList>
            )}
          </View>
        )}

        <View style={{ height: Spacing.xxxl }} />
      </ScrollView>

      {/* Invite Sheet */}
      {group && (
        <InviteSheet
          ref={inviteSheetRef}
          groupName={group.name}
          inviteCode={group.invite_code}
        />
      )}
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
  tabContent: {
    paddingTop: Spacing.xs,
  },
});
