// app/settings.tsx
// App settings (notifications and sounds)

import React from 'react';
import { View, StyleSheet, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { Haptics } from '@/lib/haptics';
import { useAppStore } from '@/store/useAppStore';
import { Colors, Spacing } from '@/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const soundsEnabled = useAppStore((state) => state.soundsEnabled);
  const setSoundsEnabled = useAppStore((state) => state.setSoundsEnabled);

  const handleOpenSystemSettings = () => {
    void Haptics.selectionAsync().catch(() => {});
    void Linking.openSettings();
  };

  const handleToggleSounds = (val: boolean) => {
    void Haptics.selectionAsync().catch(() => {});
    setSoundsEnabled(val);
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header with back button */}
      <View style={styles.header}>
        <View style={styles.backButtonRow}>
          <TextButton
            label="‹ You"
            onPress={() => router.back()}
          />
        </View>
        <AppText variant="largeTitle" style={styles.title}>
          Settings
        </AppText>
      </View>

      {/* Preferences Group */}
      <GroupedList header="Preferences">
        <ListRow
          title="Notifications"
          subtitle="System permissions and alerts"
          showChevron
          onPress={handleOpenSystemSettings}
        />
        <ListRow
          title="Sounds"
          subtitle="Play a soft tone on daily reveals"
          switchValue={soundsEnabled}
          onSwitchChange={handleToggleSounds}
          isLast
        />
      </GroupedList>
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
    paddingBottom: Spacing.l,
  },
  backButtonRow: {
    alignItems: 'flex-start',
    marginLeft: -Spacing.m,
    marginBottom: Spacing.s,
  },
  title: {
    marginTop: Spacing.xs,
  },
});

