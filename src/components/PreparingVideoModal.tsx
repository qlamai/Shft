import React from 'react';
import { View, StyleSheet, Modal, ActivityIndicator } from 'react-native';
import { AppText } from './AppText';
import { TextButton } from './TextButton';
import { Colors, Spacing, Radii } from '@/theme';

export interface PreparingVideoModalProps {
  visible: boolean;
  onCancel?: () => void;
  message?: string;
}

export function PreparingVideoModal({
  visible,
  onCancel,
  message = 'Preparing your video...',
}: PreparingVideoModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ActivityIndicator
            size="large"
            color={Colors.textPrimary}
            style={styles.spinner}
          />
          <AppText variant="headline" style={styles.title}>
            {message}
          </AppText>
          <AppText variant="footnote" color="secondary" style={styles.subtitle}>
            Stitching moments and generating your share card.
          </AppText>
          {onCancel && (
            <View style={styles.cancelContainer}>
              <TextButton label="Cancel" onPress={onCancel} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Colors.surface2,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  spinner: {
    marginBottom: Spacing.m,
  },
  title: {
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  subtitle: {
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: Spacing.l,
  },
  cancelContainer: {
    alignItems: 'center',
  },
});

