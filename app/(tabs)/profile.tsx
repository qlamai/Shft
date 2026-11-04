import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AppText } from '@/components/AppText';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { EmptyState } from '@/components/EmptyState';
import { Colors, Spacing } from '@/theme';

export default function ProfileScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="largeTitle">You</AppText>
        </View>

        <EmptyState message="Your profile lives here." />

        <GroupedList header="Developer" footer="View design system and test all components">
          <ListRow
            title="Design gallery"
            subtitle="Review every component in every state"
            value="dev/gallery"
            showChevron
            onPress={() => router.push('/dev/gallery')}
            isLast
          />
        </GroupedList>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.black },
  content: { paddingBottom: 100 },
  header: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.m, marginBottom: Spacing.l },
});
