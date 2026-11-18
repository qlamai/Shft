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
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import Constants from 'expo-constants';
import { Feather } from '@expo/vector-icons';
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
import { ClipEditModal } from '@/components/ClipEditModal';
import { ClipOverlayView } from '@/components/ClipOverlayView';
import { Haptics } from '@/lib/haptics';

import { useMyProfile } from '@/hooks/useProfile';
import { useGroup } from '@/hooks/useGroups';
import { useGroupToday, useVlogClips } from '@/hooks/useVlogs';
import { useHasPlusAccess } from '@/hooks/useSubscription';
import { ENABLE_PAYMENTS } from '@/config/features';
import { useUploadStore, QueuedClip } from '@/store/useUploadStore';
import { useAppStore } from '@/store/useAppStore';
import { useTranslation } from '@/lib/i18n';
import {
  postVlog,
  notifyVlogPosted,
  deleteClip,
  uploadVoiceoverAudio,
  skipTurn,
  notifyPicked,
  getRemainingSkips,
  getPersonalisedGroupPrompt,
  saveClipMagicCutTrims,
  setVlogMagicCut,
  queueVideoJob,
} from '@/lib/api';
import { getTodayPrompt } from '@/lib/prompts';
import { track } from '@/lib/analytics';
import { Colors, Spacing, Radii } from '@/theme';
import type { ClipOverlays } from '@/types/creative';

// Safe detection for standalone dev builds vs Expo Go; CameraView guarantees 100% Expo Go stability
const IS_STANDALONE_BUILD = Constants.appOwnership !== 'expo';

// ─── Full-Screen Video Preview Modal ──────────────────────────────────────────

