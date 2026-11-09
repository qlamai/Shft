import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  CameraView,
  CameraType,
  useCameraPermissions,
  useMicrophonePermissions,
} from 'expo-camera';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
} from 'react-native-reanimated';
import { BottomSheetModal } from '@gorhom/bottom-sheet';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { DestructiveButton } from '@/components/DestructiveButton';
import { IconButton } from '@/components/IconButton';
import { SegmentedProgress } from '@/components/SegmentedProgress';
import { Sheet } from '@/components/Sheet';
import { Toast } from '@/components/Toast';
import { CommunityGuidelinesSheet } from '@/components/CommunityGuidelinesSheet';
import { Haptics } from '@/lib/haptics';

import { useMyProfile } from '@/hooks/useProfile';
import { useGroupToday, useVlogClips } from '@/hooks/useVlogs';
import { useUploadStore, QueuedClip } from '@/store/useUploadStore';
import { useAppStore } from '@/store/useAppStore';
import { postVlog, notifyVlogPosted, deleteClip } from '@/lib/api';
import { track } from '@/lib/analytics';
import { Colors, Spacing, Radii } from '@/theme';

const MAX_CLIPS = 10;
const MAX_DURATION_SEC = 10;

// ─── Full-Screen Video Preview Modal ──────────────────────────────────────────

function VideoPreviewModal({
  uri,
  visible,
  onClose,
}: {
  uri: string | null;
  visible: boolean;
  onClose: () => void;
}) {
  const player = useVideoPlayer(uri ?? '', (p) => {
    p.loop = true;
    p.play();
  });

  useEffect(() => {
    if (visible && uri) {
      player.play();
    } else {
      player.pause();
    }
  }, [visible, uri, player]);

  if (!visible || !uri) return null;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={previewStyles.container}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
        />
        <SafeAreaView style={previewStyles.overlay}>
          <View style={previewStyles.topBar}>
            <IconButton onPress={onClose}>
              <AppText variant="headline" style={previewStyles.closeText}>
                ✕
              </AppText>
            </IconButton>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const previewStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    padding: Spacing.l,
  },
  topBar: {
    alignItems: 'flex-start',
  },
  closeText: {
    color: Colors.textPrimary,
    fontSize: 20,
  },
});

// ─── Main Record Screen Component ─────────────────────────────────────────────

