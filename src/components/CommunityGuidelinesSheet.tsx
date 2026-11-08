import React, { forwardRef } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Feather } from '@expo/vector-icons';

import { AppText } from './AppText';
import { Sheet } from './Sheet';
import { PrimaryButton } from './PrimaryButton';
import { Haptics } from '@/lib/haptics';
import { Colors, Radii, Spacing } from '@/theme';

export interface CommunityGuidelinesSheetProps {
  onAgree: () => void;
  onDismiss?: () => void;
}

const GUIDELINES = [
  {
    icon: 'user-check',
    title: 'Be authentic',
    desc: 'Share your real day as it happens. No filters, no pressure.',
  },
  {
    icon: 'heart',
    title: 'Respect your friends',
    desc: 'Never bully, shame, or film others without their consent.',
  },
  {
    icon: 'shield',
    title: 'Zero tolerance for abuse',
    desc: 'No nudity, violence, hate speech, dangerous acts, or spam.',
  },
  {
    icon: 'lock',
    title: 'Keep it in the group',
    desc: 'What is shared in your group stays inside your group.',
  },
] as const;

export const CommunityGuidelinesSheet = forwardRef<
  BottomSheetModal,
  CommunityGuidelinesSheetProps
>(({ onAgree, onDismiss }, ref) => {
  const handleAgree = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (ref && 'current' in ref && ref.current) {
      ref.current.dismiss();
    }
    onAgree();
  };

  return (
    <Sheet ref={ref} snapPoints={['70%']} onDismiss={onDismiss}>
      <View style={styles.container}>
        <View style={styles.header}>
          <AppText variant="headline">Community Guidelines</AppText>
          <AppText variant="subhead" color="secondary" style={styles.subtitle}>
            shft is a calm, authentic space for friends. Before posting your first moment, please agree to our core rules:
          </AppText>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.card}>
            {GUIDELINES.map((item, idx) => (
              <View
                key={item.title}
                style={[
                  styles.itemRow,
                  idx === GUIDELINES.length - 1 && styles.lastItemRow,
                ]}
              >
                <View style={styles.iconCircle}>
                  <Feather
                    name={item.icon as keyof typeof Feather.glyphMap}
                    size={18}
                    color={Colors.amber}
                  />
                </View>
                <View style={styles.itemText}>
                  <AppText variant="subhead" style={styles.itemTitle}>
                    {item.title}
                  </AppText>
                  <AppText variant="caption" color="secondary" style={styles.itemDesc}>
                    {item.desc}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton label="I agree" onPress={handleAgree} />
        </View>
      </View>
    </Sheet>
  );
});

CommunityGuidelinesSheet.displayName = 'CommunityGuidelinesSheet';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    justifyContent: 'space-between',
  },
  header: {
    paddingTop: Spacing.s,
    paddingBottom: Spacing.m,
  },
  subtitle: {
    marginTop: Spacing.xs,
    lineHeight: 20,
  },
  scrollContent: {
    paddingBottom: Spacing.m,
  },
  card: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    paddingVertical: Spacing.xs,
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.m,
    paddingHorizontal: Spacing.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
    gap: Spacing.m,
  },
  lastItemRow: {
    borderBottomWidth: 0,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    flex: 1,
  },
  itemTitle: {
    fontWeight: '600',
  },
  itemDesc: {
    marginTop: 2,
    lineHeight: 16,
  },
  footer: {
    paddingTop: Spacing.s,
  },
});

