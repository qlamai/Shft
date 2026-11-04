import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { EmptyState } from '@/components/EmptyState';
import { Colors, Spacing } from '@/theme';

export default function TodayScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <AppText variant="largeTitle">Today</AppText>
      </View>
      <EmptyState message="No vlog today yet." />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.black },
  header: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.m },
});

