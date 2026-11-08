import React, { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { Avatar } from '@/components/Avatar';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Skeleton } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { Toast } from '@/components/Toast';
import { useBlockedUsers, useUnblockUser } from '@/hooks/useSocial';
import { Haptics } from '@/lib/haptics';
import { Colors, Spacing } from '@/theme';

export default function BlockedPeopleScreen() {
  const router = useRouter();
  const { data: blockedUsers, isLoading, isError, refetch } = useBlockedUsers();
  const unblockMutation = useUnblockUser();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleUnblock = async (blockedId: string, name: string) => {
    void Haptics.selectionAsync().catch(() => {});
    try {
      await unblockMutation.mutateAsync(blockedId);
      setToastMessage(`${name} unblocked.`);
    } catch {
      setToastMessage('Couldn’t unblock. Try again.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.backButtonRow}>
          <TextButton label="‹ Settings" onPress={() => router.back()} />
        </View>
        <AppText variant="largeTitle" style={styles.title}>
          Blocked people
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {isLoading ? (
          <View style={{ gap: Spacing.m }}>
            <Skeleton width="100%" height={64} borderRadius={12} />
            <Skeleton width="100%" height={64} borderRadius={12} />
          </View>
        ) : isError ? (
          <View style={styles.errorBox}>
            <AppText variant="body" color="secondary">
              Couldn’t load.
            </AppText>
            <TextButton label="Try again" onPress={() => refetch()} />
          </View>
        ) : !blockedUsers || blockedUsers.length === 0 ? (
          <EmptyState message="No blocked people." />
        ) : (
          <GroupedList>
            {blockedUsers.map((b, idx) => {
              const name = b.profile?.name ?? 'User';
              const username = b.profile?.username ? `@${b.profile.username}` : '';
              return (
                <ListRow
                  key={b.blocked_id}
                  left={
                    <Avatar
                      uri={b.profile?.avatar_url ?? undefined}
                      name={name}
                      size={36}
                    />
                  }
                  title={name}
                  subtitle={username}
                  right={
                    <TextButton
                      label="Unblock"
                      onPress={() => handleUnblock(b.blocked_id, name)}
                    />
                  }
                  isLast={idx === blockedUsers.length - 1}
                />
              );
            })}
          </GroupedList>
        )}
      </ScrollView>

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
    paddingBottom: Spacing.m,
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
  },
  errorBox: {
    paddingVertical: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.s,
  },
});

