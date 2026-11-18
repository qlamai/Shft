import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  Pressable,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
} from 'expo-camera';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Image } from 'expo-image';

import { AppText } from './AppText';
import { PrimaryButton } from './PrimaryButton';
import { TextButton } from './TextButton';
import { Haptics } from '@/lib/haptics';
import { Colors, Spacing, Radii } from '@/theme';
import type { ReplyWithProfile } from '@/lib/api';

export interface ReplyCaptureModalProps {
  visible: boolean;
  mode: 'video' | 'selfie';
  onClose: () => void;
  onSubmit: (localUri: string, mode: 'video' | 'selfie') => Promise<void>;
}

const MAX_REPLY_SEC = 5;

export function ReplyCaptureModal({
  visible,
  mode,
  onClose,
  onSubmit,
}: ReplyCaptureModalProps) {
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm] = useMicrophonePermissions();

  const cameraRef = useRef<CameraView>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const isPressHeldRef = useRef(false);

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (visible) {
      setCapturedUri(null);
      setIsRecording(false);
      setElapsedSec(0);
      setIsUploading(false);
      isPressHeldRef.current = false;
      if (!camPerm?.granted) void requestCamPerm();
      if (mode === 'video' && !micPerm?.granted) void requestMicPerm();
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, [visible, mode, camPerm?.granted, micPerm?.granted, requestCamPerm, requestMicPerm]);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStopVideo = () => {
    isPressHeldRef.current = false;
    if (!isRecording) return;
    clearTimer();
    setIsRecording(false);
    cameraRef.current?.stopRecording();
  };

  const handleStartVideo = async () => {
    isPressHeldRef.current = true;
    if (!cameraRef.current || isRecording || isUploading) return;
    setIsRecording(true);
    setElapsedSec(0);
    startTimeRef.current = Date.now();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    timerRef.current = setInterval(() => {
      const sec = (Date.now() - startTimeRef.current) / 1000;
      setElapsedSec(Math.min(MAX_REPLY_SEC, sec));
      if (sec >= MAX_REPLY_SEC) {
        handleStopVideo();
      }
    }, 100);

    if (!isPressHeldRef.current) {
      handleStopVideo();
      return;
    }

    try {
      const result = await cameraRef.current.recordAsync({
        maxDuration: MAX_REPLY_SEC,
        ...({ videoBitrate: 1_500_000 } as Record<string, unknown>),
      });
      clearTimer();
      setIsRecording(false);
      if (result?.uri) {
        setCapturedUri(result.uri);
      }
    } catch {
      clearTimer();
      setIsRecording(false);
    }
  };

  const handleSnapSelfie = async () => {
    if (!cameraRef.current || isUploading) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (photo?.uri) {
        setCapturedUri(photo.uri);
      }
    } catch {
      // ignore snap errors
    }
  };

  const handleSend = async () => {
    if (!capturedUri || isUploading) return;
    setIsUploading(true);
    try {
      await onSubmit(capturedUri, mode);
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
      onClose();
    } catch {
      setIsUploading(false);
    }
  };

  const hasPerms =
    camPerm?.granted && (mode === 'selfie' || micPerm?.granted);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <TextButton label="Cancel" onPress={onClose} />
          <AppText variant="headline">
            {mode === 'video' ? 'Video reply · 5s' : 'Selfie reaction'}
          </AppText>
          <View style={styles.topSpacer} />
        </View>

        {!hasPerms ? (
          <View style={styles.permCenter}>
            <AppText variant="body" color="secondary" style={styles.permText}>
              Camera access is needed for{' '}
              {mode === 'video' ? 'video replies' : 'selfie reactions'}.
            </AppText>
            <PrimaryButton
              label="Allow access"
              onPress={async () => {
                await requestCamPerm();
                if (mode === 'video') await requestMicPerm();
              }}
            />
          </View>
        ) : capturedUri ? (
          <View style={styles.previewWrap}>
            <View style={styles.cameraFrame}>
              {mode === 'video' ? (
                <CapturedVideoPreview uri={capturedUri} />
              ) : (
                <Image
                  source={{ uri: capturedUri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              )}
            </View>
            <View style={styles.previewActions}>
              <TextButton
                label="Retake"
                disabled={isUploading}
                onPress={() => setCapturedUri(null)}
              />
              <PrimaryButton
                label={isUploading ? 'Sending…' : 'Send'}
                loading={isUploading}
                onPress={() => {
                  void handleSend();
                }}
              />
            </View>
          </View>
        ) : (
          <View style={styles.previewWrap}>
            <View style={styles.cameraFrame}>
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="front"
                mode={mode === 'video' ? 'video' : 'picture'}
              />
              {mode === 'video' && (
                <View style={styles.timerBadge}>
                  <AppText variant="caption" style={styles.timerText}>
                    {`0:0${Math.floor(elapsedSec)} / 0:0${MAX_REPLY_SEC}`}
                  </AppText>
                </View>
              )}
            </View>

            <View style={styles.captureControls}>
              <AppText variant="caption" color="secondary">
                {mode === 'video'
                  ? isRecording
                    ? 'Recording… release to stop'
                    : 'Hold to record up to 5 seconds'
                  : 'Tap to take a selfie'}
              </AppText>

              {mode === 'video' ? (
                <Pressable
                  onPressIn={() => {
                    isPressHeldRef.current = true;
                    void handleStartVideo();
                  }}
                  onPressOut={handleStopVideo}
                  style={styles.shutterOuter}
                >
                  <View
                    style={[
                      styles.shutterInner,
                      isRecording && styles.shutterInnerRecording,
                    ]}
                  />
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    void handleSnapSelfie();
                  }}
                  style={styles.shutterOuter}
                >
                  <View style={styles.shutterInner} />
                </Pressable>
              )}
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

function CapturedVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
    />
  );
}