export default function RecordScreen() {
  const router = useRouter();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const id = groupId ?? '';

  const { data: myProfile } = useMyProfile();
  const { data: today, isLoading: todayLoading } = useGroupToday(id);
  const pickId = today?.pick_id ?? '';

  const { data: dbClips, refetch: refetchClips } = useVlogClips(pickId);
  const queue = useUploadStore((state) => state.queue);
  const addClipToQueue = useUploadStore((state) => state.addClipToQueue);
  const removeClipFromQueue = useUploadStore((state) => state.removeClipFromQueue);
  const processQueue = useUploadStore((state) => state.processQueue);
  const retryFailedForPick = useUploadStore((state) => state.retryFailedForPick);
  const clearStuckClips = useUploadStore((state) => state.clearStuckClips);
  const cleanDeadClips = useUploadStore((state) => state.cleanDeadClips);

  // Camera permissions
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();

  const cameraRef = useRef<CameraView>(null);

  // Camera settings
  const [facing, setFacing] = useState<CameraType>('back');
  const [torch, setTorch] = useState(false);
  const [timerSec, setTimerSec] = useState<0 | 3>(0);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const isRecordingStartingRef = useRef(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Review mode & preview
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [caption, setCaption] = useState('');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [selectedClipToDelete, setSelectedClipToDelete] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);

  const deleteSheetRef = useRef<BottomSheetModal>(null);
  const guidelinesSheetRef = useRef<BottomSheetModal>(null);
  const guidelinesAgreed = useAppStore((state) => state.guidelinesAgreed);
  const setGuidelinesAgreed = useAppStore((state) => state.setGuidelinesAgreed);

  // Auto-process queue and clean missing files on mount
  useEffect(() => {
    void cleanDeadClips(pickId).then(() => {
      void processQueue();
    });
  }, [cleanDeadClips, pickId, processQueue]);

  useEffect(() => {
    if (isReviewMode && pickId) {
      void cleanDeadClips(pickId).then(() => {
        retryFailedForPick(pickId);
      });
    }
  }, [isReviewMode, pickId, cleanDeadClips, retryFailedForPick]);

  // Reanimated values for record button morphing
  const recordProgress = useSharedValue(0);
  const innerRadius = useSharedValue(28);
  const innerScale = useSharedValue(1);

  const recordDurationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartTimeRef = useRef<number>(0);

  // Filter clips for this pick
  const queuedClipsForPick = useMemo(
    () => queue.filter((c) => c.pickId === pickId),
    [queue, pickId],
  );

  const totalClipCount = useMemo(() => {
    const queuedPaths = new Set(queuedClipsForPick.map((q) => q.storagePath));
    const dbOnlyCount = (dbClips ?? []).filter((db) => !queuedPaths.has(db.storage_path)).length;
    return queuedClipsForPick.length + dbOnlyCount;
  }, [dbClips, queuedClipsForPick]);

  const lastThumbnailUri = useMemo(() => {
    if (queuedClipsForPick.length > 0) {
      return queuedClipsForPick[queuedClipsForPick.length - 1].localThumbUri;
    }
    return null;
  }, [queuedClipsForPick]);

  // Is any clip currently uploading or pending
  const isAnyUploading = useMemo(
    () => queuedClipsForPick.some((c) => c.status === 'uploading' || c.status === 'queued'),
    [queuedClipsForPick],
  );

  const hasPendingClips = useMemo(
    () => queuedClipsForPick.some((c) => c.status !== 'synced'),
    [queuedClipsForPick],
  );

  // Animated styles
  const animatedInnerButtonStyle = useAnimatedStyle(() => ({
    borderRadius: innerRadius.value,
    transform: [{ scale: innerScale.value }],
  }));

  const animatedProgressRingStyle = useAnimatedStyle(() => ({
    width: `${recordProgress.value * 100}%`,
  }));

  // Clean up recording timer on unmount
  useEffect(() => {
    return () => {
      if (recordDurationIntervalRef.current) {
        clearInterval(recordDurationIntervalRef.current);
      }
    };
  }, []);

  // 1. Pick Guard: Only today's picked person can record
  const isMe = today?.picked_user === myProfile?.id;
  const isWaiting = today?.status === 'waiting';

  if (!todayLoading && (!isMe || !isWaiting)) {
    return (
      <SafeAreaView style={styles.calmBlackContainer}>
        <View style={styles.calmTopBar}>
          <TextButton label="‹ Back" onPress={() => router.back()} />
        </View>
        <View style={styles.calmCenterContent}>
          <AppText variant="title2" color="secondary" style={styles.calmText}>
            Not your day. Tomorrow, it could be.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  // Handle permissions
  if (!cameraPermission?.granted || !micPermission?.granted) {
    return (
      <SafeAreaView style={styles.calmBlackContainer}>
        <View style={styles.calmTopBar}>
          <TextButton label="‹ Back" onPress={() => router.back()} />
        </View>
        <View style={styles.calmCenterContent}>
          <AppText variant="headline" style={{ marginBottom: Spacing.s }}>
            Camera access needed
          </AppText>
          <AppText variant="subhead" color="secondary" style={{ textAlign: 'center', marginBottom: Spacing.xl }}>
            To film your day for your group.
          </AppText>
          <PrimaryButton
            label="Enable Camera"
            onPress={async () => {
              await requestCameraPermission();
              await requestMicPermission();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  // ─── Recording Actions ───────────────────────────────────────────────────────

  const startActualRecording = async () => {
    if (
      !cameraRef.current ||
      isRecording ||
      isRecordingStartingRef.current ||
      totalClipCount >= MAX_CLIPS ||
      queuedClipsForPick.length >= MAX_CLIPS
    ) {
      return;
    }

    try {
      isRecordingStartingRef.current = true;
      setIsRecording(true);
      setRecordDuration(0);
      recordStartTimeRef.current = Date.now();

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

      // Morph button to rounded square
      innerRadius.value = withTiming(8, { duration: 200 });
      innerScale.value = withTiming(0.85, { duration: 200 });
      recordProgress.value = withTiming(1, { duration: MAX_DURATION_SEC * 1000 });

      // Track duration counter
      recordDurationIntervalRef.current = setInterval(() => {
        const elapsed = (Date.now() - recordStartTimeRef.current) / 1000;
        setRecordDuration(Math.min(elapsed, MAX_DURATION_SEC));
        if (elapsed >= MAX_DURATION_SEC) {
          void stopRecording();
        }
      }, 100);

      const recordPromise = cameraRef.current.recordAsync({
        maxDuration: MAX_DURATION_SEC,
        ...({ videoBitrate: 2_000_000 } as any),
      });

      const videoResult = await recordPromise;

      if (videoResult?.uri) {
        await handleClipRecorded(videoResult.uri);
      }
    } catch {
      setToastMessage('Recording error.');
      resetRecordingState();
    }
  };

  const stopRecording = async () => {
    if (!isRecording) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (cameraRef.current) {
      cameraRef.current.stopRecording();
    }
    resetRecordingState();
  };

  const resetRecordingState = () => {
    isRecordingStartingRef.current = false;
    setIsRecording(false);
    if (recordDurationIntervalRef.current) {
      clearInterval(recordDurationIntervalRef.current);
      recordDurationIntervalRef.current = null;
    }
    innerRadius.value = withTiming(28, { duration: 200 });
    innerScale.value = withTiming(1, { duration: 200 });
    recordProgress.value = 0;
  };

  const handlePressIn = () => {
    if (totalClipCount >= MAX_CLIPS || queuedClipsForPick.length >= MAX_CLIPS) {
      setToastMessage('Max 10 clips reached.');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }

    if (isRecording || isRecordingStartingRef.current) return;

    if (timerSec > 0) {
      setCountdown(timerSec);
      let remaining = timerSec;
      const countTimer = setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          setCountdown(remaining);
          void Haptics.selectionAsync().catch(() => {});
        } else {
          clearInterval(countTimer);
          setCountdown(null);
          void startActualRecording();
        }
      }, 1000);
    } else {
      void startActualRecording();
    }
  };

  const handlePressOut = () => {
    if (isRecording) {
      void stopRecording();
    }
  };

  // ─── Post-recording Thumbnail & Upload ────────────────────────────────────────

  const handleClipRecorded = async (videoUri: string) => {
    isRecordingStartingRef.current = false;
    if (totalClipCount >= MAX_CLIPS || queuedClipsForPick.length >= MAX_CLIPS) {
      setToastMessage('Max 10 clips reached.');
      return;
    }

    const elapsedSec = Math.round(
      Math.max(1, (Date.now() - recordStartTimeRef.current) / 1000),
    );

    try {
      // 1. Generate thumbnail first frame
      const thumb = await VideoThumbnails.getThumbnailAsync(videoUri, {
        time: 0,
        quality: 0.8,
      });

      // 2. Generate random UUID for clip
      const clipId = Crypto.randomUUID();
      const storagePath = `${id}/${pickId}/${clipId}.mp4`;
      const thumbStoragePath = `${id}/${pickId}/${clipId}.jpg`;

      // 3. Enqueue to persisted upload store
      addClipToQueue({
        id: clipId,
        pickId,
        groupId: id,
        localVideoUri: videoUri,
        localThumbUri: thumb.uri,
        storagePath,
        thumbStoragePath,
        position: totalClipCount + 1,
        durationSec: elapsedSec,
        recordedAt: new Date(recordStartTimeRef.current).toISOString(),
      });

      void track('clip_recorded', {
        pickId,
        durationSec: elapsedSec,
        position: totalClipCount + 1,
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setToastMessage('Couldn’t save clip.');
    }
  };

  // ─── Post Vlog ───────────────────────────────────────────────────────────────

  const handleGuidelinesAgree = () => {
    setGuidelinesAgreed(true);
    setTimeout(() => {
      void handlePostVlog();
    }, 150);
  };

  const handlePostVlog = async () => {
    if (totalClipCount === 0) {
      setToastMessage('Film at least one moment first.');
      return;
    }

    if (!guidelinesAgreed) {
      guidelinesSheetRef.current?.present();
      return;
    }

    // Check if any clips are still uploading, queued, or failed
    const pendingClips = queuedClipsForPick.filter(
      (c) => c.status !== 'synced',
    );

    if (pendingClips.length > 0) {
      retryFailedForPick(pickId);
      setToastMessage('Uploading clips...');
      return;
    }

    setIsPosting(true);

    try {
      const vlogId = await postVlog({
        pickId,
        caption: caption.trim() || null,
      });

      void track('vlog_posted', { vlogId, clipCount: totalClipCount });

      // Fire push notification in background
      notifyVlogPosted(vlogId).catch(() => {});

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      router.replace({
        pathname: '/posted/[vlogId]',
        params: { vlogId },
      });
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Couldn’t post vlog.';
      if (raw.toLowerCase().includes('time is over') || raw.toLowerCase().includes('missed')) {
        setToastMessage('Posting time is over.');
      } else if (raw.toLowerCase().includes('at least one')) {
        setToastMessage('Film at least one moment first.');
      } else {
        setToastMessage(raw);
      }
      setIsPosting(false);
    }
  };

  // ─── Delete Clip Confirmation ────────────────────────────────────────────────

  const handleConfirmDelete = async () => {
    if (!selectedClipToDelete) return;

    try {
      // If it exists in local queue, remove it
      removeClipFromQueue(selectedClipToDelete);

      // If it exists in DB, delete row
      const inDb = dbClips?.find(
        (c) => c.id === selectedClipToDelete || c.storage_path.includes(selectedClipToDelete),
      );
      if (inDb) {
        await deleteClip(inDb.id);
        await refetchClips();
      }

      deleteSheetRef.current?.dismiss();
      setSelectedClipToDelete(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setToastMessage('Couldn’t delete clip.');
    }
  };

  return (
    <View style={styles.container}>
      {/* ─── REVIEW SCREEN ─────────────────────────────────────────────────── */}
      {isReviewMode ? (
        <SafeAreaView style={styles.reviewContainer}>
          {/* Review Header */}
          <View style={styles.reviewHeader}>
            <TextButton
              label="‹ Camera"
              onPress={() => setIsReviewMode(false)}
            />
            <AppText variant="headline">Review Day</AppText>
            <View style={{ width: 44 }} />
          </View>

          {/* Horizontal Strip of Clips */}
          <View style={styles.clipsSection}>
            <View style={styles.clipsHeaderRow}>
              <AppText variant="caption" color="secondary" style={styles.clipsLabel}>
                CLIPS ({totalClipCount} OF {MAX_CLIPS})
              </AppText>
              {hasPendingClips && (
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    clearStuckClips(pickId);
                    setToastMessage('Cleared stuck clips.');
                  }}
                  hitSlop={8}
                >
                  <AppText variant="caption" color="secondary" style={styles.clearStuckText}>
                    Clear stuck
                  </AppText>
                </Pressable>
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.clipsScroll}
            >
              {queuedClipsForPick.map((clip, idx) => {
                const filmedTime = new Date(clip.recordedAt).toLocaleTimeString(
                  [],
                  { hour: 'numeric', minute: '2-digit' },
                );
                return (
                  <Pressable
                    key={clip.id}
                    onPress={() => setPreviewUri(clip.localVideoUri)}
                    onLongPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setSelectedClipToDelete(clip.id);
                      deleteSheetRef.current?.present();
                    }}
                    style={styles.clipThumbCard}
                  >
                    <Image
                      source={{ uri: clip.localThumbUri }}
                      style={styles.clipThumbImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                    {(clip.status === 'uploading' || clip.status === 'queued') && (
                      <View style={styles.uploadingOverlay}>
                        <AppText variant="caption" style={styles.uploadingText}>
                          {Math.round(clip.progress * 100)}%
                        </AppText>
                      </View>
                    )}
                    {clip.status === 'failed' && (
                      <Pressable
                        onPress={() => {
                          retryFailedForPick(pickId);
                        }}
                        style={[styles.uploadingOverlay, { backgroundColor: 'rgba(255, 59, 48, 0.75)' }]}
                      >
                        <AppText variant="caption" style={styles.uploadingText}>
                          Retry
                        </AppText>
                      </Pressable>
                    )}
                    <AppText variant="caption" color="secondary" style={styles.clipTimeText}>
                      {filmedTime}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Optional Caption */}
          <View style={styles.captionContainer}>
            <TextInput
              style={styles.captionInput}
              value={caption}
              onChangeText={setCaption}
              maxLength={80}
              placeholder="Add a caption"
              placeholderTextColor={Colors.textSecondary}
              returnKeyType="done"
            />
            <AppText variant="caption" color="secondary" style={styles.captionCount}>
              {caption.length}/80
            </AppText>
          </View>

          <View style={{ flex: 1 }} />

          {/* Actions */}
          <View style={styles.reviewFooter}>
            {totalClipCount < MAX_CLIPS && (
              <TextButton
                label="Film More"
                onPress={() => setIsReviewMode(false)}
                style={{ marginBottom: Spacing.s }}
              />
            )}
            <PrimaryButton
              label="Post"
              loading={isPosting}
              disabled={totalClipCount === 0 || isPosting}
              onPress={handlePostVlog}
            />
          </View>
        </SafeAreaView>
      ) : (
        /* ─── CAMERA VIEW ─────────────────────────────────────────────────── */
        <View style={StyleSheet.absoluteFill}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            mode="video"
            videoQuality="720p"
            videoBitrate={2_000_000}
            facing={facing}
            enableTorch={torch}
          />

          <SafeAreaView style={styles.cameraOverlay}>
            {/* Top Bar: Progress, X, Counter, Torch */}
            <View style={styles.topBar}>
              <View style={styles.progressRow}>
                <SegmentedProgress total={MAX_CLIPS} filled={totalClipCount} />
              </View>

              <View style={styles.topControlRow}>
                <IconButton
                  onVideo
                  onPress={() => router.back()}
                  style={styles.topIconButton}
                >
                  <AppText variant="headline" style={styles.topIconText}>
                    ✕
                  </AppText>
                </IconButton>

                <AppText variant="footnote" style={styles.clipCounterText}>
                  {totalClipCount} of {MAX_CLIPS}
                </AppText>

                <IconButton
                  onVideo
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    setTorch((prev) => !prev);
                  }}
                  style={[
                    styles.topIconButton,
                    torch && { backgroundColor: 'rgba(255,159,10,0.5)' },
                  ]}
                >
                  <AppText variant="headline" style={styles.topIconText}>
                    ⚡
                  </AppText>
                </IconButton>
              </View>
            </View>

            {/* Right Controls: Flip & Timer */}
            <View style={styles.rightControls}>
              <IconButton
                onVideo
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
                }}
              >
                <AppText variant="title2" style={styles.topIconText}>
                  ⟳
                </AppText>
              </IconButton>

              <IconButton
                onVideo
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  setTimerSec((prev) => (prev === 0 ? 3 : 0));
                }}
                style={[
                  timerSec > 0 && { backgroundColor: 'rgba(255,159,10,0.5)' },
                ]}
              >
                <AppText variant="caption" style={styles.timerToggleText}>
                  {timerSec > 0 ? '3s' : '⏱'}
                </AppText>
              </IconButton>
            </View>

            {/* Center Countdown (if timer active) */}
            {countdown !== null && (
              <View style={styles.countdownCenter}>
                <AppText variant="largeTitle" style={styles.countdownNumber}>
                  {countdown}
                </AppText>
              </View>
            )}

            {/* Bottom Controls */}
            <View style={styles.bottomControls}>
              <AppText variant="caption" style={styles.holdText}>
                {totalClipCount >= MAX_CLIPS
                  ? '10 moments filmed'
                  : isRecording
                  ? `0:0${Math.floor(recordDuration)} / 0:10`
                  : 'Hold to film'}
              </AppText>

              {/* Progress Bar during recording */}
              <View style={styles.recordingProgressTrack}>
                <Animated.View
                  style={[
                    styles.recordingProgressBar,
                    animatedProgressRingStyle,
                  ]}
                />
              </View>

              <View style={styles.recordRow}>
                {/* Left: Last thumbnail */}
                <View style={styles.sideSlot}>
                  {lastThumbnailUri ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => {});
                        setIsReviewMode(true);
                      }}
                      style={styles.lastThumbWrapper}
                    >
                      <Image
                        source={{ uri: lastThumbnailUri }}
                        style={styles.lastThumbImage}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                      />
                    </Pressable>
                  ) : (
                    <View style={styles.lastThumbEmpty} />
                  )}
                </View>

                {/* Center: Record Button */}
                <Pressable
                  onPressIn={handlePressIn}
                  onPressOut={handlePressOut}
                  disabled={totalClipCount >= MAX_CLIPS}
                  style={[
                    styles.recordOuterRing,
                    totalClipCount >= MAX_CLIPS && { opacity: 0.35 },
                  ]}
                  accessibilityLabel="Hold to film"
                >
                  <Animated.View
                    style={[
                      styles.recordInnerCircle,
                      animatedInnerButtonStyle,
                    ]}
                  />
                </Pressable>

                {/* Right: Done Button */}
                <View style={styles.sideSlot}>
                  {totalClipCount > 0 ? (
                    <TextButton
                      label="Done"
                      style={styles.doneButton}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => {});
                        setIsReviewMode(true);
                      }}
                    />
                  ) : null}
                </View>
              </View>
            </View>
          </SafeAreaView>
        </View>
      )}

      {/* ─── FULL SCREEN VIDEO PREVIEW MODAL ─────────────────────────────── */}
      <VideoPreviewModal
        uri={previewUri}
        visible={previewUri !== null}
        onClose={() => setPreviewUri(null)}
      />

      {/* ─── DELETE CLIP CONFIRMATION SHEET ──────────────────────────────── */}
      <Sheet ref={deleteSheetRef} snapPoints={['35%']}>
        <View style={styles.sheetContainer}>
          <AppText variant="headline">Delete this moment?</AppText>
          <AppText variant="subhead" color="secondary">
            This clip will be removed from today’s vlog.
          </AppText>
          <View style={styles.sheetActions}>
            <PrimaryButton
              label="Cancel"
              onPress={() => deleteSheetRef.current?.dismiss()}
            />
            <DestructiveButton
              label="Delete Clip"
              onPress={handleConfirmDelete}
            />
          </View>
        </View>
      </Sheet>

      {/* ─── COMMUNITY GUIDELINES SHEET (FIRST POST GATE) ─────────────── */}
      <CommunityGuidelinesSheet
        ref={guidelinesSheetRef}
        onAgree={handleGuidelinesAgree}
      />

      <Toast
        message={toastMessage ?? ''}
        visible={toastMessage !== null}
        onHide={() => setToastMessage(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  calmBlackContainer: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  calmTopBar: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.s,
  },
  calmCenterContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xxl,
  },
  calmText: {
    textAlign: 'center',
    lineHeight: 28,
  },
  cameraOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.l,
    paddingBottom: Spacing.xl,
  },
  topBar: {
    gap: Spacing.s,
    paddingTop: Spacing.xs,
  },
  progressRow: {
    width: '100%',
  },
  topControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topIconText: {
    fontSize: 18,
    color: Colors.textPrimary,
  },
  clipCounterText: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  rightControls: {
    position: 'absolute',
    right: Spacing.l,
    top: 100,
    gap: Spacing.l,
    alignItems: 'center',
  },
  timerToggleText: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  countdownCenter: {
    position: 'absolute',
    top: '45%',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  countdownNumber: {
    fontSize: 72,
    color: Colors.textPrimary,
  },
  bottomControls: {
    alignItems: 'center',
    gap: Spacing.s,
  },
  holdText: {
    color: Colors.textPrimary,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    fontWeight: '600',
  },
  recordingProgressTrack: {
    width: '80%',
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 1.5,
    overflow: 'hidden',
    marginBottom: Spacing.xs,
  },
  recordingProgressBar: {
    height: '100%',
    backgroundColor: Colors.red,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: Spacing.l,
  },
  sideSlot: {
    minWidth: 72,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    flexShrink: 0,
    minWidth: 64,
    paddingHorizontal: Spacing.s,
  },
  lastThumbWrapper: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
  },
  lastThumbImage: {
    width: '100%',
    height: '100%',
  },
  lastThumbEmpty: {
    width: 44,
    height: 44,
  },
  recordOuterRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordInnerCircle: {
    width: 56,
    height: 56,
    backgroundColor: Colors.red,
  },

  // ─── Review Screen Styles ──────────────────────────────────────────────────
  reviewContainer: {
    flex: 1,
    backgroundColor: Colors.black,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    justifyContent: 'space-between',
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.s,
  },
  clipsSection: {
    gap: Spacing.m,
    paddingVertical: Spacing.l,
  },
  clipsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  clipsLabel: {
    letterSpacing: 0.8,
  },
  clearStuckText: {
    fontSize: 12,
    color: Colors.textSecondary,
    textDecorationLine: 'underline',
  },
  clipsScroll: {
    gap: Spacing.m,
    paddingRight: Spacing.xl,
  },
  clipThumbCard: {
    width: 88,
    height: 120,
    borderRadius: Radii.card,
    overflow: 'hidden',
    backgroundColor: Colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.xs,
  },
  clipThumbImage: {
    width: '100%',
    height: 96,
  },
  uploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 24,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadingText: {
    color: Colors.amber,
    fontWeight: '700',
    fontSize: 10,
  },
  clipTimeText: {
    fontSize: 10,
  },
  captionContainer: {
    backgroundColor: Colors.surface1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.m,
    gap: Spacing.xs,
  },
  captionInput: {
    fontSize: 17,
    color: Colors.textPrimary,
  },
  captionCount: {
    alignSelf: 'flex-end',
    fontSize: 10,
  },
  reviewFooter: {
    alignItems: 'center',
    gap: Spacing.s,
  },
  sheetContainer: {
    gap: Spacing.xl,
    paddingTop: Spacing.s,
  },
  sheetActions: {
    gap: Spacing.m,
    alignItems: 'center',
  },
});
