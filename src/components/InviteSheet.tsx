import React, { forwardRef, useState } from 'react';
import { View, StyleSheet, Platform, Share } from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import * as Clipboard from 'expo-clipboard';

import { AppText } from './AppText';
import { Sheet } from './Sheet';
import { PrimaryButton } from './PrimaryButton';
import { TextButton } from './TextButton';
import { Toast } from './Toast';
import { Haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { Colors, Spacing } from '@/theme';

export interface InviteSheetProps {
  groupName: string;
  inviteCode: string;
  onDismiss?: () => void;
}

export const InviteSheet = forwardRef<BottomSheetModal, InviteSheetProps>(
  ({ groupName, inviteCode, onDismiss }, ref) => {
    const [toastMessage, setToastMessage] = useState<string | null>(null);

    const shareText = `Join "${groupName}" on shft. Each day, one of us films their day. Code: ${inviteCode} https://shft.app/j/${inviteCode}`;

    const handleCopy = async () => {
      void Haptics.selectionAsync().catch(() => {});
      await Clipboard.setStringAsync(inviteCode);
      void track('invite_shared');
      setToastMessage('Copied');
    };

    const handleShare = async () => {
      void Haptics.selectionAsync().catch(() => {});
      try {
        await Share.share({
          message: shareText,
        });
        void track('invite_shared');
      } catch {
        // Dismissed or unsupported
      }
    };

    return (
      <>
        <Sheet ref={ref} snapPoints={['48%']} onDismiss={onDismiss}>
          <View style={styles.container}>
            <View style={styles.header}>
              <AppText variant="headline">Invite friends</AppText>
              <AppText variant="subhead" color="secondary" style={styles.subtitle}>
                Each day, one person films their day for the group. Max 10
                people.
              </AppText>
            </View>

            {/* Code Box */}
            <View style={styles.codeCard}>
              <AppText style={styles.codeText}>{inviteCode}</AppText>
              <TextButton label="Copy" onPress={handleCopy} />
            </View>

            {/* Share Button */}
            <View style={styles.footer}>
              <PrimaryButton label="Share Invite" onPress={handleShare} />
            </View>
          </View>
        </Sheet>

        <Toast
          message={toastMessage ?? ''}
          visible={toastMessage !== null}
          onHide={() => setToastMessage(null)}
        />
      </>
    );
  },
);

InviteSheet.displayName = 'InviteSheet';

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xl,
    paddingTop: Spacing.s,
  },
  header: {
    gap: Spacing.xs,
  },
  subtitle: {
    lineHeight: 20,
  },
  codeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.m,
  },
  codeText: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 4,
    color: Colors.textPrimary,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontVariant: ['tabular-nums'],
  },
  footer: {
    paddingTop: Spacing.s,
  },
});

