import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Dimensions, LayoutChangeEvent } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { AppText } from './AppText';
import { Colors, Radii, Spacing } from '@/theme';
import type { ClipOverlays, OverlayItem } from '@/types/creative';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface ClipOverlayViewProps {
  overlays?: ClipOverlays | null;
  editable?: boolean;
  onUpdateItem?: (id: string, updates: Partial<OverlayItem>) => void;
  onSelectItem?: (id: string) => void;
  selectedItemId?: string | null;
}

function DraggableOverlayItem({
  item,
  editable,
  onUpdate,
  onSelect,
  isSelected,
  containerSize,
}: {
  item: OverlayItem;
  editable?: boolean;
  onUpdate?: (id: string, updates: Partial<OverlayItem>) => void;
  onSelect?: (id: string) => void;
  isSelected?: boolean;
  containerSize: { width: number; height: number };
}) {
  const containerW = containerSize.width || SCREEN_WIDTH;
  const containerH = containerSize.height || SCREEN_HEIGHT;

  // item.x and item.y are normalized 0..1 coordinates relative to measured container
  const initialX = item.x * containerW;
  const initialY = item.y * containerH;

  const translationX = useSharedValue(initialX);
  const translationY = useSharedValue(initialY);
  const scale = useSharedValue(item.scale || 1);

  const prevX = useSharedValue(initialX);
  const prevY = useSharedValue(initialY);
  const prevScale = useSharedValue(item.scale || 1);

  useEffect(() => {
    translationX.value = item.x * containerW;
    translationY.value = item.y * containerH;
    scale.value = item.scale || 1;
  }, [item.x, item.y, item.scale, containerW, containerH, translationX, translationY, scale]);

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .onStart(() => {
      prevX.value = translationX.value;
      prevY.value = translationY.value;
      onSelect?.(item.id);
    })
    .onUpdate((e) => {
      translationX.value = Math.max(10, Math.min(containerW - 30, prevX.value + e.translationX));
      translationY.value = Math.max(20, Math.min(containerH - 40, prevY.value + e.translationY));
    })
    .onEnd(() => {
      onUpdate?.(item.id, {
        x: translationX.value / containerW,
        y: translationY.value / containerH,
      });
    });

  const pinchGesture = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => {
      prevScale.value = scale.value;
      onSelect?.(item.id);
    })
    .onUpdate((e) => {
      scale.value = Math.max(0.6, Math.min(2.5, prevScale.value * e.scale));
    })
    .onEnd(() => {
      onUpdate?.(item.id, {
        scale: scale.value,
      });
    });

  const composed = Gesture.Simultaneous(panGesture, pinchGesture);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translationX.value },
      { translateY: translationY.value },
      { scale: scale.value },
    ],
  }));

  const isTitle = item.style === 'title';
  const isDetail = item.type === 'detail';

  const content = (
    <Animated.View
      style={[
        styles.overlayItemContainer,
        { maxWidth: Math.max(120, containerW - 40) },
        animatedStyle,
        isSelected && styles.selectedBorder,
      ]}
    >
      {isDetail ? (
        <View style={styles.detailCapsule}>
          <AppText variant="subhead" style={styles.detailText}>
            {item.text}
          </AppText>
        </View>
      ) : isTitle ? (
        <AppText variant="largeTitle" style={styles.titleText}>
          {item.text}
        </AppText>
      ) : (
        <AppText variant="headline" style={styles.captionText}>
          {item.text}
        </AppText>
      )}
    </Animated.View>
  );

  if (!editable) {
    // Static placement for playback
    return (
      <View
        style={[
          styles.overlayItemContainer,
          {
            left: item.x * containerW,
            top: item.y * containerH,
            maxWidth: Math.max(120, containerW - 40),
            transform: [{ scale: item.scale || 1 }],
          },
        ]}
      >
        {isDetail ? (
          <View style={styles.detailCapsule}>
            <AppText variant="subhead" style={styles.detailText}>
              {item.text}
            </AppText>
          </View>
        ) : isTitle ? (
          <AppText variant="largeTitle" style={styles.titleText}>
            {item.text}
          </AppText>
        ) : (
          <AppText variant="headline" style={styles.captionText}>
            {item.text}
          </AppText>
        )}
      </View>
    );
  }

  return <GestureDetector gesture={composed}>{content}</GestureDetector>;
}

export function ClipOverlayView({
  overlays,
  editable = false,
  onUpdateItem,
  onSelectItem,
  selectedItemId,
}: ClipOverlayViewProps) {
  const [containerSize, setContainerSize] = useState({
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  });

  if (!overlays || Array.isArray(overlays)) return null;

  const filter = overlays.filter || 'natural';
  const items = Array.isArray(overlays.items) ? overlays.items : [];

  return (
    <View
      style={styles.root}
      pointerEvents={editable ? 'box-none' : 'none'}
      onLayout={(e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setContainerSize({ width, height });
        }
      }}
    >
      {/* ─── Filter Overlay Layer ────────────────────────────────────────── */}
      {filter === 'warm' && (
        <View style={[StyleSheet.absoluteFill, styles.warmOverlay]} pointerEvents="none" />
      )}
      {filter === 'mono' && (
        <View style={[StyleSheet.absoluteFill, styles.monoOverlay]} pointerEvents="none" />
      )}

      {/* ─── Text & Details Layer ────────────────────────────────────────── */}
      {items.map((item) => (
        <DraggableOverlayItem
          key={item.id}
          item={item}
          editable={editable}
          onUpdate={onUpdateItem}
          onSelect={onSelectItem}
          isSelected={selectedItemId === item.id}
          containerSize={containerSize}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
  // Filter look styling
  warmOverlay: {
    backgroundColor: 'rgba(255, 160, 40, 0.16)',
  },
  monoOverlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  // Item styling
  overlayItemContainer: {
    position: 'absolute',
    alignSelf: 'flex-start',
    zIndex: 20,
  },
  selectedBorder: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    borderStyle: 'dashed',
    borderRadius: 8,
    padding: 2,
  },
  titleText: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  captionText: {
    color: Colors.textPrimary,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  detailCapsule: {
    backgroundColor: 'rgba(28, 28, 30, 0.75)',
    paddingHorizontal: Spacing.m,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  detailText: {
    color: Colors.textPrimary,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
