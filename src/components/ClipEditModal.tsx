import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import {
  useAudioRecorder,
  useAudioPlayer,
  useAudioPlayerStatus,
  setAudioModeAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Crypto from 'expo-crypto';

import { AppText } from './AppText';
import { ClipOverlayView } from './ClipOverlayView';
import { Haptics } from '@/lib/haptics';
import { getMusicTracks } from '@/lib/api';
import { getOrCreateAmbientTrackUri } from '@/lib/ambientAudio';
import { Colors, Spacing, Radii } from '@/theme';
import type {
  ClipOverlays,
  OverlayItem,
  FilterType,
  TextStyle,
  MusicTrack,
} from '@/types/creative';
import { DEFAULT_MUSIC_TRACKS } from '@/types/creative';

type ActiveTab = 'text' | 'details' | 'filters' | 'audio';

export interface ClipEditModalProps {
  visible: boolean;
  videoUri: string | null;
  clipId: string;
  groupId: string;
  pickId: string;
  recordedAt?: string;
  initialOverlays?: ClipOverlays | null;
  initialMusicTrackId?: string | null;
  onClose: () => void;
  onSave: (edits: {
    overlays: ClipOverlays;
    musicTrackId: string | null;
    voiceoverLocalUri?: string | null;
  }) => void;
}

export function ClipEditModal({
  visible,
  videoUri,
  recordedAt,
  initialOverlays,
  initialMusicTrackId,
  onClose,
  onSave,
}: ClipEditModalProps) {
  // ─── State ─────────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<ActiveTab>('filters');
  const [filter, setFilter] = useState<FilterType>(initialOverlays?.filter || 'natural');
  const [items, setItems] = useState<OverlayItem[]>(initialOverlays?.items || []);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Text tool state
  const [inputText, setInputText] = useState('');
  const [textStyle, setTextStyle] = useState<TextStyle>('caption');

  // Music tool state
  const [tracks, setTracks] = useState<MusicTrack[]>(DEFAULT_MUSIC_TRACKS);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(
    initialMusicTrackId || null,
  );
  const [musicVolume, setMusicVolume] = useState<number>(
    initialOverlays?.musicVolume ?? 0.5,
  );
  const [originalVolume, setOriginalVolume] = useState<number>(
    initialOverlays?.originalVolume ?? 1.0,
  );
  const [musicStartSec, setMusicStartSec] = useState<number>(
    initialOverlays?.musicStartSec ?? 0,
  );

  // Voiceover state
  const [voiceoverLocalUri, setVoiceoverLocalUri] = useState<string | null>(
    initialOverlays?.voiceoverUri || null,
  );
  const [isRecordingVo, setIsRecordingVo] = useState(false);
  const [voDurationSec, setVoDurationSec] = useState(0);
  const voTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isVoPressHeldRef = useRef(false);

  // Status message
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // ─── Video & Audio Preview Players ─────────────────────────────────────────
  const player = useVideoPlayer(videoUri ?? '', (p) => {
    p.loop = true;
    p.play();
  });

  const selectedTrack = useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? null,
    [tracks, selectedTrackId],
  );

  // Resolve playable music URI (remote signed URL if present in storage, or cached procedural ambient WAV)
  const [resolvedMusicUri, setResolvedMusicUri] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !selectedTrackId) {
      setResolvedMusicUri(null);
      return;
    }

    let cancelled = false;
    if (selectedTrack?.signedUrl) {
      setResolvedMusicUri(selectedTrack.signedUrl);
      return;
    }

    void getOrCreateAmbientTrackUri(selectedTrackId)
      .then((uri) => {
        if (!cancelled) {
          setResolvedMusicUri(uri);
        }
      })
      .catch((err) => {
        console.warn('[ClipEditModal] Ambient audio generation failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, selectedTrackId, selectedTrack?.signedUrl]);

  const musicPlayer = useAudioPlayer(resolvedMusicUri, { updateInterval: 200 });
  const musicStatus = useAudioPlayerStatus(musicPlayer);
  const voPlayer = useAudioPlayer(voiceoverLocalUri ?? null);
  const lastMusicSeekKeyRef = useRef<string | null>(null);

  // Configure audio session so playback works cleanly in silent mode & mixes with video preview
  useEffect(() => {
    if (!visible) return;
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      interruptionMode: 'mixWithOthers',
    }).catch(() => {});
  }, [visible]);

  useEffect(() => {
    player.volume = isRecordingVo ? 0 : originalVolume;
  }, [player, originalVolume, isRecordingVo]);

  useEffect(() => {
    if (visible && videoUri) {
      player.play();
    } else {
      player.pause();
    }
  }, [visible, videoUri, player]);

  // Apply live music volume without interrupting or re-seeking playback
  useEffect(() => {
    try {
      musicPlayer.loop = true;
      musicPlayer.volume = musicVolume;
    } catch {
      // Ignore if player not initialized yet
    }
  }, [musicPlayer, musicVolume, resolvedMusicUri]);

  // Preview attached music in edit screen once loaded, seeking when track or Start-At offset changes
  useEffect(() => {
    if (!visible || !resolvedMusicUri || isRecordingVo) {
      try {
        musicPlayer.pause();
      } catch {
        // Ignore
      }
      lastMusicSeekKeyRef.current = null;
      return;
    }

    if (!musicStatus.isLoaded) return;

    const targetKey = `${resolvedMusicUri}:${musicStartSec}`;
    try {
      musicPlayer.loop = true;
      musicPlayer.volume = musicVolume;

      if (lastMusicSeekKeyRef.current !== targetKey) {
        lastMusicSeekKeyRef.current = targetKey;
        const seekOffset =
          musicStatus.duration > 0
            ? Math.min(musicStartSec, Math.max(0, musicStatus.duration - 1))
            : musicStartSec;
        void musicPlayer.seekTo(seekOffset).catch(() => {});
      }

      if (!musicPlayer.playing) {
        musicPlayer.play();
      }
    } catch {
      // Ignore playback errors
    }
  }, [
    visible,
    resolvedMusicUri,
    musicStartSec,
    musicVolume,
    isRecordingVo,
    musicStatus.isLoaded,
    musicStatus.duration,
    musicPlayer,
  ]);

  // Sync initial state when modal opens
  useEffect(() => {
    if (visible) {
      setFilter(initialOverlays?.filter || 'natural');
      setItems(initialOverlays?.items ? [...initialOverlays.items] : []);
      setSelectedTrackId(initialMusicTrackId || null);
      setMusicVolume(initialOverlays?.musicVolume ?? 0.5);
      setOriginalVolume(initialOverlays?.originalVolume ?? 1.0);
      setMusicStartSec(initialOverlays?.musicStartSec ?? 0);
      setVoiceoverLocalUri(initialOverlays?.voiceoverUri || null);
      setSelectedItemId(null);
      setInputText('');
      lastMusicSeekKeyRef.current = null;

      void getMusicTracks().then((fetched) => {
        if (fetched.length > 0) {
          setTracks(fetched);
        }
      });
    }
  }, [visible, initialOverlays, initialMusicTrackId]);

  // Cleanup timer & audio on unmount
  useEffect(() => {
    return () => {
      if (voTimerRef.current) clearInterval(voTimerRef.current);
      try {
        musicPlayer.pause();
        voPlayer.pause();
      } catch {
        // Ignore
      }
    };
  }, [musicPlayer, voPlayer]);

  const showStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((cur) => (cur === msg ? null : cur));
    }, 2500);
  }, []);

  // ─── Voiceover Recorder (expo-audio) ───────────────────────────────────────
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const stopVoiceoverRecording = useCallback(async () => {
    isVoPressHeldRef.current = false;
    if (voTimerRef.current) {
      clearInterval(voTimerRef.current);
      voTimerRef.current = null;
    }
    try {
      await recorder.stop();
      setIsRecordingVo(false);
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: 'mixWithOthers',
      }).catch(() => {});
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      if (recorder.uri) {
        setVoiceoverLocalUri(recorder.uri);
        showStatus('Voiceover recorded.');
      }
    } catch {
      setIsRecordingVo(false);
    }
  }, [recorder, showStatus]);

  const startVoiceoverRecording = async () => {
    isVoPressHeldRef.current = true;
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!isVoPressHeldRef.current) return;
      if (!granted) {
        showStatus('Microphone permission required for voiceover.');
        return;
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        interruptionMode: 'mixWithOthers',
      });
      if (!isVoPressHeldRef.current) return;

      await recorder.prepareToRecordAsync();
      if (!isVoPressHeldRef.current) return;

      recorder.record();
      setIsRecordingVo(true);
      setVoDurationSec(0);

      // Rewind and play video to sync
      player.currentTime = 0;
      player.play();

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

      voTimerRef.current = setInterval(() => {
        setVoDurationSec((prev) => {
          if (prev >= 10) {
            void stopVoiceoverRecording();
            return 10;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      showStatus('Could not start recording.');
      setIsRecordingVo(false);
    }
  };

  const removeVoiceover = () => {
    voPlayer.pause();
    setVoiceoverLocalUri(null);
    setVoDurationSec(0);
    showStatus('Voiceover removed.');
  };

  const previewVoiceover = () => {
    if (!voiceoverLocalUri) return;
    try {
      void voPlayer.seekTo(0);
      voPlayer.play();
    } catch {
      showStatus('Couldn’t preview voiceover.');
    }
  };

  // ─── Overlays Item Handlers ────────────────────────────────────────────────
  const handleUpdateItem = useCallback(
    (id: string, updates: Partial<OverlayItem>) => {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updates } : item)),
      );
    },
    [],
  );

  const handleRemoveItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSelectedItemId(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const handleAddText = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;

    const newItem: OverlayItem = {
      id: Crypto.randomUUID(),
      type: 'text',
      text: trimmed,
      style: textStyle,
      x: 0.1,
      y: textStyle === 'title' ? 0.4 : 0.78,
      scale: 1,
      rotation: 0,
    };

    setItems((prev) => [...prev, newItem]);
    setInputText('');
    setSelectedItemId(newItem.id);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  };

  // Details tool items
  const handleAddDetail = async (type: 'time' | 'day' | 'place') => {
    const date = recordedAt ? new Date(recordedAt) : new Date();

    if (type === 'time') {
      const timeStr = date.toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
      const newItem: OverlayItem = {
        id: Crypto.randomUUID(),
        type: 'detail',
        text: timeStr,
        style: 'caption',
        detailType: 'time',
        x: 0.1,
        y: 0.85,
        scale: 1,
        rotation: 0,
      };
      setItems((prev) => [...prev, newItem]);
      setSelectedItemId(newItem.id);
      void Haptics.selectionAsync().catch(() => {});
    } else if (type === 'day') {
      const dayStr = date.toLocaleDateString([], { weekday: 'long' });
      const newItem: OverlayItem = {
        id: Crypto.randomUUID(),
        type: 'detail',
        text: dayStr,
        style: 'caption',
        detailType: 'day',
        x: 0.1,
        y: 0.85,
        scale: 1,
        rotation: 0,
      };
      setItems((prev) => [...prev, newItem]);
      setSelectedItemId(newItem.id);
      void Haptics.selectionAsync().catch(() => {});
    } else if (type === 'place') {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          showStatus('Location permission needed for city name.');
          return;
        }

        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const geocode = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });

        const city =
          geocode[0]?.city ||
          geocode[0]?.subregion ||
          geocode[0]?.region ||
          'Somewhere';

        const newItem: OverlayItem = {
          id: Crypto.randomUUID(),
          type: 'detail',
          text: city,
          style: 'caption',
          detailType: 'place',
          x: 0.1,
          y: 0.85,
          scale: 1,
          rotation: 0,
        };
        setItems((prev) => [...prev, newItem]);
        setSelectedItemId(newItem.id);
        void Haptics.selectionAsync().catch(() => {});
      } catch {
        showStatus('Couldn’t detect location.');
      }
    }
  };

  // ─── Filter Switching (Tap / Swipe Left-Right on Preview) ──────────────────
  const cycleFilter = useCallback((direction: 'next' | 'prev') => {
    const list: FilterType[] = ['natural', 'warm', 'mono'];
    setFilter((prevFilter) => {
      const curIdx = list.indexOf(prevFilter);
      const nextIdx =
        direction === 'next'
          ? (curIdx + 1) % list.length
          : (curIdx - 1 + list.length) % list.length;
      const nextFilter = list[nextIdx];
      const label =
        nextFilter === 'natural' ? 'Natural' : nextFilter === 'warm' ? 'Warm' : 'Mono';
      showStatus(label);
      return nextFilter;
    });
    void Haptics.selectionAsync().catch(() => {});
  }, [showStatus]);

  const swipeFilterGesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-30, 30])
        .failOffsetY([-20, 20])
        .onEnd((e) => {
          if (e.translationX < -40) {
            cycleFilter('next');
          } else if (e.translationX > 40) {
            cycleFilter('prev');
          }
        }),
    [cycleFilter],
  );

  // Build 10-second offset options for selected track
  const offsetOptions = useMemo(() => {
    const maxStart = Math.max(0, (selectedTrack?.duration_sec ?? 60) - 10);
    const steps = [0, 10, 20, 30, 45, 60].filter((sec) => sec <= maxStart);
    return steps.length > 0 ? steps : [0];
  }, [selectedTrack]);

  const handleClose = useCallback(() => {
    try {
      musicPlayer.pause();
      voPlayer.pause();
    } catch {
      // Ignore
    }
    onClose();
  }, [musicPlayer, voPlayer, onClose]);

  // ─── Save & Export Edits ───────────────────────────────────────────────────
  const handleSave = () => {
    try {
      musicPlayer.pause();
      voPlayer.pause();
    } catch {
      // Ignore
    }

    const sameVoiceover =
      Boolean(voiceoverLocalUri) && voiceoverLocalUri === initialOverlays?.voiceoverUri;

    const updatedOverlays: ClipOverlays = {
      filter,
      items,
      voiceoverPath: sameVoiceover ? initialOverlays?.voiceoverPath : null,
      voiceoverUri: voiceoverLocalUri,
      musicStartSec,
      musicVolume,
      originalVolume,
    };

    onSave({
      overlays: updatedOverlays,
      musicTrackId: selectedTrackId,
      voiceoverLocalUri,
    });
  };

  const currentOverlays: ClipOverlays = {
    filter,
    items,
    voiceoverUri: voiceoverLocalUri,
    musicStartSec,
    musicVolume,
    originalVolume,
  };

  if (!visible || !videoUri) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <GestureHandlerRootView style={styles.container}>
        {/* ─── Video Preview with Overlays & Filter Swipe ──────────────────── */}
        <GestureDetector gesture={swipeFilterGesture}>
          <View style={styles.previewContainer}>
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              nativeControls={false}
              surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
            />

            <ClipOverlayView
              overlays={currentOverlays}
              editable={true}
              onUpdateItem={handleUpdateItem}
              onSelectItem={(id) => setSelectedItemId(id)}
              selectedItemId={selectedItemId}
            />

            {/* Calm Status Pill */}
            {statusMessage && (
              <View style={styles.statusPill}>
                <AppText variant="caption" style={styles.statusText}>
                  {statusMessage}
                </AppText>
              </View>
            )}

            {/* Delete item button if an item is selected */}
            {selectedItemId && (
              <Pressable
                style={styles.deleteItemBtn}
                onPress={() => handleRemoveItem(selectedItemId)}
              >
                <Feather name="trash-2" size={16} color={Colors.red} />
                <AppText variant="caption" style={{ color: Colors.red, marginLeft: 4 }}>
                  Remove
                </AppText>
              </Pressable>
            )}

            {/* Top Bar Overlay */}
            <SafeAreaView style={styles.topBar}>
              <Pressable onPress={handleClose} hitSlop={12} style={styles.navButton}>
                <AppText variant="body" color="secondary">
                  Cancel
                </AppText>
              </Pressable>

              <AppText variant="subhead" style={styles.screenTitle}>
                Edit Moment
              </AppText>

              <Pressable onPress={handleSave} hitSlop={12} style={styles.navButton}>
                <AppText variant="headline" style={styles.doneText}>
                  Done
                </AppText>
              </Pressable>
            </SafeAreaView>
          </View>
        </GestureDetector>

        {/* ─── Bottom Tools Panel ──────────────────────────────────────────── */}
        <View style={styles.bottomSheet}>
          {/* Active Tool Content */}
          <View style={styles.toolContent}>
            {activeTab === 'filters' && (
              <View style={styles.filterContainer}>
                <View style={styles.filterRow}>
                  {(['natural', 'warm', 'mono'] as FilterType[]).map((f) => {
                    const isActive = filter === f;
                    const label =
                      f === 'natural' ? 'Natural' : f === 'warm' ? 'Warm' : 'Mono';
                    return (
                      <Pressable
                        key={f}
                        style={[styles.filterPill, isActive && styles.filterPillActive]}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          setFilter(f);
                        }}
                      >
                        <AppText
                          variant="subhead"
                          style={[
                            styles.filterLabel,
                            isActive && styles.filterLabelActive,
                          ]}
                        >
                          {label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <AppText variant="caption" color="secondary" style={styles.filterHint}>
                  Swipe preview left or right to switch
                </AppText>
              </View>
            )}

            {activeTab === 'text' && (
              <View style={styles.textToolContainer}>
                {/* Style toggle: Caption vs Title */}
                <View style={styles.segmentedToggle}>
                  <Pressable
                    style={[
                      styles.toggleOption,
                      textStyle === 'caption' && styles.toggleOptionActive,
                    ]}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setTextStyle('caption');
                    }}
                  >
                    <AppText
                      variant="caption"
                      style={
                        textStyle === 'caption'
                          ? styles.toggleTextActive
                          : styles.toggleText
                      }
                    >
                      Caption
                    </AppText>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.toggleOption,
                      textStyle === 'title' && styles.toggleOptionActive,
                    ]}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setTextStyle('title');
                    }}
                  >
                    <AppText
                      variant="caption"
                      style={
                        textStyle === 'title'
                          ? styles.toggleTextActive
                          : styles.toggleText
                      }
                    >
                      Title
                    </AppText>
                  </Pressable>
                </View>

                {/* Input row */}
                <View style={styles.textInputRow}>
                  <TextInput
                    style={styles.textInput}
                    placeholder={
                      textStyle === 'title'
                        ? 'Add title text...'
                        : 'Add caption...'
                    }
                    placeholderTextColor={Colors.textSecondary}
                    value={inputText}
                    onChangeText={setInputText}
                    returnKeyType="done"
                    onSubmitEditing={handleAddText}
                  />
                  {inputText.trim().length > 0 && (
                    <Pressable
                      style={styles.addTextButton}
                      onPress={handleAddText}
                    >
                      <Feather name="plus" size={18} color={Colors.black} />
                    </Pressable>
                  )}
                </View>
              </View>
            )}

            {activeTab === 'details' && (
              <View style={styles.detailsRow}>
                <Pressable
                  style={styles.detailPill}
                  onPress={() => void handleAddDetail('time')}
                >
                  <Feather name="clock" size={14} color={Colors.textPrimary} />
                  <AppText variant="subhead" style={styles.detailPillText}>
                    Time
                  </AppText>
                </Pressable>

                <Pressable
                  style={styles.detailPill}
                  onPress={() => void handleAddDetail('day')}
                >
                  <Feather name="calendar" size={14} color={Colors.textPrimary} />
                  <AppText variant="subhead" style={styles.detailPillText}>
                    Day
                  </AppText>
                </Pressable>

                <Pressable
                  style={styles.detailPill}
                  onPress={() => void handleAddDetail('place')}
                >
                  <Feather name="map-pin" size={14} color={Colors.textPrimary} />
                  <AppText variant="subhead" style={styles.detailPillText}>
                    Place
                  </AppText>
                </Pressable>
              </View>
            )}

            {activeTab === 'audio' && (
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.audioScroll}
                contentContainerStyle={styles.audioContainer}
              >
                {/* Voiceover Section */}
                <View style={styles.audioSection}>
                  <View style={styles.sectionHeaderRow}>
                    <AppText variant="caption" color="secondary">
                      VOICEOVER
                    </AppText>
                    {voiceoverLocalUri && (
                      <View style={styles.voActionLinks}>
                        <Pressable onPress={previewVoiceover} hitSlop={8}>
                          <AppText
                            variant="caption"
                            style={{ color: Colors.textPrimary }}
                          >
                            Play
                          </AppText>
                        </Pressable>
                        <Pressable onPress={removeVoiceover} hitSlop={8}>
                          <AppText
                            variant="caption"
                            style={{ color: Colors.red }}
                          >
                            Remove
                          </AppText>
                        </Pressable>
                      </View>
                    )}
                  </View>

                  <View style={styles.voiceoverControlRow}>
                    <Pressable
                      onPressIn={startVoiceoverRecording}
                      onPressOut={stopVoiceoverRecording}
                      style={[
                        styles.micButton,
                        isRecordingVo && styles.micButtonRecording,
                      ]}
                    >
                      <Feather
                        name="mic"
                        size={20}
                        color={Colors.textPrimary}
                      />
                    </Pressable>

                    <View style={styles.voiceoverInfo}>
                      <AppText variant="subhead">
                        {isRecordingVo
                          ? `Recording (${voDurationSec}s / 10s)...`
                          : voiceoverLocalUri
                          ? 'Voiceover recorded'
                          : 'Hold to record voiceover'}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {isRecordingVo
                          ? 'Release when finished'
                          : voiceoverLocalUri
                          ? 'Mixed over original audio'
                          : 'Overlays clip audio up to 10s'}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* Music Section */}
                <View style={styles.audioSection}>
                  <AppText
                    variant="caption"
                    color="secondary"
                    style={{ marginBottom: Spacing.xs }}
                  >
                    MUSIC
                  </AppText>

                  {/* None option + track pills */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.musicTrackScroll}
                  >
                    <Pressable
                      style={[
                        styles.trackPill,
                        selectedTrackId === null && styles.trackPillActive,
                      ]}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => {});
                        setSelectedTrackId(null);
                      }}
                    >
                      <AppText
                        variant="caption"
                        style={[
                          styles.trackPillText,
                          selectedTrackId === null && styles.trackPillTextActive,
                        ]}
                      >
                        None
                      </AppText>
                    </Pressable>

                    {tracks.map((t) => {
                      const isSelected = selectedTrackId === t.id;
                      return (
                        <Pressable
                          key={t.id}
                          style={[
                            styles.trackPill,
                            isSelected && styles.trackPillActive,
                          ]}
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => {});
                            setSelectedTrackId(t.id);
                            setMusicStartSec(0);
                          }}
                        >
                          <AppText
                            variant="caption"
                            style={[
                              styles.trackPillText,
                              isSelected && styles.trackPillTextActive,
                            ]}
                          >
                            {t.title}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {selectedTrackId && (
                    <View style={styles.musicControlsBlock}>
                      {/* License attribution */}
                      {selectedTrack && (
                        <AppText variant="caption" color="secondary" style={styles.licenseText}>
                          {selectedTrack.artist} • {selectedTrack.license}
                        </AppText>
                      )}

                      {/* 10s Start Offset */}
                      <View style={styles.volumeRow}>
                        <AppText variant="caption" color="secondary">
                          Start at:
                        </AppText>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: Spacing.xs }}
                        >
                          {offsetOptions.map((sec) => (
                            <Pressable
                              key={sec}
                              style={[
                                styles.volStep,
                                musicStartSec === sec && styles.volStepActive,
                              ]}
                              onPress={() => {
                                void Haptics.selectionAsync().catch(() => {});
                                setMusicStartSec(sec);
                              }}
                            >
                              <AppText
                                variant="caption"
                                style={
                                  musicStartSec === sec
                                    ? styles.volStepTextActive
                                    : styles.volStepText
                                }
                              >
                                {sec}s
                              </AppText>
                            </Pressable>
                          ))}
                        </ScrollView>
                      </View>

                      {/* Music Volume */}
                      <View style={styles.volumeRow}>
                        <AppText variant="caption" color="secondary">
                          Music:
                        </AppText>
                        {[0.25, 0.5, 0.75, 1.0].map((vol) => (
                          <Pressable
                            key={vol}
                            style={[
                              styles.volStep,
                              musicVolume === vol && styles.volStepActive,
                            ]}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => {});
                              setMusicVolume(vol);
                            }}
                          >
                            <AppText
                              variant="caption"
                              style={
                                musicVolume === vol
                                  ? styles.volStepTextActive
                                  : styles.volStepText
                              }
                            >
                              {Math.round(vol * 100)}%
                            </AppText>
                          </Pressable>
                        ))}
                      </View>

                      {/* Original Clip Sound Mix */}
                      <View style={styles.volumeRow}>
                        <AppText variant="caption" color="secondary">
                          Clip sound:
                        </AppText>
                        {[0, 0.5, 1.0].map((vol) => (
                          <Pressable
                            key={vol}
                            style={[
                              styles.volStep,
                              originalVolume === vol && styles.volStepActive,
                            ]}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => {});
                              setOriginalVolume(vol);
                            }}
                          >
                            <AppText
                              variant="caption"
                              style={
                                originalVolume === vol
                                  ? styles.volStepTextActive
                                  : styles.volStepText
                              }
                            >
                              {vol === 0 ? 'Muted' : `${Math.round(vol * 100)}%`}
                            </AppText>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              </ScrollView>
            )}
          </View>

          {/* ─── Bottom Tabs ──────────────────────────────────────────────── */}
          <SafeAreaView edges={['bottom']} style={styles.tabsRow}>
            {(
              [
                { id: 'filters', label: 'Filters', icon: 'sliders' },
                { id: 'text', label: 'Text', icon: 'type' },
                { id: 'details', label: 'Details', icon: 'clock' },
                { id: 'audio', label: 'Audio', icon: 'music' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  style={styles.tabButton}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    setActiveTab(tab.id);
                  }}
                >
                  <Feather
                    name={tab.icon}
                    size={20}
                    color={isActive ? Colors.amber : Colors.textSecondary}
                  />
                  <AppText
                    variant="caption"
                    style={[
                      styles.tabLabel,
                      isActive && styles.tabLabelActive,
                    ]}
                  >
                    {tab.label}
                  </AppText>
                </Pressable>
              );
            })}
          </SafeAreaView>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  previewContainer: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.l,
    paddingTop: Spacing.s,
    zIndex: 30,
  },
  navButton: {
    minWidth: 60,
    paddingVertical: Spacing.xs,
  },
  screenTitle: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  doneText: {
    color: Colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  statusPill: {
    position: 'absolute',
    top: 80,
    alignSelf: 'center',
    backgroundColor: 'rgba(28, 28, 30, 0.85)',
    paddingHorizontal: Spacing.m,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    zIndex: 40,
    borderWidth: 0.5,
    borderColor: Colors.hairline,
  },
  statusText: {
    color: Colors.textPrimary,
    fontWeight: '500',
  },
  deleteItemBtn: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28, 28, 30, 0.9)',
    paddingHorizontal: Spacing.m,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    zIndex: 40,
    borderWidth: 0.5,
    borderColor: 'rgba(255, 59, 48, 0.3)',
  },
  bottomSheet: {
    backgroundColor: Colors.surface1,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    paddingTop: Spacing.m,
    borderTopWidth: 0.5,
    borderColor: Colors.separator,
  },
  toolContent: {
    minHeight: 88,
    paddingHorizontal: Spacing.l,
    justifyContent: 'center',
  },
  // Filter tool
  filterContainer: {
    gap: Spacing.xs,
  },
  filterRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  filterPill: {
    paddingHorizontal: Spacing.l,
    paddingVertical: Spacing.s,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface2,
  },
  filterPillActive: {
    backgroundColor: Colors.textPrimary,
  },
  filterLabel: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  filterLabelActive: {
    color: Colors.black,
    fontWeight: '700',
  },
  filterHint: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: 2,
  },
  // Text tool
  textToolContainer: {
    gap: Spacing.s,
  },
  segmentedToggle: {
    flexDirection: 'row',
    alignSelf: 'center',
    backgroundColor: Colors.surface2,
    borderRadius: Radii.pill,
    padding: 2,
  },
  toggleOption: {
    paddingHorizontal: Spacing.m,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  toggleOptionActive: {
    backgroundColor: Colors.hairline,
  },
  toggleText: {
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  toggleTextActive: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  textInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface2,
    borderRadius: Radii.button,
    paddingHorizontal: Spacing.m,
  },
  textInput: {
    flex: 1,
    height: 40,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  addTextButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Details tool
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  detailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.m,
    paddingVertical: Spacing.s,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface2,
  },
  detailPillText: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  // Audio tool
  audioScroll: {
    maxHeight: 220,
  },
  audioContainer: {
    gap: Spacing.m,
    paddingVertical: Spacing.xs,
  },
  audioSection: {
    gap: Spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  voActionLinks: {
    flexDirection: 'row',
    gap: Spacing.m,
    alignItems: 'center',
  },
  voiceoverControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.m,
    backgroundColor: Colors.surface2,
    padding: Spacing.m,
    borderRadius: Radii.button,
  },
  micButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.separator,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micButtonRecording: {
    backgroundColor: Colors.red,
  },
  voiceoverInfo: {
    flex: 1,
  },
  musicTrackScroll: {
    gap: Spacing.s,
    paddingVertical: 2,
  },
  trackPill: {
    paddingHorizontal: Spacing.m,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surface2,
  },
  trackPillActive: {
    backgroundColor: Colors.textPrimary,
  },
  trackPillText: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  trackPillTextActive: {
    color: Colors.black,
    fontWeight: '700',
  },
  musicControlsBlock: {
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  licenseText: {
    fontSize: 10,
  },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
    marginTop: 2,
  },
  volStep: {
    paddingHorizontal: Spacing.s,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: Colors.surface2,
  },
  volStepActive: {
    backgroundColor: Colors.hairline,
  },
  volStepText: {
    color: Colors.textSecondary,
  },
  volStepTextActive: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  // Bottom Tab Bar
  tabsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 0.5,
    borderColor: Colors.separator,
    paddingTop: Spacing.s,
  },
  tabButton: {
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: Spacing.m,
  },
  tabLabel: {
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  tabLabelActive: {
    color: Colors.amber,
    fontWeight: '600',
  },
});
