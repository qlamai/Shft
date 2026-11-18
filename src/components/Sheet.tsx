import React, { forwardRef, useCallback } from 'react';
import { StyleSheet, ViewStyle, StyleProp } from 'react-native';
import {
  BottomSheetModal,
  BottomSheetView,
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { BlurView } from 'expo-blur';
import { Colors, Radii, Spacing } from '@/theme';

export interface SheetProps {
  snapPoints?: (string | number)[];
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onDismiss?: () => void;
  index?: number;
  enablePanDownToClose?: boolean;
}

export const Sheet = forwardRef<BottomSheetModal, SheetProps>(
  (
    {
      snapPoints = ['65%', '90%'],
      children,
      style,
      onDismiss,
      index = 0,
      enablePanDownToClose = true,
    },
    ref,
  ) => {
    const renderBackdrop = useCallback(
      (props: BottomSheetBackdropProps) => (
        <BottomSheetBackdrop
          {...props}
          disappearsOnIndex={-1}
          appearsOnIndex={0}
          opacity={0.6}
        />
      ),
      [],
    );

    return (
      <BottomSheetModal
        ref={ref}
        index={index}
        snapPoints={snapPoints}
        enablePanDownToClose={enablePanDownToClose}
        onDismiss={onDismiss}
        backdropComponent={renderBackdrop}
        backgroundComponent={({ style: bgStyle }) => (
          <BlurView
            intensity={90}
            tint="dark"
            style={[bgStyle, styles.background]}
          />
        )}
        handleIndicatorStyle={styles.handle}
        handleStyle={styles.handleContainer}
      >
        <BottomSheetView style={[styles.content, style]}>
          {children}
        </BottomSheetView>
      </BottomSheetModal>
    );
  },
);

Sheet.displayName = 'Sheet';

const styles = StyleSheet.create({
  background: {
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    backgroundColor: 'rgba(28,28,30,0.85)',
    overflow: 'hidden',
  },
  handleContainer: {
    paddingVertical: Spacing.s,
  },
  handle: {
    backgroundColor: Colors.surface3,
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  content: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xxxl,
  },
});
