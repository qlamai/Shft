import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/AppText';
import { EmptyState } from '@/components/EmptyState';
import { Colors, Spacing } from '@/theme';

export default function VerifyScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <AppText variant="largeTitle">Enter code</AppText>
      </View>
      <EmptyState message="Check your messages." />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.black },
  header: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.m },
});

