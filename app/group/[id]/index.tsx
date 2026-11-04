import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { AppText } from '@/components/AppText';
import { EmptyState } from '@/components/EmptyState';
import { Colors, Spacing } from '@/theme';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <AppText variant="largeTitle">Group</AppText>
      </View>
      <EmptyState message={`Group ${id ?? '—'}`} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.black },
  header: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.m },
});