function VideoPreviewModal({
  uri,
  visible,
  overlays,
  trimStartSec,
  trimEndSec,
  onClose,
  onEdit,
}: {
  uri: string | null;
  visible: boolean;
  overlays?: ClipOverlays | null;
  trimStartSec?: number | null;
  trimEndSec?: number | null;
  onClose: () => void;
  onEdit?: () => void;
}) {
  const player = useVideoPlayer(uri ?? '', (p) => {
    p.loop = true;
    p.play();
  });

  useEffect(() => {
    if (visible && uri) {
      if (trimStartSec && trimStartSec > 0) {
        try {
          player.currentTime = trimStartSec;
        } catch {
          // ignore
        }
      }
      player.play();
    } else {
      player.pause();
    }
  }, [visible, uri, trimStartSec, player]);

  useEffect(() => {
    if (!visible || !trimEndSec || trimEndSec <= 0) return;
    const startAt = trimStartSec && trimStartSec > 0 ? trimStartSec : 0;
    const timer = setInterval(() => {
      try {
        if (player.currentTime >= trimEndSec) {
          player.currentTime = startAt;
        }
      } catch {
        // ignore
      }
    }, 100);
    return () => clearInterval(timer);
  }, [visible, trimStartSec, trimEndSec, player]);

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
        <ClipOverlayView overlays={overlays} />
        <SafeAreaView style={previewStyles.overlay}>
          <View style={previewStyles.topBar}>
            <IconButton onPress={onClose}>
              <AppText variant="headline" style={previewStyles.closeText}>
                ✕
              </AppText>
            </IconButton>

            {onEdit && (
              <Pressable style={previewStyles.editBtn} onPress={onEdit}>
                <Feather name="edit-2" size={14} color={Colors.textPrimary} />
                <AppText variant="subhead" style={previewStyles.editBtnText}>
                  Edit
                </AppText>
              </Pressable>
            )}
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(28, 28, 30, 0.75)',
    paddingHorizontal: Spacing.m,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  editBtnText: {
    color: Colors.textPrimary,
    fontWeight: '600',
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
  const { data: group } = useGroup(id);
  const { hasPlus } = useHasPlusAccess(id);
  const { data: today, isLoading: todayLoading } = useGroupToday(id);
  const pickId = today?.pick_id ?? '';

  const MAX_CLIPS = group?.max_clips ?? 10;
  const MAX_DURATION_SEC = group?.clip_seconds ?? 10;

  const { data: dbClips, refetch: refetchClips } = useVlogClips(pickId);
  const queue = useUploadStore((state) => state.queue);
  const addClipToQueue = useUploadStore((state) => state.addClipToQueue);
  const removeClipFromQueue = useUploadStore((state) => state.removeClipFromQueue);
  const processQueue = useUploadStore((state) => state.processQueue);
  const retryFailedForPick = useUploadStore((state) => state.retryFailedForPick);
  const clearStuckClips = useUploadStore((state) => state.clearStuckClips);
  const cleanDeadClips = useUploadStore((state) => state.cleanDeadClips);
  const updateClipEdits = useUploadStore((state) => state.updateClipEdits);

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
  const isRecordingRef = useRef(false);
  const isRecordingStartingRef = useRef(false);
  const [recordDuration, setRecordDuration] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Review mode & preview
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [caption, setCaption] = useState('');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [selectedPreviewClip, setSelectedPreviewClip] = useState<QueuedClip | null>(null);
  const [editingClip, setEditingClip] = useState<QueuedClip | null>(null);
  const [selectedClipToDelete, setSelectedClipToDelete] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const { t, language } = useTranslation();
  const [promptText, setPromptText] = useState<string>(() => {
    const p = getTodayPrompt();
    return p[language] || p.en;
  });
  const [remainingSkips, setRemainingSkips] = useState<number | null>(null);
  const [isSkipping, setIsSkipping] = useState(false);
  const [useMagicCut, setUseMagicCut] = useState(false);

  const deleteSheetRef = useRef<BottomSheetModal>(null);
  const passSheetRef = useRef<BottomSheetModal>(null);
  const guidelinesSheetRef = useRef<BottomSheetModal>(null);
  const guidelinesAgreed = useAppStore((state) => state.guidelinesAgreed);
  const setGuidelinesAgreed = useAppStore((state) => state.setGuidelinesAgreed);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (recordDurationIntervalRef.current) {
        clearInterval(recordDurationIntervalRef.current);
        recordDurationIntervalRef.current = null;
      }
    };
  }, []);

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

  const magicCutTrims = useMemo(() => {
    const map = new Map<string, { trimStartSec: number; trimEndSec: number }>();
    for (const clip of queuedClipsForPick) {
      const dur = clip.durationSec > 0 ? clip.durationSec : 5;
      if (dur <= 4.5) {
        map.set(clip.id, { trimStartSec: 0, trimEndSec: dur });
      } else {
        const span = Math.min(5.5, Math.max(3.2, Math.round(dur * 0.55 * 10) / 10));
        const start = Math.max(0, Math.round(((dur - span) / 2) * 10) / 10);
        const end = Math.min(dur, Math.round((start + span) * 10) / 10);
        map.set(clip.id, { trimStartSec: start, trimEndSec: end });
      }
    }
    return map;
  }, [queuedClipsForPick]);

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

  // Load today's personalised prompt (falls back to 365-prompt bank) and remaining weekly passes
  useEffect(() => {
    if (!id) return;
    const tz = group?.timezone ?? 'Asia/Kolkata';
    const aiEnabled = group?.ai_features_enabled ?? true;
    void getPersonalisedGroupPrompt(id, aiEnabled, tz, 'en').then((text) => {
      if (text) setPromptText(text);
    });
  }, [id, group?.timezone, group?.ai_features_enabled]);

  useEffect(() => {
    if (!id) return;
    const skipsPerWeek = group?.skips_per_week ?? 1;
    void getRemainingSkips(id, skipsPerWeek).then(setRemainingSkips);
  }, [id, group?.skips_per_week]);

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
      isRecordingRef.current = true;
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
        ...({
          videoBitrate: hasPlus ? 4_500_000 : 2_000_000,
          quality: hasPlus ? '1080p' : '720p',
        } as any),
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
    if (!isRecording && !isRecordingRef.current && !isRecordingStartingRef.current) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (cameraRef.current) {
      cameraRef.current.stopRecording();
    }
    resetRecordingState();
  };

  const resetRecordingState = () => {
    isRecordingStartingRef.current = false;
    isRecordingRef.current = false;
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
      setToastMessage(`Max ${MAX_CLIPS} clips reached.`);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }

    if (isRecording || isRecordingRef.current || isRecordingStartingRef.current) return;

    if (timerSec > 0) {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      setCountdown(timerSec);
      let remaining = timerSec;
      countdownTimerRef.current = setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          setCountdown(remaining);
          void Haptics.selectionAsync().catch(() => {});
        } else {
          if (countdownTimerRef.current) {
            clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdown(null);
          void startActualRecording();
        }
      }, 1000);
    } else {
      void startActualRecording();
    }
  };

  const handlePressOut = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
    }
    if (isRecording || isRecordingRef.current || isRecordingStartingRef.current) {
      void stopRecording();
    }
  };

  // ─── Post-recording Thumbnail & Upload ────────────────────────────────────────

  const handleClipRecorded = async (videoUri: string) => {
    isRecordingStartingRef.current = false;
    if (totalClipCount >= MAX_CLIPS || queuedClipsForPick.length >= MAX_CLIPS) {
      setToastMessage(`Max ${MAX_CLIPS} clips reached.`);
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
        source: 'camera',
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

  // ─── Same-Day Gallery Upload ─────────────────────────────────────────────────

  const handlePickFromGallery = async () => {
    if (totalClipCount >= MAX_CLIPS || queuedClipsForPick.length >= MAX_CLIPS) {
      setToastMessage(`Max ${MAX_CLIPS} moments reached.`);
      return;
    }

    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        setToastMessage('Gallery permission is needed to add videos.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsEditing: true,
        videoMaxDuration: MAX_DURATION_SEC,
        quality: 1,
        // iOS: compress gallery video to 720p before reading so we stay under the 50 MB bucket limit
        videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
        videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];

      // Guard: reject files > 48 MB before queuing to avoid 413 from Supabase Storage
      try {
        const fileInfo = await LegacyFileSystem.getInfoAsync(asset.uri);
        if (fileInfo.exists && (fileInfo as { size?: number }).size !== undefined && (fileInfo as { size: number }).size > 48 * 1024 * 1024) {
          setToastMessage('Video file is too large (max 48 MB). Try a shorter clip.');
          return;
        }
      } catch {
        // Non-fatal: proceed if size check fails
      }

      // Enforce group clip_seconds limit if the OS picker did not trim
      const rawSec = asset.duration
        ? asset.duration > 1000
          ? asset.duration / 1000
          : asset.duration
        : 0;
      if (rawSec > MAX_DURATION_SEC + 0.9) {
        setToastMessage(`Only clips up to ${MAX_DURATION_SEC} seconds can be added.`);
        return;
      }

      let isFilmedToday = false;
      let creationDate = new Date();

      if (asset.assetId) {
        try {
          const mlPerm = await MediaLibrary.getPermissionsAsync();
          if (!mlPerm.granted && mlPerm.canAskAgain) {
            await MediaLibrary.requestPermissionsAsync();
          }
          const assetInfo = await MediaLibrary.getAssetInfoAsync(asset.assetId);
          const timeVal = assetInfo.creationTime || assetInfo.modificationTime;
          if (timeVal) {
            const ms = timeVal > 1e11 ? timeVal : timeVal * 1000;
            creationDate = new Date(ms);
            const now = new Date();
            isFilmedToday =
              creationDate.getFullYear() === now.getFullYear() &&
              creationDate.getMonth() === now.getMonth() &&
              creationDate.getDate() === now.getDate();
          } else {
            isFilmedToday = true;
          }
        } catch {
          isFilmedToday = true;
        }
      } else {
        isFilmedToday = true;
      }

      if (!isFilmedToday) {
        setToastMessage('Only videos filmed today can be added.');
        return;
      }

      const duration =
        rawSec > 0
          ? Math.min(MAX_DURATION_SEC, Math.max(1, Math.round(rawSec)))
          : MAX_DURATION_SEC;

      const thumb = await VideoThumbnails.getThumbnailAsync(asset.uri, {
        time: 0,
        quality: 0.8,
      });

      const clipId = Crypto.randomUUID();
      const storagePath = `${id}/${pickId}/${clipId}.mp4`;
      const thumbStoragePath = `${id}/${pickId}/${clipId}.jpg`;

      addClipToQueue({
        id: clipId,
        pickId,
        groupId: id,
        localVideoUri: asset.uri,
        localThumbUri: thumb.uri,
        storagePath,
        thumbStoragePath,
        position: totalClipCount + 1,
        durationSec: duration,
        recordedAt: creationDate.toISOString(),
        source: 'gallery',
      });

      void track('clip_recorded', {
        pickId,
        durationSec: duration,
        position: totalClipCount + 1,
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setToastMessage('Moment added from gallery.');
    } catch {
      setToastMessage('Could not load gallery video.');
    }
  };

  // ─── Save Clip Edits ─────────────────────────────────────────────────────────

  const handleSaveClipEdits = async (edits: {
    overlays: ClipOverlays;
    musicTrackId: string | null;
    voiceoverLocalUri?: string | null;
  }) => {
    if (!editingClip) return;
    const clipToUpdate = editingClip;
    setEditingClip(null);

    try {
      let updatedOverlays: ClipOverlays = { ...edits.overlays };

      // Upload voiceover recording if attached
      if (edits.voiceoverLocalUri && !updatedOverlays.voiceoverPath) {
        try {
          const voPath = await uploadVoiceoverAudio(
            id,
            pickId,
            clipToUpdate.id,
            edits.voiceoverLocalUri,
          );
          if (voPath) {
            updatedOverlays.voiceoverPath = voPath;
          }
        } catch (err) {
          console.warn('Could not upload voiceover audio immediately (will retry in queue):', err);
        }
      }

      await updateClipEdits(clipToUpdate.id, {
        overlays: updatedOverlays,
        musicTrackId: edits.musicTrackId,
      });

      setToastMessage('Moment updated.');
    } catch (err) {
      console.warn('[RecordScreen] Failed to save clip edits locally:', err);
      setToastMessage('Moment updated locally.');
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
      if (useMagicCut && group?.ai_features_enabled !== false) {
        const trims = queuedClipsForPick
          .map((c) => {
            const t = magicCutTrims.get(c.id);
            return t
              ? {
                  storagePath: c.storagePath,
                  trimStartSec: t.trimStartSec,
                  trimEndSec: t.trimEndSec,
                }
              : null;
          })
          .filter((x): x is { storagePath: string; trimStartSec: number; trimEndSec: number } => x !== null);
        await saveClipMagicCutTrims(trims);
      }

      const vlogId = await postVlog({
        pickId,
        caption: caption.trim() || null,
      });

      if (group?.ai_features_enabled !== false) {
        if (useMagicCut) {
          void setVlogMagicCut(vlogId, id, true);
        }
        void queueVideoJob(id, vlogId, 'subtitles');
      }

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
              <View style={styles.clipsHeaderActions}>
                {totalClipCount < MAX_CLIPS && (
                  <Pressable
                    onPress={handlePickFromGallery}
                    hitSlop={8}
                    style={styles.addFromGalleryHeaderBtn}
                  >
                    <Feather name="image" size={13} color={Colors.textSecondary} />
                    <AppText variant="caption" color="secondary" style={styles.addFromGalleryText}>
                      Add from today
                    </AppText>
                  </Pressable>
                )}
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
                    onPress={() => {
                      setSelectedPreviewClip(clip);
                      setPreviewUri(clip.localVideoUri);
                    }}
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

                    {/* Edit button */}
                    <Pressable
                      style={styles.clipEditBadge}
                      onPress={(e) => {
                        e.stopPropagation();
                        void Haptics.selectionAsync().catch(() => {});
                        setEditingClip(clip);
                      }}
                      hitSlop={8}
                      accessibilityLabel="Edit clip"
                    >
                      <Feather name="edit-2" size={11} color={Colors.textPrimary} />
                    </Pressable>

                    {/* Gallery indicator */}
                    {clip.source === 'gallery' && (
                      <View style={styles.clipGalleryBadge}>
                        <Feather name="image" size={10} color={Colors.textSecondary} />
                      </View>
                    )}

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
                      {useMagicCut && magicCutTrims.has(clip.id)
                        ? `${(
                            (magicCutTrims.get(clip.id)!.trimEndSec -
                              magicCutTrims.get(clip.id)!.trimStartSec)
                          ).toFixed(1)}s cut`
                        : filmedTime}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Original | Magic Cut Toggle (when group AI features are enabled) */}
          {group?.ai_features_enabled !== false && (
            <View style={styles.magicCutSection}>
              <View style={styles.magicCutSegmented}>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    setUseMagicCut(false);
                  }}
                  style={[
                    styles.magicCutTab,
                    !useMagicCut && styles.magicCutTabActive,
                  ]}
                >
                  <AppText
                    variant="subhead"
                    style={[
                      styles.magicCutText,
                      !useMagicCut && styles.magicCutTextActive,
                    ]}
                  >
                    Original
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    if (ENABLE_PAYMENTS && !hasPlus) {
                      setToastMessage('AI auto-edit is a shft+ perk.');
                      router.push('/plus' as never);
                      return;
                    }
                    setUseMagicCut(true);
                  }}
                  style={[
                    styles.magicCutTab,
                    useMagicCut && styles.magicCutTabActive,
                  ]}
                >
                  <AppText
                    variant="subhead"
                    style={[
                      styles.magicCutText,
                      useMagicCut && styles.magicCutTextActive,
                    ]}
                  >
                    Magic cut
                  </AppText>
                </Pressable>
              </View>
              {useMagicCut && (
                <AppText variant="caption" color="secondary" style={styles.magicCutHint}>
                  Highlights picked for each clip. Tap a clip above to preview its cut.
                </AppText>
              )}
            </View>
          )}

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
                  accessibilityLabel={torch ? 'Turn torch off' : 'Turn torch on'}
                  accessibilityRole="button"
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

              {/* Daily Prompt Pill — dismissible */}
              {!promptDismissed && (
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    setPromptDismissed(true);
                  }}
                  style={styles.promptPill}
                >
                  <AppText
                    variant="footnote"
                    color="secondary"
                    numberOfLines={1}
                    style={styles.promptPillText}
                  >
                    {promptText}
                  </AppText>
                </Pressable>
              )}
            </View>

            {/* Right Controls: Flip, Timer & Gallery */}
            <View style={styles.rightControls}>
              <IconButton
                onVideo
                accessibilityLabel="Flip camera"
                accessibilityRole="button"
                accessibilityHint="Switches between front and back camera"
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
                accessibilityLabel="Timer delay"
                accessibilityRole="button"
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

              <IconButton
                onVideo
                accessibilityLabel={t('camera_gallery')}
                accessibilityRole="button"
                accessibilityHint="Select a video clip from your phone gallery"
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  void handlePickFromGallery();
                }}
                disabled={totalClipCount >= MAX_CLIPS}
              >
                <Feather name="image" size={18} color={Colors.textPrimary} />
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
                  ? `${MAX_CLIPS} moments filmed`
                  : isRecording
                  ? `0:${String(Math.floor(recordDuration)).padStart(2, '0')} / 0:${String(MAX_DURATION_SEC).padStart(2, '0')}`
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
                {/* Left: Last thumbnail or Add from today */}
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
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => {});
                        void handlePickFromGallery();
                      }}
                      style={styles.galleryButtonEmpty}
                      accessibilityLabel="Add from today"
                    >
                      <Feather name="image" size={20} color={Colors.textPrimary} />
                    </Pressable>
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
                  accessibilityLabel={isRecording ? t('camera_release_to_stop') : t('camera_hold_to_record')}
                  accessibilityRole="button"
                  accessibilityHint="Hold to record up to 10 seconds"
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

              {totalClipCount === 0 &&
                !isRecording &&
                (group?.skips_per_week ?? 1) > 0 &&
                (remainingSkips === null || remainingSkips > 0) && (
                  <TextButton
                    label={`Pass my turn · ${remainingSkips ?? group?.skips_per_week ?? 1} left this week`}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      passSheetRef.current?.present();
                    }}
                    style={styles.passTurnBtn}
                  />
                )}
            </View>
          </SafeAreaView>
        </View>
      )}

      {/* ─── FULL SCREEN VIDEO PREVIEW MODAL ─────────────────────────────── */}
      <VideoPreviewModal
        uri={previewUri}
        visible={previewUri !== null}
        overlays={selectedPreviewClip?.overlays}
        trimStartSec={
          useMagicCut && selectedPreviewClip
            ? magicCutTrims.get(selectedPreviewClip.id)?.trimStartSec ?? null
            : null
        }
        trimEndSec={
          useMagicCut && selectedPreviewClip
            ? magicCutTrims.get(selectedPreviewClip.id)?.trimEndSec ?? null
            : null
        }
        onClose={() => {
          setPreviewUri(null);
          setSelectedPreviewClip(null);
        }}
        onEdit={() => {
          if (selectedPreviewClip) {
            const clip = selectedPreviewClip;
            setPreviewUri(null);
            setSelectedPreviewClip(null);
            setEditingClip(clip);
          }
        }}
      />

      {/* ─── CREATIVE EDIT MODAL ─────────────────────────────────────────── */}
      <ClipEditModal
        visible={editingClip !== null}
        videoUri={editingClip?.localVideoUri || null}
        clipId={editingClip?.id || ''}
        groupId={id}
        pickId={pickId}
        recordedAt={editingClip?.recordedAt}
        initialOverlays={editingClip?.overlays}
        initialMusicTrackId={editingClip?.musicTrackId}
        onClose={() => setEditingClip(null)}
        onSave={handleSaveClipEdits}
      />

      {/* ─── PASS MY TURN SHEET ────────────────────────────────────────── */}
      <Sheet ref={passSheetRef} snapPoints={['40%']}>
        <View style={styles.sheetContainer}>
          <AppText variant="headline">Pass your turn?</AppText>
          <AppText variant="subhead" color="secondary">
            Your turn passes to whoever has waited longest. You have{' '}
            {remainingSkips ?? group?.skips_per_week ?? 1}{' '}
            {(remainingSkips ?? 1) === 1 ? 'pass' : 'passes'} left this week.
          </AppText>
          <View style={styles.sheetActions}>
            <PrimaryButton
              label="Keep filming"
              onPress={() => passSheetRef.current?.dismiss()}
            />
            <TextButton
              label={isSkipping ? 'Passing…' : 'Pass my turn'}
              disabled={isSkipping}
              onPress={async () => {
                if (!pickId) return;
                setIsSkipping(true);
                try {
                  const nextUser = await skipTurn(pickId);
                  passSheetRef.current?.dismiss();
                  if (nextUser) {
                    void notifyPicked(pickId, myProfile?.id);
                    setToastMessage('Turn passed.');
                  } else {
                    setToastMessage('Nobody left to pass to — today is a rest day.');
                  }
                  setTimeout(() => {
                    router.replace('/(tabs)');
                  }, 1100);
                } catch (err: unknown) {
                  passSheetRef.current?.dismiss();
                  setToastMessage(
                    err instanceof Error ? err.message : 'Could not pass turn.',
                  );
                } finally {
                  setIsSkipping(false);
                }
              }}
            />
          </View>
        </View>
      </Sheet>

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
  galleryButtonEmpty: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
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
  clipsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.m,
  },
  addFromGalleryHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addFromGalleryText: {
    color: Colors.textSecondary,
    fontWeight: '500',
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
  clipEditBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    zIndex: 5,
  },
  clipGalleryBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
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
  promptPill: {
    alignSelf: 'center',
    backgroundColor: 'rgba(28,28,30,0.8)',
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.xs,
    maxWidth: 300,
    marginTop: Spacing.xs,
  },
  promptPillText: {
    textAlign: 'center',
  },
  passTurnBtn: {
    marginTop: Spacing.xs,
  },
  magicCutSection: {
    gap: Spacing.xs,
  },
  magicCutSegmented: {
    flexDirection: 'row',
    backgroundColor: Colors.surface1,
    borderRadius: 10,
    padding: 3,
  },
  magicCutTab: {
    flex: 1,
    paddingVertical: Spacing.s,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  magicCutTabActive: {
    backgroundColor: Colors.surface3,
  },
  magicCutText: {
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  magicCutTextActive: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  magicCutHint: {
    paddingHorizontal: Spacing.xs,
  },
});
