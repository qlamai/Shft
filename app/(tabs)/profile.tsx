import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Haptics } from '@/lib/haptics';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Skeleton } from '@/components/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { useMyProfile } from '@/hooks/useProfile';
import { getMyBadges } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { Colors, Spacing } from '@/theme';

export default function ProfileScreen() {
  const router = useRouter();
  const { data: profile, isLoading } = useMyProfile();
  const { data: badges } = useQuery({
    queryKey: ['my-badges'],
    queryFn: getMyBadges,
  });

  const handleLogout = async () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    await supabase.auth.signOut();
    router.replace('/(auth)/welcome');
  };

  const handleEditProfile = () => {
    router.push('/(auth)/setup');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Screen Title */}
        <View style={styles.header}>
          <AppText variant="largeTitle">You</AppText>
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
          <ListRow
            title="Edit profile"
            showChevron
            onPress={handleEditProfile}
          />
          <ListRow
            title="Settings"
            showChevron
            value=""
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              router.push('/settings' as never);
            }}
            isLast
          />
        </GroupedList>

        {/* Milestones (plain-text inset grouped list) */}
        {badges && badges.length > 0 && (
          <GroupedList header="MILESTONES">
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

        {/* Developer Group */}
        <GroupedList header="Developer">
          <ListRow
            title="Design gallery"
            subtitle="Review every component in every state"
            value="dev/gallery"
            showChevron
            onPress={() => router.push('/dev/gallery')}
            isLast
          />
        </GroupedList>

        {/* Log Out */}
        <GroupedList>
          <ListRow
            title="Log out"
            destructive
            onPress={handleLogout}
            isLast
          />
        </GroupedList>
      </ScrollView>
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
});
