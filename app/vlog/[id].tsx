// app/vlog/[id].tsx
// Stories-style vlog player with preloading, gestures, reactions, comments, and seen-by sheet.

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Dimensions,
  TextInput,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  runOnJS,
} from 'react-native-reanimated';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import { BottomSheetModal, BottomSheetScrollView, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { Feather, Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { IconButton } from '@/components/IconButton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SegmentedProgress } from '@/components/SegmentedProgress';
import { Sheet } from '@/components/Sheet';
import { Skeleton } from '@/components/Skeleton';
import { Toast } from '@/components/Toast';
import { PreparingVideoModal } from '@/components/PreparingVideoModal';
import { ClipOverlayView } from '@/components/ClipOverlayView';
import { ReportSheet, ReportTarget } from '@/components/ReportSheet';
import { ModerationActionSheet, ModerationTarget } from '@/components/ModerationActionSheet';
import { TextButton } from '@/components/TextButton';
import { Haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { supabase } from '@/lib/supabase';
import { getCachedVideoUri, prefetchVideo } from '@/lib/videoCache';
import {
  getSignedMediaUrl,
  getVlogSubtitlesCues,
  type ReplyWithProfile,
  type SubtitleCue,
} from '@/lib/api';
import { getOrCreateAmbientTrackUri } from '@/lib/ambientAudio';
import { ReplyCaptureModal, ReplyViewerModal } from '@/components/ReplyCaptureModal';
import type { ClipOverlays } from '@/types/creative';

import { useMyProfile } from '@/hooks/useProfile';
import { useGroupMembers } from '@/hooks/useGroups';
import { useVlog, useVlogClips, useSignedClipUrls } from '@/hooks/useVlogs';
import { useShareVlog } from '@/hooks/useShareVlog';
import {
  useReactions,
  useReact,
  useUnreact,
  useComments,
  useAddComment,
  useDeleteComment,
  useViewers,
  useMarkViewed,
  useGetBlocked,
  useBlockUser,
  useReplies,
  useUploadReply,
  useDeleteReply,
} from '@/hooks/useSocial';
import { Colors, Spacing, Radii } from '@/theme';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// 4 Allowed Line Icon Reactions (vector line icons only, never emojis)
const REACTION_ICONS = [
  { key: 'heart', label: 'Heart', family: 'Feather', outline: 'heart', filled: 'heart', color: '#FF3B30' },
  { key: 'smile', label: 'Smile', family: 'Feather', outline: 'smile', filled: 'smile', color: Colors.amber },
  { key: 'wow', label: 'Wow', family: 'Feather', outline: 'zap', filled: 'zap', color: Colors.amber },
  { key: 'flame', label: 'Flame', family: 'Ionicons', outline: 'flame-outline', filled: 'flame', color: '#FF7A2F' },
] as const;

export default function VlogScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const routeParamId = id ?? '';

  const { data: myProfile } = useMyProfile();
  const { data: vlog, isLoading: vlogLoading, isError: vlogError, refetch: refetchVlog } = useVlog(routeParamId);
  const { data: blockedList } = useGetBlocked();
  const blockedIds = useMemo(() => (blockedList ?? []).map((b) => b.blocked_id), [blockedList]);

  const actualVlogId = vlog?.id ?? routeParamId;
  const pickId = vlog?.pick_id ?? routeParamId;
  const { data: clips, isLoading: clipsLoading } = useVlogClips(pickId);
  const { data: signedClips, isLoading: signedLoading } = useSignedClipUrls(pickId);

  // Social hooks using actualVlogId
  const { data: reactions = [] } = useReactions(actualVlogId);
  const reactMutation = useReact();
  const unreactMutation = useUnreact();

  const { data: rawComments = [], refetch: refetchComments } = useComments(actualVlogId);
  const addCommentMutation = useAddComment();
  const deleteCommentMutation = useDeleteComment();

  const { data: viewers = [] } = useViewers(actualVlogId);
  const markViewedMutation = useMarkViewed();

  const { data: groupMembers = [] } = useGroupMembers(vlog?.group_id ?? '');
  const { data: rawReplies = [] } = useReplies(actualVlogId);
  const uploadReplyMutation = useUploadReply();
  const deleteReplyMutation = useDeleteReply();

  const replies = useMemo(() => {
    return rawReplies.filter((r) => !blockedIds.includes(r.user_id));
  }, [rawReplies, blockedIds]);

  // Filter blocked users out of comments
  const comments = useMemo(() => {
    return rawComments.filter((c) => !blockedIds.includes(c.user_id));
  }, [rawComments, blockedIds]);

  const isMe = vlog?.user_id === myProfile?.id;
  const isVloggerBlocked = vlog ? blockedIds.includes(vlog.user_id) : false;

  // Share hook (available to author and viewers alike)
  const shareClips = (signedClips && signedClips.length > 0) ? signedClips : clips;
  const {
    isPreparing,
    toastMessage: shareToast,
    clearToast: clearShareToast,
    handleShare: performShare,
    cancelShare,
  } = useShareVlog(vlog, shareClips);

  // Active clip index & playback state
  const [currentClipIndex, setCurrentClipIndex] = useState(0);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [isEnded, setIsEnded] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Stitched video state & signed URLs
  const [signedStitchedUrl, setSignedStitchedUrl] = useState<string | null>(null);
  const [vlogCoverUrl, setVlogCoverUrl] = useState<string | null>(null);
  const [ccEnabled, setCcEnabled] = useState(false);
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [elapsedPlaybackSec, setElapsedPlaybackSec] = useState(0);

  const preferredStitchedPath =
    vlog?.use_magic_cut && vlog?.magic_cut_path
      ? vlog.magic_cut_path
      : vlog?.stitched_path ?? null;

  useEffect(() => {
    if (!preferredStitchedPath) {
      setSignedStitchedUrl(null);
      return;
    }
    let isMounted = true;
    void getSignedMediaUrl(preferredStitchedPath)
      .then((url) => {
        if (isMounted) setSignedStitchedUrl(url);
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [preferredStitchedPath]);

  useEffect(() => {
    if (!vlog) return;
    let isMounted = true;
    void getVlogSubtitlesCues(vlog, clips ?? [])
      .then((cues) => {
        if (isMounted) setSubtitleCues(cues);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [vlog, clips]);

  useEffect(() => {
    if (!vlog?.cover_path) {
      setVlogCoverUrl(null);
      return;
    }
    let isMounted = true;
    void getSignedMediaUrl(vlog.cover_path)
      .then((url) => {
        if (isMounted) setVlogCoverUrl(url);
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [vlog?.cover_path]);

  const hasStitched = Boolean(vlog?.stitched_path && signedStitchedUrl);

  // Reaction capsule state
  const [showReactionCapsule, setShowReactionCapsule] = useState(false);
  const heartScale = useSharedValue(1);

  // Bottom sheets
  const commentsSheetRef = useRef<BottomSheetModal>(null);
  const viewersSheetRef = useRef<BottomSheetModal>(null);
  const deleteCommentSheetRef = useRef<BottomSheetModal>(null);
  const deleteReplySheetRef = useRef<BottomSheetModal>(null);
  const moderationSheetRef = useRef<BottomSheetModal>(null);
  const reportSheetRef = useRef<BottomSheetModal>(null);

  const [selectedCommentIdToDelete, setSelectedCommentIdToDelete] = useState<string | null>(null);
  const [selectedReplyToDelete, setSelectedReplyToDelete] = useState<ReplyWithProfile | null>(null);
  const [replyCaptureMode, setReplyCaptureMode] = useState<'video' | 'selfie' | null>(null);
  const [viewingReply, setViewingReply] = useState<ReplyWithProfile | null>(null);
  const [moderationTarget, setModerationTarget] = useState<ModerationTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const blockMutation = useBlockUser();

  // Comment input state
  const [newCommentText, setNewCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  // Mark viewed and track vlog open on mount
  useEffect(() => {
    if (actualVlogId) {
      markViewedMutation.mutate(actualVlogId);
      void track('vlog_opened', { vlogId: actualVlogId });
    }
  }, [actualVlogId]);

  // Realtime comments subscription with 10s fallback
  useEffect(() => {
    if (!actualVlogId) return;

    const channel = supabase
      .channel(`vlog-comments-${actualVlogId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'comments',
          filter: `vlog_id=eq.${actualVlogId}`,
        },
        () => {
          void refetchComments();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [actualVlogId, refetchComments]);

  // Total clips
  const clipList = signedClips ?? [];
  const currentClipItem = clipList[currentClipIndex];
  const nextClipItem = clipList[currentClipIndex + 1];

  // Whether sharing is available: vlog loaded and has either stitched_path or at least 1 clip
  const canShare = Boolean(
    vlog &&
      (Boolean(vlog.stitched_path) ||
        (clips && clips.length > 0) ||
        (signedClips && signedClips.length > 0) ||
        (clipList && clipList.length > 0)),
  );

  // Calculate cumulative clip segments for stitched progress and seeks
  const clipSegments = useMemo(() => {
    const list = clips && clips.length > 0 ? clips : (clipList.map((sc) => sc.clip));
    if (!list || list.length === 0) return [];
    let cum = 0;
    return list.map((c, idx) => {
      const dur = (c.duration_sec && Number(c.duration_sec) > 0) ? Number(c.duration_sec) : 5;
      const start = cum;
      const end = start + dur;
      cum = end;
      return {
        clipIndex: idx,
        startTime: start,
        duration: dur,
        endTime: end,
      };
    });
  }, [clips, clipList]);

  const totalStitchedDuration = useMemo(() => {
    if (vlog?.duration_sec && Number(vlog.duration_sec) > 0) {
      return Number(vlog.duration_sec);
    }
    return clipSegments.length > 0 ? clipSegments[clipSegments.length - 1].endTime : 0;
  }, [vlog?.duration_sec, clipSegments]);

  // ─── Single Video Player (avoids overlapping hardware SurfaceViews on Android) ──
  const initialUrl = hasStitched ? (signedStitchedUrl ?? '') : (clipList[0]?.signedUrl ?? '');
  const player = useVideoPlayer(initialUrl, (p) => {
    p.loop = false;
  });

  // Pause player immediately on share and resume on close (if not on end card)
  const isSharingRef = useRef(false);

  const handleShare = useCallback(async () => {
    if (!canShare) return;
    isSharingRef.current = true;
    try {
      player.pause();
    } catch {
      // ignore
    }
    try {
      await performShare();
    } finally {
      isSharingRef.current = false;
      if (!isEnded) {
        try {
          player.play();
        } catch {
          // ignore
        }
      }
    }
  }, [canShare, player, performShare, isEnded]);

  const handleCancelShare = useCallback(() => {
    isSharingRef.current = false;
    cancelShare();
    if (!isEnded) {
      try {
        player.play();
      } catch {
        // ignore
      }
    }
  }, [cancelShare, isEnded, player]);

  const loadedUrlRef = useRef<string | null>(null);
  const currentClipUrl = clipList[currentClipIndex]?.signedUrl;

  const activeClip = clips?.[currentClipIndex] ?? currentClipItem?.clip;
  const activeOverlays = useMemo(() => {
    const raw = activeClip?.overlays as unknown as ClipOverlays | null | undefined;
    if (!raw || Array.isArray(raw)) return null;
    return raw;
  }, [activeClip?.overlays]);

  // ─── Synced Audio Players for Unstitched Playback (Voiceover + Music) ──────
  const [isHoldingPause, setIsHoldingPause] = useState(false);
  const [fallbackMusicUri, setFallbackMusicUri] = useState<string | null>(null);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      interruptionMode: 'mixWithOthers',
    }).catch(() => {});
  }, []);

  // Resolve local ambient track URI whenever an unstitched clip references a track without a remote file
  const activeMusicTrackId = activeClip?.music_track_id ?? null;
  const remoteMusicUrl = currentClipItem?.musicSignedUrl ?? null;

  useEffect(() => {
    if (hasStitched || isEnded || !activeMusicTrackId || remoteMusicUrl) {
      setFallbackMusicUri(null);
      return;
    }

    let cancelled = false;
    void getOrCreateAmbientTrackUri(activeMusicTrackId)
      .then((uri) => {
        if (!cancelled) setFallbackMusicUri(uri);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hasStitched, isEnded, activeMusicTrackId, remoteMusicUrl]);

  const voUrl = !hasStitched && !isEnded ? (currentClipItem?.voiceoverSignedUrl ?? null) : null;
  const musicUrl = !hasStitched && !isEnded ? (remoteMusicUrl ?? fallbackMusicUri) : null;

  const voPlayer = useAudioPlayer(voUrl);
  const musicPlayer = useAudioPlayer(musicUrl, { updateInterval: 200 });
  const voStatus = useAudioPlayerStatus(voPlayer);
  const musicStatus = useAudioPlayerStatus(musicPlayer);
  const lastVoKeyRef = useRef<string | null>(null);
  const lastMusicKeyRef = useRef<string | null>(null);

  // Apply original clip audio volume in unstitched playback
  useEffect(() => {
    try {
      if (!hasStitched && activeOverlays?.originalVolume !== undefined) {
        player.volume = activeOverlays.originalVolume;
      } else {
        player.volume = 1.0;
      }
    } catch {
      // Ignore if player isn't ready yet
    }
  }, [hasStitched, activeOverlays?.originalVolume, player]);

  // Seek & start voiceover once loaded when clip changes
  useEffect(() => {
    if (!voUrl || hasStitched || isEnded) {
      try {
        voPlayer.pause();
      } catch {
        // Ignore
      }
      lastVoKeyRef.current = null;
      return;
    }
    if (!voStatus.isLoaded) return;

    const key = `${currentClipIndex}:${voUrl}`;
    try {
      voPlayer.volume = 1.0;
      if (lastVoKeyRef.current !== key) {
        lastVoKeyRef.current = key;
        void voPlayer.seekTo(0).catch(() => {});
      }
      if (!isHoldingPause && !voPlayer.playing) {
        voPlayer.play();
      }
    } catch {
      // Ignore
    }
  }, [voUrl, voStatus.isLoaded, currentClipIndex, hasStitched, isEnded, isHoldingPause, voPlayer]);

  // Seek & start music track once loaded when clip changes
  useEffect(() => {
    if (!musicUrl || hasStitched || isEnded) {
      try {
        musicPlayer.pause();
      } catch {
        // Ignore
      }
      lastMusicKeyRef.current = null;
      return;
    }
    if (!musicStatus.isLoaded) return;

    const musicStartSec = activeOverlays?.musicStartSec ?? 0;
    const key = `${currentClipIndex}:${musicUrl}:${musicStartSec}`;
    try {
      musicPlayer.loop = true;
      musicPlayer.volume = activeOverlays?.musicVolume ?? 0.5;
      if (lastMusicKeyRef.current !== key) {
        lastMusicKeyRef.current = key;
        const seekOffset =
          musicStatus.duration > 0
            ? Math.min(musicStartSec, Math.max(0, musicStatus.duration - 1))
            : musicStartSec;
        void musicPlayer.seekTo(seekOffset).catch(() => {});
      }
      if (!isHoldingPause && !musicPlayer.playing) {
        musicPlayer.play();
      }
    } catch {
      // Ignore
    }
  }, [
    musicUrl,
    musicStatus.isLoaded,
    musicStatus.duration,
    currentClipIndex,
    hasStitched,
    isEnded,
    isHoldingPause,
    activeOverlays?.musicVolume,
    activeOverlays?.musicStartSec,
    musicPlayer,
  ]);

  // Pause/resume synced audio on hold gesture or vlog end without re-seeking
  useEffect(() => {
    if (isHoldingPause || isEnded || hasStitched) {
      try {
        voPlayer.pause();
        musicPlayer.pause();
      } catch {
        // Ignore
      }
    } else {
      try {
        if (voUrl && voStatus.isLoaded && !voPlayer.playing) voPlayer.play();
        if (musicUrl && musicStatus.isLoaded && !musicPlayer.playing) musicPlayer.play();
      } catch {
        // Ignore
      }
    }
  }, [
    isHoldingPause,
    isEnded,
    hasStitched,
    voUrl,
    musicUrl,
    voStatus.isLoaded,
    musicStatus.isLoaded,
    voPlayer,
    musicPlayer,
  ]);

  // ─── Controls Visibility & Inactivity Timer ────────────────────────────────
  // ─── HUD touch guard — prevents the tap-to-skip handler from firing when
  //     any HUD button is pressed (Android touch bubbling workaround).
  const lastHudTouchAtRef = useRef<number>(0);

  const controlsOpacity = useSharedValue(1);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTransitioningRef = useRef(false);

  const pauseAllMedia = useCallback(() => {
    try {
      player.pause();
    } catch {}
    try {
      voPlayer.pause();
    } catch {}
    try {
      musicPlayer.pause();
    } catch {}
  }, [player, voPlayer, musicPlayer]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        pauseAllMedia();
      };
    }, [pauseAllMedia]),
  );

  const startControlsTimer = useCallback(() => {
    if (showReactionCapsule) return;
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsOpacity.value = withTiming(1, { duration: 200 });

    controlsTimerRef.current = setTimeout(() => {
      if (!showReactionCapsule) {
        controlsOpacity.value = withTiming(0, { duration: 400 });
      }
    }, 2000);
  }, [controlsOpacity, showReactionCapsule]);

  useEffect(() => {
    if (showReactionCapsule) {
      if (controlsTimerRef.current) {
        clearTimeout(controlsTimerRef.current);
        controlsTimerRef.current = null;
      }
      controlsOpacity.value = withTiming(1, { duration: 150 });
    } else {
      startControlsTimer();
    }
    return () => {
      if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    };
  }, [showReactionCapsule, startControlsTimer, controlsOpacity]);

  const showControlsTemporarily = useCallback(() => {
    startControlsTimer();
  }, [startControlsTimer]);

  // ─── Navigation Between Clips ──────────────────────────────────────────────
  const goToNextClip = useCallback(() => {
    if (isSharingRef.current || isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    setTimeout(() => {
      isTransitioningRef.current = false;
    }, 250);

    if (hasStitched && clipSegments.length > 0) {
      if (currentClipIndex < clipSegments.length - 1) {
        const nextSeg = clipSegments[currentClipIndex + 1];
        player.currentTime = nextSeg.startTime;
        setCurrentClipIndex(currentClipIndex + 1);
        setCurrentProgress(0);
        startControlsTimer();
      } else {
        setIsEnded(true);
        pauseAllMedia();
        void track('vlog_completed', { vlogId: actualVlogId, totalClips: clipSegments.length });
      }
      return;
    }

    if (currentClipIndex < clipList.length - 1) {
      setCurrentClipIndex((prev) => prev + 1);
      setCurrentProgress(0);
      startControlsTimer();
    } else {
      setIsEnded(true);
      pauseAllMedia();
      void track('vlog_completed', { vlogId: actualVlogId, totalClips: clipList.length });
    }
  }, [hasStitched, clipSegments, currentClipIndex, clipList.length, player, startControlsTimer, actualVlogId, pauseAllMedia]);

  const goToPrevClip = useCallback(() => {
    if (isSharingRef.current || isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    setTimeout(() => {
      isTransitioningRef.current = false;
    }, 250);

    if (hasStitched && clipSegments.length > 0) {
      const curSeg = clipSegments[currentClipIndex];
      if (curSeg && (player.currentTime - curSeg.startTime) > 1.5) {
        player.currentTime = curSeg.startTime;
        setCurrentProgress(0);
        player.play();
      } else if (currentClipIndex > 0) {
        const prevSeg = clipSegments[currentClipIndex - 1];
        player.currentTime = prevSeg.startTime;
        setCurrentClipIndex(currentClipIndex - 1);
        setCurrentProgress(0);
        startControlsTimer();
      }
      return;
    }

    if (player.currentTime > 1.5) {
      player.currentTime = 0;
      setCurrentProgress(0);
      player.play();
      try {
        if (voUrl && voStatus.isLoaded) {
          void voPlayer.seekTo(0).catch(() => {});
          voPlayer.play();
        }
        if (musicUrl && musicStatus.isLoaded) {
          const offset = activeOverlays?.musicStartSec ?? 0;
          const clampedOffset =
            musicStatus.duration > 0
              ? Math.min(offset, Math.max(0, musicStatus.duration - 1))
              : offset;
          void musicPlayer.seekTo(clampedOffset).catch(() => {});
          musicPlayer.play();
        }
      } catch {
        // Ignore
      }
    } else if (currentClipIndex > 0) {
      setCurrentClipIndex((prev) => prev - 1);
      setCurrentProgress(0);
      startControlsTimer();
    }
  }, [hasStitched, clipSegments, currentClipIndex, player, startControlsTimer, voUrl, musicUrl, voStatus.isLoaded, musicStatus.isLoaded, musicStatus.duration, voPlayer, musicPlayer, activeOverlays?.musicStartSec]);

  const handleRestartVlog = useCallback(async () => {
    lastVoKeyRef.current = null;
    lastMusicKeyRef.current = null;
    setCurrentClipIndex(0);
    setCurrentProgress(0);
    setIsEnded(false);
    startControlsTimer();

    if (hasStitched && signedStitchedUrl) {
      player.currentTime = 0;
      player.play();
      return;
    }

    const firstUrl = clipList[0]?.signedUrl;
    if (firstUrl) {
      loadedUrlRef.current = firstUrl;
      try {
        await player.replaceAsync({ uri: firstUrl });
        player.play();
      } catch {
        player.play();
      }
    }
  }, [hasStitched, signedStitchedUrl, clipList, player, startControlsTimer]);

  const cachedLocalUriMapRef = useRef<Map<string, string>>(new Map());

  // Background pre-cache next clip to avoid buffering pauses (for fallback clip-by-clip)
  useEffect(() => {
    if (hasStitched || !nextClipItem?.signedUrl || isEnded) return;
    const nextUrl = nextClipItem.signedUrl;
    const clipId = nextClipItem.clip.id;
    const localTarget = `${LegacyFileSystem.cacheDirectory}clip_${clipId}.mp4`;

    if (cachedLocalUriMapRef.current.has(nextUrl)) return;

    let isMounted = true;
    void LegacyFileSystem.downloadAsync(nextUrl, localTarget)
      .then((res) => {
        if (isMounted && res.status === 200) {
          cachedLocalUriMapRef.current.set(nextUrl, res.uri);
        }
      })
      .catch(() => {
        // Non-critical background pre-cache failure
      });

    return () => {
      isMounted = false;
    };
  }, [hasStitched, nextClipItem, isEnded]);

  // Load / switch media with replaceAsync asynchronously
  useEffect(() => {
    if (hasStitched && signedStitchedUrl) {
      if (loadedUrlRef.current === signedStitchedUrl) return;
      loadedUrlRef.current = signedStitchedUrl;
      void (async () => {
        const cached = (await getCachedVideoUri(signedStitchedUrl)) || signedStitchedUrl;
        void player.replaceAsync({ uri: cached }).then(() => {
          player.play();
        }).catch((err) => {
          console.warn('[VlogPlayer] Error loading stitched vlog:', err);
        });
        // Cache stitched vlog for fast future playback
        void prefetchVideo(signedStitchedUrl);
      })();
      return;
    }

    if (!currentClipUrl || isEnded) return;
    if (loadedUrlRef.current === currentClipUrl) return;

    loadedUrlRef.current = currentClipUrl;
    let isCancelled = false;

    const loadAndPlay = async () => {
      try {
        const cached =
          (await getCachedVideoUri(currentClipUrl)) ||
          cachedLocalUriMapRef.current.get(currentClipUrl) ||
          currentClipUrl;
        await player.replaceAsync({ uri: cached });
        if (!isCancelled) {
          player.play();
        }
        // Pre-fetch next clip
        if (nextClipItem?.signedUrl) {
          void prefetchVideo(nextClipItem.signedUrl);
        }
      } catch (err) {
        console.warn('[VlogPlayer] Error in replaceAsync:', err);
      }
    };

    void loadAndPlay();

    return () => {
      isCancelled = true;
    };
  }, [hasStitched, signedStitchedUrl, currentClipUrl, player, isEnded]);

  // Track progress & auto-advance (with buffering guard)
  useEffect(() => {
    if (isEnded) return;

    const interval = setInterval(() => {
      try {
        if (isSharingRef.current) return;

        // Buffering guard: do not advance timer or auto-advance until the video is actually ready or playing
        const isReadyOrPlaying =
          player.status === 'readyToPlay' || player.playing || player.currentTime > 0.05;
        if (!isReadyOrPlaying) return;

        const cur = player.currentTime;
        const dur = player.duration;

        if (hasStitched && clipSegments.length > 0) {
          setElapsedPlaybackSec(cur);
          let activeIdx = 0;
          for (let i = 0; i < clipSegments.length; i++) {
            if (cur >= clipSegments[i].startTime - 0.05) {
              activeIdx = i;
            }
          }
          const currentSeg = clipSegments[activeIdx];
          if (currentSeg) {
            const frac = Math.min(Math.max((cur - currentSeg.startTime) / currentSeg.duration, 0), 1);
            setCurrentClipIndex(activeIdx);
            setCurrentProgress(frac);
          }

          const targetEnd = dur > 0 ? dur : totalStitchedDuration;
          if (cur >= targetEnd - 0.15 && targetEnd > 0.5) {
            setIsEnded(true);
            player.pause();
            void track('vlog_completed', { vlogId: actualVlogId, totalClips: clipSegments.length });
          }
        } else if (clipList.length > 0) {
          const priorDuration = clipSegments[currentClipIndex]?.startTime ?? 0;
          setElapsedPlaybackSec(priorDuration + cur);

          const clipEndTrim =
            vlog?.use_magic_cut && activeClip?.trim_end_sec
              ? Number(activeClip.trim_end_sec)
              : null;

          if (dur > 0) {
            const effectiveEnd = clipEndTrim && clipEndTrim > 0 ? Math.min(dur, clipEndTrim) : dur;
            const frac = Math.min(Math.max(cur / effectiveEnd, 0), 1);
            setCurrentProgress(frac);

            // Auto-advance when clip (or magic cut window) finishes
            if (cur >= effectiveEnd - 0.15 && effectiveEnd > 0.5) {
              goToNextClip();
            }
          }
        }
      } catch {
        // Player status not ready yet
      }
    }, 50);

    return () => clearInterval(interval);
  }, [player, isEnded, hasStitched, clipSegments, totalStitchedDuration, clipList.length, actualVlogId, goToNextClip]);

  // ─── Gesture Handlers (all with .runOnJS(true) to avoid Worklets warning) ───
  const handlePressAndHoldStart = useCallback(() => {
    setIsHoldingPause(true);
    player.pause();
    controlsOpacity.value = withTiming(0, { duration: 150 });
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
  }, [player, controlsOpacity]);

  const handlePressAndHoldEnd = useCallback(() => {
    setIsHoldingPause(false);
    player.play();
    startControlsTimer();
  }, [player, startControlsTimer]);

  const handleTap = useCallback((x: number) => {
    // Swallow tap if a HUD button was pressed within the last 400 ms
    if (Date.now() - lastHudTouchAtRef.current < 400) return;
    setShowReactionCapsule(false);

    if (x > (2 * SCREEN_WIDTH) / 3) {
      goToNextClip();
    } else if (x < SCREEN_WIDTH / 3) {
      goToPrevClip();
    } else {
      showControlsTemporarily();
    }
  }, [goToNextClip, goToPrevClip, showControlsTemporarily]);

  const tapGesture = Gesture.Tap()
    .runOnJS(true)
    .maxDuration(250)
    .onEnd((e) => {
      handleTap(e.x);
    });

  const longPressGesture = Gesture.LongPress()
    .runOnJS(true)
    .minDuration(250)
    .onStart(() => {
      handlePressAndHoldStart();
    })
    .onEnd(() => {
      handlePressAndHoldEnd();
    });

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY([-15, 15])
    .onEnd((e) => {
      if (e.translationY > 80) {
        // Swipe down to close
        router.back();
      } else if (e.translationY < -60) {
        // Swipe up to open comments
        commentsSheetRef.current?.present();
      }
    });

  const composedGestures = Gesture.Simultaneous(
    panGesture,
    Gesture.Race(longPressGesture, tapGesture),
  );

  // ─── Reactions Logic ───────────────────────────────────────────────────────
  const [optimisticReaction, setOptimisticReaction] = useState<{ emoji: string | null } | null>(null);

  useEffect(() => {
    setOptimisticReaction(null);
  }, [reactions]);

  const myReaction = useMemo(() => {
    return reactions.find((r) => r.user_id === myProfile?.id);
  }, [reactions, myProfile?.id]);

  const effectiveEmoji = optimisticReaction !== null ? optimisticReaction.emoji : myReaction?.emoji;
  const isHearted = effectiveEmoji === 'heart';

  const heartCount = useMemo(() => {
    const baseCount = reactions.filter((r) => r.emoji === 'heart').length;
    if (optimisticReaction === null) return baseCount;
    const wasHearted = myReaction?.emoji === 'heart';
    if (optimisticReaction.emoji === 'heart' && !wasHearted) return baseCount + 1;
    if (optimisticReaction.emoji !== 'heart' && wasHearted) return Math.max(0, baseCount - 1);
    return baseCount;
  }, [reactions, optimisticReaction, myReaction]);

  const triggerReactionAnimation = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    heartScale.value = withSequence(
      withTiming(1.1, { duration: 120 }),
      withTiming(1, { duration: 150 }),
    );
  };

  const handleTapHeart = () => {
    lastHudTouchAtRef.current = Date.now();
    triggerReactionAnimation();
    if (isHearted) {
      setOptimisticReaction({ emoji: null });
      unreactMutation.mutate(
        { vlogId: actualVlogId, emoji: 'heart' },
        { onError: () => setOptimisticReaction(null) },
      );
    } else {
      setOptimisticReaction({ emoji: 'heart' });
      reactMutation.mutate(
        { vlogId: actualVlogId, emoji: 'heart' },
        { onError: () => setOptimisticReaction(null) },
      );
      void track('reaction_added', { vlogId: actualVlogId, reactionType: 'heart' });
    }
  };

  const handleSelectReaction = (key: string) => {
    setShowReactionCapsule(false);
    triggerReactionAnimation();
    if (effectiveEmoji === key) {
      setOptimisticReaction({ emoji: null });
      unreactMutation.mutate(
        { vlogId: actualVlogId, emoji: key },
        { onError: () => setOptimisticReaction(null) },
      );
    } else {
      setOptimisticReaction({ emoji: key });
      reactMutation.mutate(
        { vlogId: actualVlogId, emoji: key },
        { onError: () => setOptimisticReaction(null) },
      );
      void track('reaction_added', { vlogId: actualVlogId, reactionType: key });
    }
  };

  // ─── Comment Posting & Deletion ────────────────────────────────────────────
  const handlePostComment = async () => {
    const text = newCommentText.trim();
    if (!text || isSubmittingComment) return;

    setIsSubmittingComment(true);
    try {
      await addCommentMutation.mutateAsync({ vlogId: actualVlogId, body: text });
      void track('comment_added', { vlogId: actualVlogId });
      setNewCommentText('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setToastMessage("Couldn't post comment.");
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleConfirmDeleteComment = async () => {
    if (!selectedCommentIdToDelete) return;
    try {
      await deleteCommentMutation.mutateAsync({
        commentId: selectedCommentIdToDelete,
        vlogId: actualVlogId,
      });
      deleteCommentSheetRef.current?.dismiss();
      setSelectedCommentIdToDelete(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setToastMessage("Couldn't delete comment.");
    }
  };

  // ─── @mention Autocomplete & Replies Logic ─────────────────────────────────
  const mentionQuery = useMemo(() => {
    const match = newCommentText.match(/(?:^|\s)@([a-z0-9_.]*)$/i);
    return match ? match[1].toLowerCase() : null;
  }, [newCommentText]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    return groupMembers.filter((m) => {
      if (m.user_id === myProfile?.id || blockedIds.includes(m.user_id)) {
        return false;
      }
      const uname = (m.profile?.username ?? '').toLowerCase();
      const name = (m.profile?.name ?? '').toLowerCase();
      if (!uname) return false;
      return uname.includes(mentionQuery) || name.includes(mentionQuery);
    });
  }, [mentionQuery, groupMembers, myProfile?.id, blockedIds]);

  const handleInsertMention = (username: string) => {
    void Haptics.selectionAsync().catch(() => {});
    const replaced = newCommentText.replace(
      /(^|\s)@([a-z0-9_.]*)$/i,
      `$1@${username} `,
    );
    setNewCommentText(replaced);
  };

  const openReplyCapture = (mode: 'video' | 'selfie') => {
    void Haptics.selectionAsync().catch(() => {});
    setShowReactionCapsule(false);
    pauseAllMedia();
    setReplyCaptureMode(mode);
  };

  const closeReplyCapture = () => {
    setReplyCaptureMode(null);
    if (!isEnded) {
      try {
        player.play();
      } catch {
        // ignore
      }
    }
  };

  const handleSubmitReply = async (localUri: string, mode: 'video' | 'selfie') => {
    if (!vlog?.group_id || !actualVlogId) return;
    try {
      await uploadReplyMutation.mutateAsync({
        groupId: vlog.group_id,
        vlogId: actualVlogId,
        kind: mode,
        localUri,
      });
      setToastMessage(mode === 'video' ? 'Video reply sent.' : 'Selfie sent.');
    } catch (err: unknown) {
      setToastMessage(
        err instanceof Error ? err.message : 'Could not upload reply.',
      );
      throw err;
    }
  };

  const handleConfirmDeleteReply = async (target?: ReplyWithProfile | null) => {
    const reply = target ?? selectedReplyToDelete;
    if (!reply) return;
    try {
      await deleteReplyMutation.mutateAsync({
        replyId: reply.id,
        storagePath: reply.storage_path,
        vlogId: actualVlogId,
      });
      deleteReplySheetRef.current?.dismiss();
      setSelectedReplyToDelete(null);
      if (viewingReply?.id === reply.id) setViewingReply(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setToastMessage("Couldn't delete reply.");
    }
  };

  const renderReplyBubbles = () => {
    if (replies.length === 0) return null;
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.repliesBubbleStrip}
      >
        {replies.map((r) => {
          const isMine = r.user_id === myProfile?.id;
          const thumbUri =
            r.kind === 'selfie' && r.signedUrl
              ? r.signedUrl
              : r.profile?.avatar_url ?? undefined;
          return (
            <Pressable
              key={r.id}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                try {
                  player.pause();
                } catch {
                  // ignore
                }
                setViewingReply(r);
              }}
              onLongPress={() => {
                if (!isMine) return;
                void Haptics.selectionAsync().catch(() => {});
                setSelectedReplyToDelete(r);
                deleteReplySheetRef.current?.present();
              }}
              style={styles.replyBubble}
            >
              <Avatar
                uri={thumbUri}
                name={r.profile?.name ?? 'Member'}
                size={46}
              />
              <View style={styles.replyBubbleBadge}>
                <Feather
                  name={r.kind === 'video' ? 'play' : 'camera'}
                  size={10}
                  color={Colors.textPrimary}
                />
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  };

  // ─── Moderation Actions ─────────────────────────────────────────────────────
  const handleOpenVlogModeration = () => {
    void Haptics.selectionAsync().catch(() => {});
    setModerationTarget({
      type: 'vlog',
      id: actualVlogId,
      reportedUserId: vlog?.user_id,
      userName: vlog?.profiles?.name ?? 'Friend',
    });
    moderationSheetRef.current?.present();
  };

  const handleModerationReportPress = () => {
    if (!moderationTarget) return;
    setReportTarget({
      type: moderationTarget.type,
      id: moderationTarget.id,
      reportedUserId: moderationTarget.reportedUserId,
      name: moderationTarget.userName,
    });
    reportSheetRef.current?.present();
  };

  const handleModerationBlockPress = async (target: ModerationTarget) => {
    if (!target.reportedUserId) return;
    try {
      await blockMutation.mutateAsync(target.reportedUserId);
      setToastMessage(`${target.userName ?? 'User'} blocked.`);
      if (target.type === 'vlog') {
        setTimeout(() => router.back(), 300);
      }
    } catch {
      setToastMessage('Couldn’t block user.');
    }
  };

  // ─── Time Formatting ───────────────────────────────────────────────────────
  const filmedTimeText = useMemo(() => {
    if (!activeClip?.recorded_at) return '';
    const d = new Date(activeClip.recorded_at);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }, [activeClip?.recorded_at]);

  // Animated styles (NO dependency arrays on native)
  const animatedControlsStyle = useAnimatedStyle(() => ({
    opacity: controlsOpacity.value,
  }));

  const animatedHeartStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const activeSubtitleText = useMemo(() => {
    if (!ccEnabled || subtitleCues.length === 0) return '';
    const match = subtitleCues.find(
      (cue) => elapsedPlaybackSec >= cue.startSec && elapsedPlaybackSec <= cue.endSec,
    );
    return match?.text ?? '';
  }, [ccEnabled, subtitleCues, elapsedPlaybackSec]);

  // ─── Loading & Error States ────────────────────────────────────────────────
  const isPlaybackMediaLoading = vlogLoading || (!vlog?.stitched_path && (clipsLoading || signedLoading));
  if (isPlaybackMediaLoading) {
    return (
      <View style={styles.centerFallback}>
        <Skeleton width="100%" height={SCREEN_HEIGHT} borderRadius={0} />
      </View>
    );
  }

  if (vlogError || !vlog || isVloggerBlocked) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <AppText variant="headline" style={styles.errorText}>
          {isVloggerBlocked ? 'This vlog is not available.' : "Couldn't load vlog."}
        </AppText>
        <PrimaryButton
          label={isVloggerBlocked ? 'Back' : 'Try again'}
          onPress={isVloggerBlocked ? () => router.back() : () => refetchVlog()}
          style={styles.errorButton}
        />
      </SafeAreaView>
    );
  }

  const authorName = vlog.profiles?.name ?? 'Friend';
  const authorAvatar = vlog.profiles?.avatar_url;
  const showEndCard = isEnded;

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* ─── FULL-SCREEN VIDEO PLAYER & BUFFERING BACKDROP ────────────────── */}
      <View style={StyleSheet.absoluteFill}>
        {vlogCoverUrl || currentClipItem?.thumbSignedUrl ? (
          <Image
            source={{ uri: vlogCoverUrl || currentClipItem?.thumbSignedUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : null}
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
          nativeControls={false}
        />
        {/* Text sticker overlays — hidden once the end card is shown */}
        {!showEndCard && <ClipOverlayView overlays={!hasStitched ? activeOverlays : null} />}
      </View>

      {/* ─── BLACK END CARD ─────────────────────────────────────────────────── */}
      {showEndCard ? (
        <SafeAreaView style={styles.endCardContainer}>
          <View style={styles.endCardTop}>
            <IconButton onPress={() => router.back()}>
              <AppText variant="title2" style={styles.closeIcon}>✕</AppText>
            </IconButton>
          </View>

          <View style={styles.endCardCenter}>
            <View style={styles.endCardAvatarRing}>
              <Avatar uri={authorAvatar ?? undefined} name={authorName} size={84} />
            </View>
            <AppText variant="largeTitle" style={styles.endCardTitle}>
              {`That was ${authorName}'s day.`}
            </AppText>
            {replies.length > 0 && (
              <View style={styles.endCardRepliesWrap}>
                <AppText variant="caption" color="secondary" style={styles.endCardRepliesLabel}>
                  REPLIES
                </AppText>
                {renderReplyBubbles()}
              </View>
            )}
          </View>

          <View style={[styles.endCardBottom, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <PrimaryButton label="Watch Again" onPress={handleRestartVlog} />
            {canShare && (
              <View style={{ marginTop: Spacing.s, alignItems: 'center' }}>
                <TextButton label="Share" onPress={handleShare} />
              </View>
            )}
          </View>
        </SafeAreaView>
      ) : (
        /* ─── STORIES: middle video gesture layer + HUD overlays ───── */
        <>
          {/* Middle video tap-to-skip touch layer — sits completely between top HUD and bottom HUD */}
          <GestureDetector gesture={composedGestures}>
            <View
              style={[
                styles.gestureLayer,
                {
                  top: insets.top + 90,
                  bottom: insets.bottom + 110,
                },
              ]}
            />
          </GestureDetector>

          {/* Top HUD overlay — zIndex 10, pointer-events pass-through on the frame */}
          <Animated.View
            style={[styles.hudTop, { paddingTop: Math.max(insets.top, Spacing.xs) }, animatedControlsStyle]}
            pointerEvents="box-none"
          >
            {/* Segmented Progress Bar */}
            <SegmentedProgress
              total={hasStitched && clipSegments.length > 0 ? clipSegments.length : clipList.length}
              filled={currentClipIndex}
              activeProgress={currentProgress}
              style={styles.segmentedProgress}
            />

            {/* Header Info */}
            <View style={styles.headerRow}>
              <View style={styles.authorGroup}>
                <Avatar uri={authorAvatar ?? undefined} name={authorName} size={34} />
                <View style={styles.authorText}>
                  <AppText variant="headline" style={styles.authorName}>
                    {authorName}
                  </AppText>
                  <View style={styles.authorSubRow}>
                    {filmedTimeText ? (
                      <AppText variant="caption" color="secondary">
                        {filmedTimeText}
                      </AppText>
                    ) : null}
                    {activeClip?.source === 'gallery' ? (
                      <AppText variant="caption" color="secondary" style={styles.galleryBadge}>
                        {filmedTimeText ? ' · from gallery' : 'from gallery'}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Right Header: CC + "Seen by" + Share (for author) / "…" (for viewer) + Close */}
              <View style={styles.headerRight}>
                <Pressable
                  onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    setCcEnabled((prev) => !prev);
                  }}
                  accessibilityLabel="Toggle subtitles"
                  accessibilityRole="button"
                  accessibilityHint="Toggles subtitles on or off"
                  style={[
                    styles.ccBadge,
                    ccEnabled && styles.ccBadgeActive,
                  ]}
                >
                  <AppText
                    variant="caption"
                    style={[
                      styles.ccText,
                      ccEnabled && styles.ccTextActive,
                    ]}
                  >
                    CC
                  </AppText>
                </Pressable>

                {isMe && (
                  <Pressable
                    onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      pauseAllMedia();
                      viewersSheetRef.current?.present();
                    }}
                    style={styles.seenBadge}
                  >
                    <Feather name="eye" size={14} color={Colors.textSecondary} />
                    <AppText variant="caption" color="secondary" style={styles.seenText}>
                      {viewers.length}
                    </AppText>
                  </Pressable>
                )}

                {/* Share icon: unconditionally rendered whenever vlog is loaded and canShare */}
                {canShare && (
                  <IconButton
                    onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
                    onPress={handleShare}
                    accessibilityLabel="Share vlog"
                  >
                    <Feather name="share" size={18} color={Colors.textPrimary} />
                  </IconButton>
                )}

                {!isMe && (
                  <IconButton
                    onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
                    onPress={handleOpenVlogModeration}
                    accessibilityLabel="More options"
                  >
                    <Feather name="more-horizontal" size={20} color={Colors.textPrimary} />
                  </IconButton>
                )}

                <IconButton
                  onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
                  onPress={() => router.back()}
                >
                  <AppText variant="headline" style={styles.closeIcon}>✕</AppText>
                </IconButton>
              </View>
            </View>
          </Animated.View>

          {/* Caption / subtitle overlay — zIndex 10, pointer-events pass-through */}
          <Animated.View
            style={[styles.hudCaption, { bottom: Math.max(insets.bottom + 64, 100) }, animatedControlsStyle]}
            pointerEvents="box-none"
          >
            {ccEnabled && activeSubtitleText ? (
              <View style={styles.subtitlePill}>
                <AppText variant="subhead" style={styles.subtitleText}>
                  {activeSubtitleText}
                </AppText>
              </View>
            ) : null}
            {vlog.caption ? (
              <AppText variant="body" style={styles.captionText}>
                {vlog.caption}
              </AppText>
            ) : null}
          </Animated.View>

          {/* Bottom HUD overlay — zIndex 10, pointer-events pass-through on the frame */}
          <Animated.View
            style={[styles.hudBottom, { paddingBottom: Math.max(insets.bottom, Spacing.s) }, animatedControlsStyle]}
            pointerEvents="box-none"
          >
            {/* Frosted "Reply to {Name}" Field */}
            <Pressable
              onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                pauseAllMedia();
                commentsSheetRef.current?.present();
              }}
              style={styles.replyButton}
            >
              <BlurView intensity={70} tint="dark" style={styles.replyBlur}>
                <AppText variant="subhead" color="secondary">
                  {`Reply to ${authorName}...`}
                </AppText>
              </BlurView>
            </Pressable>

            {/* Reply with 5-sec front-camera video */}
            <Pressable
              onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
              onPress={() => openReplyCapture('video')}
              accessibilityLabel="Reply with video"
              style={styles.videoReplyButton}
            >
              <BlurView intensity={70} tint="dark" style={styles.videoReplyBlur}>
                <Feather name="video" size={18} color={Colors.textPrimary} />
              </BlurView>
            </Pressable>

            {/* Heart Line Icon with Long-press Capsule */}
            <View style={styles.reactionAnchor}>
              <Pressable
                hitSlop={14}
                onPressIn={() => { lastHudTouchAtRef.current = Date.now(); }}
                onPress={handleTapHeart}
                onLongPress={() => {
                  lastHudTouchAtRef.current = Date.now();
                  void Haptics.selectionAsync().catch(() => {});
                  setShowReactionCapsule(true);
                }}
                style={styles.heartButton}
              >
                <Animated.View style={animatedHeartStyle}>
                  <Feather
                    name="heart"
                    size={heartCount > 0 ? 22 : 26}
                    color={
                      isHearted
                        ? '#FF3B30'
                        : Colors.textPrimary
                    }
                  />
                  {heartCount > 0 && (
                    <AppText
                      variant="caption"
                      style={[
                        styles.heartCountText,
                        { color: isHearted ? '#FF3B30' : Colors.textPrimary },
                      ]}
                    >
                      {heartCount}
                    </AppText>
                  )}
                </Animated.View>
              </Pressable>

              {/* Frosted Capsule with 4 Line Icons */}
              {showReactionCapsule ? (
                <View style={styles.capsuleWrapper}>
                  <BlurView intensity={90} tint="dark" style={styles.reactionCapsule}>
                    {REACTION_ICONS.map((item) => {
                      const isSelected = effectiveEmoji === item.key;
                      return (
                        <Pressable
                          key={item.key}
                          onPress={() => handleSelectReaction(item.key)}
                          onLongPress={() => openReplyCapture('selfie')}
                          accessibilityLabel={`React with ${item.key}`}
                          accessibilityRole="button"
                          style={styles.capsuleIconPressable}
                        >
                          {item.family === 'Feather' ? (
                            <Feather
                              name={item.outline as any}
                              size={22}
                              color={isSelected ? item.color : Colors.textPrimary}
                            />
                          ) : (
                            <Ionicons
                              name={(isSelected ? item.filled : item.outline) as any}
                              size={24}
                              color={isSelected ? item.color : Colors.textPrimary}
                            />
                          )}
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => openReplyCapture('selfie')}
                      accessibilityLabel="React with a selfie"
                      style={styles.capsuleIconPressable}
                    >
                      <Feather name="camera" size={20} color={Colors.textPrimary} />
                    </Pressable>
                  </BlurView>
                </View>
              ) : null}
            </View>
          </Animated.View>
        </>
      )}

      {/* ─── COMMENTS BOTTOM SHEET ─────────────────────────────────────────── */}
      <Sheet
        ref={commentsSheetRef}
        snapPoints={['65%', '90%']}
        index={0}
        enablePanDownToClose={true}
        onDismiss={() => {
          if (!isEnded) player.play();
        }}
      >
        <View style={styles.sheetHeader}>
          <AppText variant="title2">Comments</AppText>
          <AppText variant="footnote" color="secondary">
            {`${comments.length} ${comments.length === 1 ? 'comment' : 'comments'}`}
          </AppText>
        </View>

        {replies.length > 0 && (
          <View style={styles.sheetRepliesRow}>{renderReplyBubbles()}</View>
        )}

        <BottomSheetScrollView style={styles.commentsList}>
          {comments.length === 0 ? (
            <View style={styles.emptyComments}>
              <AppText variant="body" color="secondary">
                No comments yet. Say something.
              </AppText>
            </View>
          ) : (
            comments.map((c) => {
              const isMine = c.user_id === myProfile?.id;
              const commenterName = c.profiles?.name ?? 'Member';
              const commenterAvatar = c.profiles?.avatar_url;
              const dateText = new Date(c.created_at).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              });

              return (
                <Pressable
                  key={c.id}
                  onLongPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    if (isMine) {
                      setSelectedCommentIdToDelete(c.id);
                      deleteCommentSheetRef.current?.present();
                    } else {
                      setModerationTarget({
                        type: 'comment',
                        id: c.id,
                        reportedUserId: c.user_id,
                        userName: commenterName,
                      });
                      moderationSheetRef.current?.present();
                    }
                  }}
                  style={styles.commentRow}
                >
                  <Avatar uri={commenterAvatar ?? undefined} name={commenterName} size={32} />
                  <View style={styles.commentContent}>
                    <View style={styles.commentTopRow}>
                      <AppText variant="headline" style={styles.commentAuthor}>
                        {commenterName}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {dateText}
                      </AppText>
                    </View>
                    <AppText variant="body" style={styles.commentBody}>
                      {c.body}
                    </AppText>
                  </View>
                </Pressable>
              );
            })
          )}
        </BottomSheetScrollView>

        {/* @mention autocomplete strip */}
        {mentionCandidates.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.mentionStrip}
          >
            {mentionCandidates.map((m) => (
              <Pressable
                key={m.user_id}
                onPress={() => handleInsertMention(m.profile?.username ?? '')}
                style={styles.mentionChip}
              >
                <AppText variant="footnote" style={styles.mentionChipText}>
                  @{m.profile?.username}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* Comment Input */}
        <View style={styles.commentInputRow}>
          <BottomSheetTextInput
            style={styles.commentTextInput}
            placeholder="Add a comment..."
            placeholderTextColor={Colors.textSecondary}
            value={newCommentText}
            onChangeText={setNewCommentText}
            maxLength={500}
          />
          <Pressable
            onPress={handlePostComment}
            disabled={!newCommentText.trim() || isSubmittingComment}
            style={[
              styles.sendCommentButton,
              !newCommentText.trim() && { opacity: 0.4 },
            ]}
          >
            <Feather name="arrow-up" size={20} color={Colors.black} />
          </Pressable>
        </View>
      </Sheet>

      {/* ─── SEEN BY BOTTOM SHEET (Vlogger only) ───────────────────────────── */}
      <Sheet
        ref={viewersSheetRef}
        snapPoints={['50%']}
        onDismiss={() => {
          if (!isEnded) player.play();
        }}
      >
        <View style={styles.sheetHeader}>
          <AppText variant="title2">Seen by</AppText>
          <AppText variant="footnote" color="secondary">
            {`${viewers.length} ${viewers.length === 1 ? 'member' : 'members'} watched`}
          </AppText>
        </View>

        <BottomSheetScrollView style={styles.commentsList}>
          {viewers.length === 0 ? (
            <View style={styles.emptyComments}>
              <AppText variant="body" color="secondary">
                No one has watched yet.
              </AppText>
            </View>
          ) : (
            viewers.map((v) => {
              const viewerName = v.profiles?.name ?? 'Member';
              const viewerAvatar = v.profiles?.avatar_url;
              const viewTime = new Date(v.viewed_at).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              });

              return (
                <View key={v.user_id} style={styles.viewerRow}>
                  <Avatar uri={viewerAvatar ?? undefined} name={viewerName} size={36} />
                  <View style={styles.viewerText}>
                    <AppText variant="headline">{viewerName}</AppText>
                    <AppText variant="caption" color="secondary">
                      {`Watched at ${viewTime}`}
                    </AppText>
                  </View>
                </View>
              );
            })
          )}
        </BottomSheetScrollView>
      </Sheet>

      {/* ─── DELETE COMMENT CONFIRMATION SHEET ─────────────────────────────── */}
      <Sheet ref={deleteCommentSheetRef} snapPoints={['28%']}>
        <View style={styles.sheetHeader}>
          <AppText variant="title2">Delete comment?</AppText>
          <AppText variant="footnote" color="secondary">
            This comment will be removed.
          </AppText>
        </View>
        <View style={styles.deleteSheetButtons}>
          <PrimaryButton label="Delete" onPress={handleConfirmDeleteComment} />
        </View>
      </Sheet>

      {/* ─── DELETE REPLY CONFIRMATION SHEET ─────────────────────────────── */}
      <Sheet ref={deleteReplySheetRef} snapPoints={['28%']}>
        <View style={styles.sheetHeader}>
          <AppText variant="title2">Delete reply?</AppText>
          <AppText variant="footnote" color="secondary">
            This reply will be removed.
          </AppText>
        </View>
        <View style={styles.deleteSheetButtons}>
          <PrimaryButton
            label="Delete"
            onPress={() => {
              void handleConfirmDeleteReply();
            }}
          />
        </View>
      </Sheet>

      {/* ─── REPLY CAPTURE & VIEWER MODALS ───────────────────────────────── */}
      <ReplyCaptureModal
        visible={replyCaptureMode !== null}
        mode={replyCaptureMode ?? 'video'}
        onClose={closeReplyCapture}
        onSubmit={handleSubmitReply}
      />

      <ReplyViewerModal
        reply={viewingReply}
        isMine={viewingReply?.user_id === myProfile?.id}
        onClose={() => {
          setViewingReply(null);
          if (!isEnded) {
            try {
              player.play();
            } catch {
              // ignore
            }
          }
        }}
        onDelete={(r) => {
          void handleConfirmDeleteReply(r);
        }}
      />

      {/* ─── MODERATION ACTION SHEET ───────────────────────────────────────── */}
      <ModerationActionSheet
        ref={moderationSheetRef}
        target={moderationTarget}
        onReportPress={handleModerationReportPress}
        onBlockPress={handleModerationBlockPress}
      />

      {/* ─── REPORT SHEET ─────────────────────────────────────────────────── */}
      <ReportSheet
        ref={reportSheetRef}
        target={reportTarget}
        onSuccess={(msg) => setToastMessage(msg)}
        onError={(err) => setToastMessage(err)}
      />

      <PreparingVideoModal visible={isPreparing} onCancel={handleCancelShare} />

      {toastMessage || shareToast ? (
        <Toast
          message={(toastMessage || shareToast) ?? ''}
          visible={!!(toastMessage || shareToast)}
          onHide={() => {
            setToastMessage(null);
            clearShareToast();
          }}
        />
      ) : null}
    </GestureHandlerRootView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  centerFallback: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: Colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  errorText: {
    marginBottom: Spacing.l,
    textAlign: 'center',
  },
  errorButton: {
    width: 180,
  },
  overlayContainer: {
    flex: 1,
    justifyContent: 'space-between',
  },
  topSection: {
    paddingHorizontal: Spacing.m,
    paddingTop: Spacing.xs,
  },
  // Gesture + HUD absolute layers
  gestureLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2,
  },
  hudTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: Spacing.m,
    paddingTop: Spacing.xs,
  },
  hudCaption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 100,
    zIndex: 10,
    paddingHorizontal: Spacing.l,
    paddingBottom: Spacing.m,
  },
  hudBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.l,
    paddingBottom: Spacing.s,
    gap: Spacing.m,
  },
  segmentedProgress: {
    marginBottom: Spacing.s,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  authorGroup: {
    flex: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
    marginRight: Spacing.s,
  },
  authorText: {
    flex: 1,
    flexShrink: 1,
    gap: 1,
  },
  authorSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  galleryBadge: {
    color: Colors.textSecondary,
  },
  authorName: {
    color: Colors.textPrimary,
  },
  headerRight: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
  },
  seenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: Spacing.s,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  seenText: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
  closeIcon: {
    color: Colors.textPrimary,
    fontSize: 18,
  },
  captionText: {
    color: Colors.textPrimary,
    lineHeight: 22,
  },
  replyButton: {
    flex: 1,
    height: 44,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  replyBlur: {
    flex: 1,
    backgroundColor: 'rgba(28,28,30,0.7)',
    justifyContent: 'center',
    paddingHorizontal: Spacing.l,
  },
  reactionAnchor: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartCountText: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 1,
  },
  capsuleWrapper: {
    position: 'absolute',
    bottom: 50,
    right: 0,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  reactionCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28,28,30,0.92)',
    paddingHorizontal: Spacing.s,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.pill,
    gap: Spacing.m,
  },
  capsuleIconPressable: {
    padding: Spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // End Card
  endCardContainer: {
    flex: 1,
    zIndex: 50,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.l,
  },
  endCardTop: {
    alignItems: 'flex-start',
  },
  endCardCenter: {
    alignItems: 'center',
    gap: Spacing.xl,
  },
  endCardAvatarRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endCardTitle: {
    textAlign: 'center',
  },
  endCardBottom: {
    paddingBottom: Spacing.l,
  },
  // Sheet Styles
  sheetHeader: {
    paddingHorizontal: Spacing.m,
    marginBottom: Spacing.m,
  },
  commentsList: {
    flex: 1,
    paddingHorizontal: Spacing.m,
  },
  emptyComments: {
    paddingVertical: Spacing.xxl,
    alignItems: 'center',
  },
  commentRow: {
    flexDirection: 'row',
    gap: Spacing.m,
    paddingVertical: Spacing.s,
  },
  commentContent: {
    flex: 1,
  },
  commentTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  commentAuthor: {
    color: Colors.textPrimary,
  },
  commentBody: {
    color: Colors.textPrimary,
    lineHeight: 20,
  },
  commentInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.s,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.separator,
  },
  commentTextInput: {
    flex: 1,
    height: 40,
    backgroundColor: Colors.surface2,
    borderRadius: Radii.button,
    paddingHorizontal: Spacing.m,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  sendCommentButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.m,
    paddingVertical: Spacing.s,
  },
  viewerText: {
    gap: 2,
  },
  deleteSheetButtons: {
    paddingHorizontal: Spacing.m,
    paddingTop: Spacing.s,
  },
  videoReplyButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  videoReplyBlur: {
    flex: 1,
    backgroundColor: 'rgba(28,28,30,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  repliesBubbleStrip: {
    gap: Spacing.m,
    paddingVertical: Spacing.xs,
  },
  replyBubble: {
    position: 'relative',
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyBubbleBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.surface2,
    borderWidth: 1,
    borderColor: Colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endCardRepliesWrap: {
    alignItems: 'center',
    gap: Spacing.s,
    marginTop: Spacing.m,
  },
  endCardRepliesLabel: {
    letterSpacing: 0.8,
  },
  sheetRepliesRow: {
    paddingHorizontal: Spacing.m,
    paddingBottom: Spacing.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.separator,
  },
  mentionStrip: {
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.xs,
    gap: Spacing.s,
  },
  mentionChip: {
    backgroundColor: Colors.surface2,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.m,
    paddingVertical: 6,
  },
  mentionChipText: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  ccBadge: {
    paddingHorizontal: Spacing.s,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
  },
  ccBadgeActive: {
    backgroundColor: Colors.textPrimary,
    borderColor: Colors.textPrimary,
  },
  ccText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  ccTextActive: {
    color: Colors.black,
  },
  subtitlePill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: 8,
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.xs,
    marginBottom: Spacing.s,
  },
  subtitleText: {
    color: Colors.textPrimary,
    lineHeight: 20,
  },
});
