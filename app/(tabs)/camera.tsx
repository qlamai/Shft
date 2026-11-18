import React, { useRef, useCallback, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useQuery } from '@tanstack/react-query';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Sheet } from '@/components/Sheet';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Avatar } from '@/components/Avatar';

import { useMyProfile } from '@/hooks/useProfile';
import { useMyGroups } from '@/hooks/useGroups';
import { getGroupToday, type Group } from '@/lib/api';
import { useTranslation } from '@/lib/i18n';
import { Colors, Spacing } from '@/theme';

// ─── Camera Outline Icon (Steve Jobs standard thin line) ──────────────────────

function CameraOutlineIcon() {
  return (
    <View style={iconStyles.container}>
      <View style={iconStyles.cameraBody}>
        <View style={iconStyles.cameraLens} />
      </View>
      <View style={iconStyles.cameraBump} />
    </View>
  );
}

const iconStyles = StyleSheet.create({
  container: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.m,
  },
  cameraBody: {
    width: 40,
    height: 30,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: Colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraLens: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.textSecondary,
  },
  cameraBump: {
    position: 'absolute',
    top: 5,
    right: 10,
    width: 6,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.textSecondary,
  },
});

// ─── Camera Tab Screen ────────────────────────────────────────────────────────

export default function CameraScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { data: myProfile, isLoading: profileLoading } = useMyProfile();
  const {
    data: groups,
    isLoading: groupsLoading,
    refetch: refetchGroups,
  } = useMyGroups();

  const [refreshing, setRefreshing] = useState(false);
  const sheetRef = useRef<BottomSheetModal>(null);
  const hasNavigatedRef = useRef(false);
  const hasPromptedSheetRef = useRef(false);

  // Group IDs serialized for query key stability
  const groupIds = groups?.map((g) => g.id).join(',') ?? '';

  const {
    data: eligibleGroups,
    isLoading: picksLoading,
    refetch: refetchPicks,
  } = useQuery({
    queryKey: ['camera-eligible-groups', myProfile?.id, groupIds],
    queryFn: async () => {
      if (!myProfile?.id || !groups || groups.length === 0) return [];
      const eligible: Group[] = [];
      await Promise.all(
        groups.map(async (group) => {
          try {
            const today = await getGroupToday(group.id);
            if (
              today &&
              today.picked_user === myProfile.id &&
              today.status === 'waiting'
            ) {
              eligible.push(group);
            }
          } catch {
            // Ignore group error
          }
        }),
      );
      // Keep order matching user's groups list
      return groups.filter((g) => eligible.some((e) => e.id === g.id));
    },
    enabled: !!myProfile?.id && !!groups,
    refetchInterval: 30_000,
  });

  const isLoading = profileLoading || groupsLoading || picksLoading;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    hasNavigatedRef.current = false;
    hasPromptedSheetRef.current = false;
    try {
      await Promise.all([refetchGroups(), refetchPicks()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetchGroups, refetchPicks]);

  // Focus effect:
  // 1) If exactly 1 group: jump straight to app/record/[groupId]
  // 2) If multiple: open sheet (only once per visit so returning does not re-open sheet)
  useFocusEffect(
    useCallback(() => {
      if (!eligibleGroups) return;

      if (eligibleGroups.length === 1 && !hasNavigatedRef.current) {
        hasNavigatedRef.current = true;
        router.push({
          pathname: '/record/[groupId]',
          params: { groupId: eligibleGroups[0].id },
        });
      } else if (eligibleGroups.length > 1 && !hasPromptedSheetRef.current) {
        hasPromptedSheetRef.current = true;
        sheetRef.current?.present();
      }
    }, [eligibleGroups, router])
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.textSecondary}
          />
        }
      >
        {isLoading && !refreshing ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={Colors.textSecondary} />
          </View>
        ) : !eligibleGroups || eligibleGroups.length === 0 ? (
          /* State 1: 0 groups -> calm black screen, one line */
          <View style={styles.centerBox}>
            <CameraOutlineIcon />
            <AppText variant="body" color="secondary" style={styles.emptyText}>
              {t('camera_not_your_day')}
            </AppText>
          </View>
        ) : eligibleGroups.length === 1 ? (
          /* State 2: 1 group -> ready state if returned from camera */
          <View style={styles.centerBox}>
            <CameraOutlineIcon />
            <AppText variant="caption" color="secondary" style={styles.overline}>
              {eligibleGroups[0].name.toUpperCase()}
            </AppText>
            <AppText variant="largeTitle" style={styles.title}>
              Today, it’s you.
            </AppText>
            <AppText variant="footnote" color="secondary" style={styles.subtitle}>
              Film up to 10 moments before 11:59 PM.
            </AppText>
            <PrimaryButton
              label="Film"
              onPress={() => {
                router.push({
                  pathname: '/record/[groupId]',
                  params: { groupId: eligibleGroups[0].id },
                });
              }}
              style={styles.actionButton}
            />
          </View>
        ) : (
          /* State 3: Multiple groups -> prompt to pick group */
          <View style={styles.centerBox}>
            <CameraOutlineIcon />
            <AppText variant="largeTitle" style={styles.title}>
              Film Your Day
            </AppText>
            <AppText variant="body" color="secondary" style={styles.subtitle}>
              You are today’s pick in {eligibleGroups.length} groups.
            </AppText>
            <PrimaryButton
              label="Choose Group"
              onPress={() => sheetRef.current?.present()}
              style={styles.actionButton}
            />
          </View>
        )}
      </ScrollView>

      {/* Sheet to pick group when multiple groups have user picked */}
      <Sheet ref={sheetRef} snapPoints={['45%']}>
        <View style={styles.sheetHeader}>
          <AppText variant="title2">Choose Group</AppText>
          <AppText
            variant="footnote"
            color="secondary"
            style={styles.sheetSubtitle}
          >
            Which group are you filming for?
          </AppText>
        </View>

        <GroupedList style={styles.sheetList}>
          {(eligibleGroups ?? []).map((group, index) => (
            <ListRow
              key={group.id}
              title={group.name}
              subtitle="Today’s pick"
              showChevron
              isLast={index === (eligibleGroups?.length ?? 0) - 1}
              left={
                <Avatar
                  name={group.name}
                  size={36}
                  backgroundColor={group.color}
                />
              }
              onPress={() => {
                sheetRef.current?.dismiss();
                router.push({
                  pathname: '/record/[groupId]',
                  params: { groupId: group.id },
                });
              }}
            />
          ))}
        </GroupedList>
      </Sheet>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  scrollContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: Spacing.xxxl,
  },
  emptyText: {
    textAlign: 'center',
    maxWidth: 280,
  },
  overline: {
    letterSpacing: 1,
    marginBottom: Spacing.xs,
  },
  title: {
    textAlign: 'center',
    marginBottom: Spacing.s,
  },
  subtitle: {
    textAlign: 'center',
    marginBottom: Spacing.xl,
    maxWidth: 280,
  },
  actionButton: {
    width: '100%',
    maxWidth: 240,
  },
  sheetHeader: {
    paddingHorizontal: Spacing.s,
    marginBottom: Spacing.l,
  },
  sheetSubtitle: {
    marginTop: Spacing.xs,
  },
  sheetList: {
    marginHorizontal: 0,
  },
});
