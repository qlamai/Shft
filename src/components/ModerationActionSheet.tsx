import React, { forwardRef } from 'react';
import { View, StyleSheet, Pressable, Alert } from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Feather } from '@expo/vector-icons';

import { AppText } from './AppText';
import { Sheet } from './Sheet';
import { Haptics } from '@/lib/haptics';
import { Colors, Radii, Spacing } from '@/theme';

export interface ModerationTarget {
  type: 'vlog' | 'comment' | 'user';
  id: string;
  reportedUserId?: string;
  userName?: string;
}

export interface ModerationActionSheetProps {
  target: ModerationTarget | null;
  onReportPress: () => void;
  onBlockPress: (target: ModerationTarget) => void;
  onDismiss?: () => void;
}

export const ModerationActionSheet = forwardRef<
  BottomSheetModal,
  ModerationActionSheetProps
>(({ target, onReportPress, onBlockPress, onDismiss }, ref) => {
  const userName = target?.userName ?? 'this person';

  const handleReport = () => {
    void Haptics.selectionAsync().catch(() => {});
    if (ref && 'current' in ref && ref.current) {
      ref.current.dismiss();
    }
    onReportPress();
  };

  const handleBlock = () => {
    void Haptics.selectionAsync().catch(() => {});
    if (ref && 'current' in ref && ref.current) {
      ref.current.dismiss();
    }

    Alert.alert(
      `Block ${userName}?`,
      "You won't see their vlogs, comments, or clips. They won't know you blocked them.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => {
            if (target) {
              onBlockPress(target);
            }
          },
        },
      ],
    );
  };

  const reportLabel =
    target?.type === 'vlog'
      ? 'Report vlog'
      : target?.type === 'comment'
      ? 'Report comment'
      : `Report ${userName}`;

  return (
    <Sheet ref={ref} snapPoints={['32%']} onDismiss={onDismiss}>
      <View style={styles.container}>
        <View style={styles.card}>
          <Pressable
            onPress={handleReport}
            style={({ pressed }) => [
              styles.actionRow,
              pressed && styles.actionRowPressed,
            ]}
          >
            <Feather name="flag" size={18} color={Colors.textPrimary} />
            <AppText variant="body" style={styles.actionText}>
              {reportLabel}
            </AppText>
          </Pressable>

          <Pressable
            onPress={handleBlock}
            style={({ pressed }) => [
              styles.actionRow,
              styles.lastActionRow,
              pressed && styles.actionRowPressed,
            ]}
          >
            <Feather name="user-x" size={18} color={Colors.red} />
            <AppText variant="body" style={[styles.actionText, styles.destructiveText]}>
              {`Block ${userName}`}
            </AppText>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
});

ModerationActionSheet.displayName = 'ModerationActionSheet';

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
  },
  card: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.m,
    paddingHorizontal: Spacing.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
    gap: Spacing.m,
    minHeight: 52,
  },
  lastActionRow: {
    borderBottomWidth: 0,
  },
  actionRowPressed: {
    backgroundColor: Colors.surface2,
  },
  actionText: {
    fontWeight: '500',
  },
  destructiveText: {
    color: Colors.red,
  },
});