export function ReplyViewerModal({
  reply,
  onClose,
  isMine,
  onDelete,
}: {
  reply: ReplyWithProfile | null;
  onClose: () => void;
  isMine: boolean;
  onDelete: (reply: ReplyWithProfile) => void;
}) {
  const videoSource = reply && reply.kind === 'video' && reply.signedUrl ? { uri: reply.signedUrl } : null;
  const player = useVideoPlayer(videoSource, (p) => {
    p.loop = true;
    if (videoSource) p.play();
  });

  useEffect(() => {
    if (reply?.kind === 'video' && reply?.signedUrl) {
      player.replace({ uri: reply.signedUrl });
      player.play();
    }
  }, [reply?.id, reply?.signedUrl, reply?.kind, player]);

  if (!reply) return null;

  return (
    <Modal
      visible={!!reply}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <TextButton label="Close" onPress={onClose} />
          <AppText variant="headline">
            {reply.profile?.name ?? 'Member'}
          </AppText>
          {isMine ? (
            <TextButton
              label="Delete"
              onPress={() => onDelete(reply)}
            />
          ) : (
            <View style={styles.topSpacer} />
          )}
        </View>

        <View style={styles.viewerMedia}>
          {!reply.signedUrl ? (
            <ActivityIndicator color={Colors.textPrimary} />
          ) : reply.kind === 'video' ? (
            <VideoView
              player={player}
              style={styles.viewerContent}
              contentFit="cover"
              nativeControls={false}
              surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
            />
          ) : (
            <Image
              source={{ uri: reply.signedUrl }}
              style={styles.viewerContent}
              contentFit="cover"
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.m,
  },
  topSpacer: {
    width: 52,
  },
  permCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    gap: Spacing.l,
  },
  permText: {
    textAlign: 'center',
    lineHeight: 22,
  },
  previewWrap: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    justifyContent: 'space-between',
    gap: Spacing.l,
  },
  cameraFrame: {
    flex: 1,
    borderRadius: Radii.card,
    overflow: 'hidden',
    backgroundColor: Colors.surface1,
  },
  timerBadge: {
    position: 'absolute',
    top: Spacing.m,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.pill,
  },
  timerText: {
    fontVariant: ['tabular-nums'],
    color: Colors.textPrimary,
  },
  captureControls: {
    alignItems: 'center',
    gap: Spacing.m,
    paddingBottom: Spacing.s,
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 3,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: Colors.red,
  },
  shutterInnerRecording: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
  previewActions: {
    gap: Spacing.m,
    alignItems: 'center',
  },
  viewerMedia: {
    flex: 1,
    paddingHorizontal: Spacing.l,
    paddingBottom: Spacing.xl,
    justifyContent: 'center',
  },
  viewerContent: {
    flex: 1,
    borderRadius: Radii.card,
    overflow: 'hidden',
    backgroundColor: Colors.surface1,
  },
});

