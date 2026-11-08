import React, { forwardRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
} from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { Feather } from '@expo/vector-icons';

import { AppText } from './AppText';
import { Sheet } from './Sheet';
import { PrimaryButton } from './PrimaryButton';
import { Haptics } from '@/lib/haptics';
import { createReport } from '@/lib/api';
import { Colors, Radii, Spacing } from '@/theme';

export interface ReportTarget {
  type: 'vlog' | 'comment' | 'user';
  id: string; // vlog_id, comment_id, or user_id
  reportedUserId?: string;
  name?: string;
}

export interface ReportSheetProps {
  target: ReportTarget | null;
  onSuccess?: (message: string) => void;
  onError?: (error: string) => void;
  onDismiss?: () => void;
}

const REPORT_REASONS = [
  'Nudity or sexual content',
  'Bullying or harassment',
  'Violence or dangerous acts',
  'Hate',
  'Spam',
  'Something else',
] as const;

export const ReportSheet = forwardRef<BottomSheetModal, ReportSheetProps>(
  ({ target, onSuccess, onError, onDismiss }, ref) => {
    const [selectedReason, setSelectedReason] = useState<string | null>(null);
    const [details, setDetails] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSelectReason = (reason: string) => {
      void Haptics.selectionAsync().catch(() => {});
      setSelectedReason(reason);
    };

    const handleClose = () => {
      setSelectedReason(null);
      setDetails('');
      setIsSubmitting(false);
      onDismiss?.();
    };

    const handleSubmit = async () => {
      if (!selectedReason || !target) return;
      setIsSubmitting(true);

      try {
        const finalReason =
          selectedReason === 'Something else' && details.trim()
            ? `Something else: ${details.trim()}`
            : selectedReason;

        await createReport({
          reportedUserId:
            target.reportedUserId ?? (target.type === 'user' ? target.id : undefined),
          vlogId: target.type === 'vlog' ? target.id : undefined,
          commentId: target.type === 'comment' ? target.id : undefined,
          reason: finalReason,
        });

        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        handleClose();
        if (ref && 'current' in ref && ref.current) {
          ref.current.dismiss();
        }
        onSuccess?.('Thanks. We review every report within 24 hours.');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Couldn’t submit report.';
        onError?.(msg);
      } finally {
        setIsSubmitting(false);
      }
    };

    const targetLabel =
      target?.type === 'vlog'
        ? 'vlog'
        : target?.type === 'comment'
        ? 'comment'
        : 'member';

    return (
      <Sheet ref={ref} snapPoints={['75%']} onDismiss={handleClose}>
        <View style={styles.container}>
          <View style={styles.header}>
            <AppText variant="headline">Report</AppText>
            <AppText variant="subhead" color="secondary" style={styles.subtitle}>
              Why are you reporting this {targetLabel}?
            </AppText>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.reasonsList}>
              {REPORT_REASONS.map((reason, idx) => {
                const isSelected = selectedReason === reason;
                return (
                  <Pressable
                    key={reason}
                    onPress={() => handleSelectReason(reason)}
                    style={[
                      styles.reasonRow,
                      idx === REPORT_REASONS.length - 1 && styles.lastReasonRow,
                      isSelected && styles.reasonRowSelected,
                    ]}
                  >
                    <AppText
                      variant="body"
                      style={isSelected ? styles.reasonTextSelected : undefined}
                    >
                      {reason}
                    </AppText>
                    {isSelected ? (
                      <Feather name="check" size={18} color={Colors.textPrimary} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {selectedReason === 'Something else' ? (
              <TextInput
                style={styles.detailsInput}
                placeholder="Add optional details..."
                placeholderTextColor={Colors.textSecondary}
                value={details}
                onChangeText={setDetails}
                multiline
                maxLength={300}
              />
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <PrimaryButton
              label="Submit report"
              loading={isSubmitting}
              disabled={!selectedReason || isSubmitting}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </Sheet>
    );
  },
);

ReportSheet.displayName = 'ReportSheet';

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
  },
  scrollContent: {
    paddingBottom: Spacing.m,
  },
  reasonsList: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    overflow: 'hidden',
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.m,
    paddingHorizontal: Spacing.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
    minHeight: 48,
  },
  lastReasonRow: {
    borderBottomWidth: 0,
  },
  reasonRowSelected: {
    backgroundColor: Colors.surface2,
  },
  reasonTextSelected: {
    fontWeight: '600',
  },
  detailsInput: {
    marginTop: Spacing.m,
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    padding: Spacing.m,
    color: Colors.textPrimary,
    fontSize: 15,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  footer: {
    paddingTop: Spacing.s,
  },
});

