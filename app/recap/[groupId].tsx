import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Modal,
  Pressable,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { VideoView, useVideoPlayer } from 'expo-video';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { SegmentedProgress } from '@/components/SegmentedProgress';
import { Skeleton } from '@/components/Skeleton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import { useHasPlusAccess } from '@/hooks/useSubscription';
import { ENABLE_PAYMENTS } from '@/config/features';
import {
  getGroupRecap,
  type GroupRecapSummary,
  type RecapPlayableClip,
} from '@/lib/api';
import { Colors, Spacing, Radii } from '@/theme';

function RecapReelModal({
  visible,
  summary,
  onClose,
}: {
  visible: boolean;
  summary: GroupRecapSummary;
  onClose: () => void;
}) {
  const [clipIdx, setClipIdx] = useState(0);
  const [clipProgress, setClipProgress] = useState(0);
  const isTransitioningRef = useRef(false);

  const stitchedUrl = summary.recapVideoSignedUrl;
  const clips: RecapPlayableClip[] =
    summary.playableClips || summary.highlightClips || [];
  const activeClip = clips[clipIdx] ?? null;

  const activeUri = stitchedUrl || activeClip?.signedUrl || '';
  const player = useVideoPlayer(activeUri, (p) => {
    p.loop = false;
  });

  useEffect(() => {
    if (!visible) {
      player.pause();
      return;
    }
    setClipIdx(0);
    setClipProgress(0);
  }, [visible, player]);

  useEffect(() => {
    if (!visible || !activeUri) return;
    let cancelled = false;
    void player
      .replaceAsync({ uri: activeUri })
      .then(() => {
        if (cancelled) return;
        if (!stitchedUrl && activeClip && activeClip.trimStartSec > 0) {
          try {
            player.currentTime = activeClip.trimStartSec;
          } catch {
            // ignore
          }
        }
        player.play();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [visible, activeUri, stitchedUrl, activeClip, player]);

  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => {
      try {
        const cur = player.currentTime;
        const dur = player.duration;

        if (stitchedUrl) {
          if (dur > 0) {
            setClipProgress(Math.min(1, cur / dur));
            if (cur >= dur - 0.15) onClose();
          }
          return;
        }

        if (!activeClip) return;
        const start = activeClip.trimStartSec;
        const end =
          dur > 0 ? Math.min(dur, activeClip.trimEndSec) : activeClip.trimEndSec;
        const span = Math.max(1, end - start);
        setClipProgress(Math.min(1, Math.max(0, (cur - start) / span)));

        if (cur >= end - 0.12) {
          if (isTransitioningRef.current) return;
          isTransitioningRef.current = true;
          setTimeout(() => {
            isTransitioningRef.current = false;
          }, 250);
          if (clipIdx + 1 < clips.length) {
            setClipIdx((i) => i + 1);
            setClipProgress(0);
          } else {
            onClose();
          }
        }
      } catch {
        // ignore player not ready
      }
    }, 60);

    return () => clearInterval(timer);
  }, [visible, stitchedUrl, activeClip, clipIdx, clips.length, player, onClose]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.reelRoot}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
          nativeControls={false}
        />

        <SafeAreaView style={styles.reelOverlay}>
          <View style={styles.reelTop}>
            <SegmentedProgress
              total={stitchedUrl ? 1 : Math.max(1, clips.length)}
              filled={stitchedUrl ? 0 : clipIdx}
              activeProgress={clipProgress}
            />
            <View style={styles.reelHeader}>
              <View style={styles.reelAuthorRow}>
                {activeClip && (
                  <>
                    <Avatar
                      uri={activeClip.authorAvatar ?? undefined}
                      name={activeClip.authorName}
                      size={30}
                    />
                    <AppText variant="headline">{activeClip.authorName}</AppText>
                  </>
                )}
                {stitchedUrl && (
                  <AppText variant="headline">{summary.groupName}</AppText>
                )}
              </View>
              <TextButton label="Close" onPress={onClose} />
            </View>
          </View>

          {!stitchedUrl && clips.length > 1 && (
            <View style={styles.reelTapTargets}>
              <Pressable
                style={styles.reelTapHalf}
                onPress={() => {
                  if (isTransitioningRef.current) return;
                  isTransitioningRef.current = true;
                  setTimeout(() => {
                    isTransitioningRef.current = false;
                  }, 250);
                  if (clipIdx > 0) setClipIdx((i) => i - 1);
                }}
              />
              <Pressable
                style={styles.reelTapHalf}
                onPress={() => {
                  if (isTransitioningRef.current) return;
                  isTransitioningRef.current = true;
                  setTimeout(() => {
                    isTransitioningRef.current = false;
                  }, 250);
                  if (clipIdx + 1 < clips.length) setClipIdx((i) => i + 1);
                  else onClose();
                }}
              />
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export default function GroupRecapScreen() {
  const router = useRouter();
  const { groupId, kind: initialKind } = useLocalSearchParams<{
    groupId: string;
    kind?: string;
  }>();

  const id = groupId ?? '';
  const { hasPlus } = useHasPlusAccess(id);
  const [kind, setKind] = useState<'weekly' | 'yearly'>(
    initialKind === 'yearly' ? 'yearly' : 'weekly',
  );
  const [reelVisible, setReelVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const { data: recap, isLoading } = useQuery({
    queryKey: ['group-recap', id, kind],
    queryFn: () => getGroupRecap(id, kind),
    enabled: !!id,
  });

  const handlePlay = () => {
    void Haptics.selectionAsync().catch(() => {});
    if (!recap) return;
    const hasPlayable =
      (recap.playableClips?.length ?? 0) > 0 ||
      (recap.highlightClips?.length ?? 0) > 0;
    if (!recap.recapVideoSignedUrl && !hasPlayable) {
      setToastMessage('No clips recorded in this period yet.');
      return;
    }
    setReelVisible(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <TextButton
            label="‹ Back"
            onPress={() => router.back()}
            style={styles.backButton}
          />
          <View style={styles.kindToggle}>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                setKind('weekly');
              }}
              style={[styles.kindTab, kind === 'weekly' && styles.kindTabActive]}
            >
              <AppText
                variant="caption"
                style={[
                  styles.kindText,
                  kind === 'weekly' && styles.kindTextActive,
                ]}
              >
                Week
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                if (ENABLE_PAYMENTS && !hasPlus) {
                  setToastMessage('Yearly Wrapped is a shft+ perk.');
                  router.push('/plus' as never);
                  return;
                }
                setKind('yearly');
              }}
              style={[styles.kindTab, kind === 'yearly' && styles.kindTabActive]}
            >
              <AppText
                variant="caption"
                style={[
                  styles.kindText,
                  kind === 'yearly' && styles.kindTextActive,
                ]}
              >
                Year
              </AppText>
            </Pressable>
          </View>
        </View>

        {isLoading || !recap ? (
          <View style={styles.loadingWrap}>
            <Skeleton width={100} height={14} />
            <Skeleton width={220} height={38} />
            <Skeleton width="100%" height={180} borderRadius={Radii.card} />
          </View>
        ) : (
          <>
            {/* Overline + Group Name */}
            <View style={styles.headerBlock}>
              <AppText variant="caption" color="secondary" style={styles.overline}>
                {recap.overline}
              </AppText>
              <AppText variant="largeTitle" style={styles.groupTitle}>
                {recap.groupName}
              </AppText>
            </View>

            {/* Big Apple-Watch-style Tabular Numbers on Pure Black */}
            <View style={styles.statsBlock}>
              <View style={styles.statRow}>
                <AppText style={styles.bigStatNumber}>
                  {recap.daysFilmed}/{recap.totalDays}
                </AppText>
                <AppText variant="title2" color="secondary" style={styles.statUnit}>
                  days filmed
                </AppText>
              </View>

              <View style={styles.statRow}>
                <AppText style={styles.bigStatNumber}>
                  {recap.momentsCount}
                </AppText>
                <AppText variant="title2" color="secondary" style={styles.statUnit}>
                  {recap.momentsCount === 1 ? 'moment' : 'moments'}
                </AppText>
              </View>

              <View style={styles.statRow}>
                <AppText style={styles.bigStatNumber}>
                  {recap.reactionsCount}
                </AppText>
                <AppText variant="title2" color="secondary" style={styles.statUnit}>
                  {recap.reactionsCount === 1 ? 'reaction' : 'reactions'}
                </AppText>
              </View>
            </View>

            {/* MOST WATCHED Card */}
            {recap.mostWatchedLabel && (
              <Pressable
                onPress={() => {
                  if (!recap.mostWatchedVlogId) return;
                  void Haptics.selectionAsync().catch(() => {});
                  router.push({
                    pathname: '/vlog/[id]',
                    params: { id: recap.mostWatchedVlogId },
                  });
                }}
                style={styles.mostWatchedCard}
              >
                <AppText variant="caption" color="secondary" style={styles.cardOverline}>
                  MOST WATCHED
                </AppText>
                <AppText variant="title2" style={styles.mostWatchedTitle}>
                  {recap.mostWatchedLabel}
                </AppText>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>

      {/* Bottom White Primary Button */}
      <View style={styles.footer}>
        <PrimaryButton
          label={kind === 'yearly' ? 'Play the year' : 'Play the week'}
          onPress={handlePlay}
          disabled={isLoading || !recap}
        />
      </View>

      {recap && (
        <RecapReelModal
          visible={reelVisible}
          summary={recap}
          onClose={() => setReelVisible(false)}
        />
      )}

      <Toast
        message={toastMessage ?? ''}
        visible={toastMessage !== null}
        onHide={() => setToastMessage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.s,
    paddingBottom: Spacing.xxxl,
    gap: Spacing.xxl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.s,
  },
  backButton: {
    paddingHorizontal: 0,
    paddingVertical: Spacing.s,
  },
  kindToggle: {
    flexDirection: 'row',
    backgroundColor: Colors.surface1,
    borderRadius: 8,
    padding: 2,
  },
  kindTab: {
    paddingHorizontal: Spacing.m,
    paddingVertical: 5,
    borderRadius: 6,
  },
  kindTabActive: {
    backgroundColor: Colors.surface3,
  },
  kindText: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  kindTextActive: {
    color: Colors.textPrimary,
  },
  loadingWrap: {
    gap: Spacing.l,
    paddingTop: Spacing.l,
  },
  headerBlock: {
    gap: Spacing.xs,
  },
  overline: {
    letterSpacing: 1.2,
  },
  groupTitle: {
    letterSpacing: -0.6,
  },
  statsBlock: {
    gap: Spacing.xl,
    paddingVertical: Spacing.s,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.m,
  },
  bigStatNumber: {
    fontSize: 44,
    lineHeight: 50,
    fontWeight: '700',
    color: Colors.textPrimary,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  statUnit: {
    fontWeight: '500',
  },
  mostWatchedCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    padding: Spacing.l,
    gap: Spacing.xs,
  },
  cardOverline: {
    letterSpacing: 0.9,
  },
  mostWatchedTitle: {
    color: Colors.textPrimary,
  },
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    paddingTop: Spacing.s,
  },
  reelRoot: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  reelOverlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  reelTop: {
    paddingHorizontal: Spacing.m,
    paddingTop: Spacing.xs,
    gap: Spacing.s,
  },
  reelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reelAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
  },
  reelTapTargets: {
    flex: 1,
    flexDirection: 'row',
  },
  reelTapHalf: {
    flex: 1,
  },
});

