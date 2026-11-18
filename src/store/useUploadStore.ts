import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { supabase } from '@/lib/supabase';
import { addClipRow, updateClipEdits as apiUpdateClipEdits, uploadVoiceoverAudio } from '@/lib/api';
import { track } from '@/lib/analytics';
import type { ClipOverlays } from '@/types/creative';

export interface QueuedClip {
  id: string; // random UUID
  pickId: string;
  groupId: string;
  localVideoUri: string;
  localThumbUri: string;
  storagePath: string; // {groupId}/{pickId}/{clipId}.mp4
  thumbStoragePath: string; // {groupId}/{pickId}/{clipId}.jpg
  position: number;
  durationSec: number;
  recordedAt: string;
  status: 'queued' | 'uploading' | 'synced' | 'failed';
  progress: number; // 0 to 1
  retryCount: number;
  nextRetryAt?: number;
  dbClipId?: string; // id returned by Postgres once inserted
  source?: 'camera' | 'gallery';
  overlays?: ClipOverlays | null;
  musicTrackId?: string | null;
}

interface UploadStoreState {
  queue: QueuedClip[];
  isProcessing: boolean;
  addClipToQueue: (clip: Omit<QueuedClip, 'status' | 'progress' | 'retryCount'>) => void;
  removeClipFromQueue: (clipId: string) => void;
  clearQueueForPick: (pickId: string) => void;
  clearStuckClips: (pickId?: string) => void;
  cleanDeadClips: (pickId?: string) => Promise<void>;
  processQueue: () => Promise<void>;
  retryFailedForPick: (pickId: string) => void;
  updateClipEdits: (
    clipId: string,
    edits: { overlays?: ClipOverlays; musicTrackId?: string | null },
  ) => Promise<void>;
}

const PENDING_DIR = `${LegacyFileSystem.documentDirectory}pending_clips/`;

async function ensurePendingDir(): Promise<void> {
  try {
    const dirInfo = await LegacyFileSystem.getInfoAsync(PENDING_DIR);
    if (!dirInfo.exists) {
      await LegacyFileSystem.makeDirectoryAsync(PENDING_DIR, { intermediates: true });
    }
  } catch (err) {
    console.warn('[UploadStore] ensurePendingDir error:', err);
  }
}

async function persistToPendingDir(uri: string, filename: string): Promise<string> {
  if (!uri) return uri;
  try {
    await ensurePendingDir();
    const dest = `${PENDING_DIR}${filename}`;
    if (uri === dest) return dest;
    await LegacyFileSystem.copyAsync({ from: uri, to: dest });
    return dest;
  } catch (err) {
    console.warn('[UploadStore] Failed to copy to pending directory, falling back to original:', err);
    return uri;
  }
}

/**
 * Synchronous module-level lock preventing duplicate parallel loops
 * triggered on the same JS tick by multiple effects or triggers.
 */
let activeUploadLoop = false;

/**
 * Stream binary file directly from disk into Supabase Storage using Expo's native C++/Kotlin uploader.
 * Bypasses the React Native JS bridge and networking polyfill to eliminate hangs and JS thread locks.
 * Supports live progress tracking and cancels the native network stream if the timeout triggers.
 */
async function uploadFileNative(
  bucket: string,
  storagePath: string,
  fileUri: string,
  contentType: string,
  timeoutMs = 240_000,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`;

  const uploadTask = LegacyFileSystem.createUploadTask(
    uploadUrl,
    fileUri,
    {
      httpMethod: 'POST',
      uploadType: LegacyFileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
    },
    (progressData) => {
      if (progressData.totalBytesExpectedToSend > 0 && onProgress) {
        const fraction = Math.min(
          1,
          Math.max(0, progressData.totalBytesSent / progressData.totalBytesExpectedToSend),
        );
        onProgress(fraction);
      }
    },
  );

  let timerId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      console.warn(`[Upload Timeout] Cancelling native task after ${timeoutMs / 1000}s:`, storagePath);
      void uploadTask.cancelAsync().catch(() => {});
      reject(new Error(`Storage upload timed out after ${timeoutMs / 1000}s`));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([uploadTask.uploadAsync(), timeoutPromise]);
    const bodyLower = (result?.body || '').toLowerCase();
    const isDuplicate =
      result?.status === 409 ||
      bodyLower.includes('already exists') ||
      bodyLower.includes('duplicate');

    if (isDuplicate) {
      console.log('[Upload] File already exists in storage, treated as success:', storagePath);
      return;
    }

    if (!result || result.status < 200 || result.status >= 300) {
      throw new Error(
        `Storage upload failed (${result?.status ?? 'unknown'}): ${result?.body ?? ''}`,
      );
    }
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

/**
 * Safely upload small thumbnail (~80 KB).
 * Reads the small .jpg thumbnail directly as base64 and uploads it as an ArrayBuffer
 * via Supabase Storage in a single clean call without createUploadTask or native streaming issues.
 */
async function uploadThumbnailSafe(
  storagePath: string,
  localThumbUri: string,
): Promise<void> {
  try {
    const base64 = await LegacyFileSystem.readAsStringAsync(localThumbUri, {
      encoding: LegacyFileSystem.EncodingType.Base64,
    });
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const { error } = await supabase.storage
      .from('clips')
      .upload(storagePath, bytes.buffer, {
        contentType: 'image/jpeg',
        upsert: false,
      });

    if (error) {
      const errorMsg = error.message?.toLowerCase() || '';
      if (
        errorMsg.includes('already exists') ||
        errorMsg.includes('duplicate') ||
        (error as { statusCode?: string }).statusCode === '409'
      ) {
        console.log('[Upload 2/3] Thumbnail already exists in storage, treated as success:', storagePath);
        return;
      }
      throw error;
    }

    console.log('[Upload 2/3] Thumbnail uploaded:', storagePath);
  } catch (err) {
    console.warn('[Upload 2/3] Thumbnail upload error (non-fatal):', err);
  }
}

let listenersRegistered = false;
function registerRetryListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  try {
    Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        const store = useUploadStore.getState();
        const hasPending = store.queue.some(
          (c) => c.status !== 'synced' || (c.overlays?.voiceoverUri && !c.overlays?.voiceoverPath),
        );
        if (hasPending) {
          useUploadStore.setState((s) => ({
            queue: s.queue.map((c) =>
              c.status === 'failed' ? { ...c, status: 'queued', nextRetryAt: undefined } : c,
            ),
          }));
          void store.processQueue();
        }
      }
    });
  } catch (err) {
    console.warn('[UploadStore] Failed to register network listener:', err);
  }

  try {
    AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const store = useUploadStore.getState();
        const hasPending = store.queue.some(
          (c) => c.status !== 'synced' || (c.overlays?.voiceoverUri && !c.overlays?.voiceoverPath),
        );
        if (hasPending) {
          useUploadStore.setState((s) => ({
            queue: s.queue.map((c) =>
              c.status === 'failed' ? { ...c, status: 'queued', nextRetryAt: undefined } : c,
            ),
          }));
          void store.processQueue();
        }
      }
    });
  } catch (err) {
    console.warn('[UploadStore] Failed to register app state listener:', err);
  }
}

export const useUploadStore = create<UploadStoreState>()(
  persist(
    (set, get) => ({
      queue: [],
      isProcessing: false,

      addClipToQueue: (clipData) => {
        const newClip: QueuedClip = {
          ...clipData,
          status: 'queued',
          progress: 0,
          retryCount: 0,
        };

        set((state) => ({
          // Preserve multi-group picks! Keep all existing clips from all groups and picks
          queue: [...state.queue, newClip],
          // Reset isProcessing if no upload loop is currently active
          isProcessing: activeUploadLoop ? state.isProcessing : false,
        }));

        // Persist video and thumb into pending_clips/ so OS temporary directory cleaners do not purge them
        void (async () => {
          try {
            const ext = clipData.localVideoUri.endsWith('.mov') ? '.mov' : '.mp4';
            const persistedVideo = await persistToPendingDir(
              clipData.localVideoUri,
              `${clipData.id}${ext}`,
            );
            let persistedThumb = clipData.localThumbUri;
            if (clipData.localThumbUri) {
              persistedThumb = await persistToPendingDir(
                clipData.localThumbUri,
                `${clipData.id}_thumb.jpg`,
              );
            }

            set((state) => ({
              queue: state.queue.map((c) =>
                c.id === clipData.id
                  ? { ...c, localVideoUri: persistedVideo, localThumbUri: persistedThumb }
                  : c,
              ),
            }));
          } catch (err) {
            console.warn('[UploadStore] Background persistence error:', err);
          }
        })();

        // Clean dead clips and trigger queue processing immediately
        setTimeout(() => {
          void get()
            .cleanDeadClips()
            .then(() => {
              void get().processQueue();
            });
        }, 50);
      },

      removeClipFromQueue: (clipId) => {
        const clip = get().queue.find((c) => c.id === clipId);
        if (clip) {
          if (clip.localVideoUri?.includes('pending_clips')) {
            void LegacyFileSystem.deleteAsync(clip.localVideoUri, { idempotent: true }).catch(() => {});
          }
          if (clip.localThumbUri?.includes('pending_clips')) {
            void LegacyFileSystem.deleteAsync(clip.localThumbUri, { idempotent: true }).catch(() => {});
          }
        }
        set((state) => ({
          queue: state.queue.filter((c) => c.id !== clipId),
        }));
      },

      clearQueueForPick: (pickId) => {
        const targets = get().queue.filter((c) => c.pickId === pickId);
        for (const clip of targets) {
          if (clip.localVideoUri?.includes('pending_clips')) {
            void LegacyFileSystem.deleteAsync(clip.localVideoUri, { idempotent: true }).catch(() => {});
          }
          if (clip.localThumbUri?.includes('pending_clips')) {
            void LegacyFileSystem.deleteAsync(clip.localThumbUri, { idempotent: true }).catch(() => {});
          }
        }
        set((state) => ({
          queue: state.queue.filter((c) => c.pickId !== pickId),
        }));
      },

      clearStuckClips: (pickId?: string) => {
        set((state) => ({
          isProcessing: false,
          queue: pickId
            ? state.queue.filter((c) => c.pickId !== pickId || c.status === 'synced')
            : state.queue.filter((c) => c.status === 'synced'),
        }));
      },

      cleanDeadClips: async (pickId?: string) => {
        const currentQueue = get().queue;
        const deadIds: string[] = [];

        for (const clip of currentQueue) {
          if (clip.status === 'synced') continue;

          // If pickId is passed, only inspect clips for that pick, preserving other picks
          if (pickId && clip.pickId !== pickId) {
            continue;
          }

          try {
            const info = await LegacyFileSystem.getInfoAsync(clip.localVideoUri);
            if (!info.exists) {
              deadIds.push(clip.id);
            }
          } catch {
            deadIds.push(clip.id);
          }
        }

        if (deadIds.length > 0) {
          console.log('[Upload] Purged dead / stale clips from queue:', deadIds);
          set((state) => ({
            queue: state.queue.filter((c) => !deadIds.includes(c.id)),
          }));
        }
      },

      retryFailedForPick: (pickId: string) => {
        set((state) => ({
          isProcessing: activeUploadLoop ? state.isProcessing : false,
          // Preserve clips from other picks, and reset failed/uploading clips for this pick to queued
          queue: state.queue.map((c) =>
            c.pickId === pickId && c.status !== 'synced'
              ? { ...c, status: 'queued' as const, progress: 0, retryCount: 0, nextRetryAt: undefined }
              : c,
          ),
        }));

        setTimeout(() => {
          void get()
            .cleanDeadClips(pickId)
            .then(() => {
              void get().processQueue();
            });
        }, 50);
      },

      updateClipEdits: async (clipId: string, edits) => {
        set((state) => ({
          queue: state.queue.map((c) =>
            c.id === clipId || c.dbClipId === clipId
              ? {
                  ...c,
                  overlays: edits.overlays !== undefined ? edits.overlays : c.overlays,
                  musicTrackId: edits.musicTrackId !== undefined ? edits.musicTrackId : c.musicTrackId,
                }
              : c,
          ),
        }));

        // If already saved to database, also update row in Postgres
        const target = get().queue.find((c) => c.id === clipId || c.dbClipId === clipId);
        const dbId = target?.dbClipId;
        if (dbId) {
          try {
            await apiUpdateClipEdits(dbId, edits);
          } catch (err) {
            console.warn('[useUploadStore] Failed to sync edits to DB:', err);
          }
        }
      },

      processQueue: async () => {
        // Synchronous lock prevents duplicate parallel loops triggered on the same JS tick
        if (activeUploadLoop) return;
        activeUploadLoop = true;
        set({ isProcessing: true });

        try {
          // 0. Sync any pending offline voiceovers for already synced clips
          const clipsWithPendingVo = get().queue.filter(
            (c) => c.overlays?.voiceoverUri && !c.overlays?.voiceoverPath,
          );
          for (const voClip of clipsWithPendingVo) {
            try {
              const voInfo = await LegacyFileSystem.getInfoAsync(voClip.overlays!.voiceoverUri!);
              if (voInfo.exists) {
                const voPath = await uploadVoiceoverAudio(
                  voClip.groupId,
                  voClip.pickId,
                  voClip.id,
                  voClip.overlays!.voiceoverUri!,
                );
                const updatedOv: ClipOverlays = {
                  ...voClip.overlays!,
                  voiceoverPath: voPath,
                };
                set((state) => ({
                  queue: state.queue.map((c) =>
                    c.id === voClip.id ? { ...c, overlays: updatedOv } : c,
                  ),
                }));
                if (voClip.dbClipId) {
                  await apiUpdateClipEdits(voClip.dbClipId, { overlays: updatedOv });
                }
              }
            } catch (voErr) {
              console.warn('[Upload] Offline voiceover sync error:', voErr);
            }
          }

          while (true) {
            const now = Date.now();
            const currentQueue = get().queue;
            const nonSynced = currentQueue.filter((c) => c.status !== 'synced');
            if (nonSynced.length === 0) break;

            const pendingClips = nonSynced
              .filter(
                (c) =>
                  c.status === 'queued' ||
                  c.status === 'uploading' ||
                  (c.status === 'failed' && (!c.nextRetryAt || c.nextRetryAt <= now)),
              )
              .sort((a, b) => {
                // Prioritize fresh clips (0 retries) before repeatedly failing ones
                if (a.retryCount !== b.retryCount) {
                  return a.retryCount - b.retryCount;
                }
                return a.position - b.position;
              });

            if (pendingClips.length === 0) {
              // Check if any non-synced clips are waiting for their nextRetryAt
              const nextRetries = nonSynced
                .filter((c) => c.status === 'failed' && c.nextRetryAt && c.nextRetryAt > now)
                .map((c) => c.nextRetryAt! - now);
              if (nextRetries.length > 0) {
                const minWait = Math.min(...nextRetries);
                setTimeout(() => {
                  void get().processQueue();
                }, Math.max(500, minWait));
              }
              break;
            }

            const clip = pendingClips[0];

            // 1. Verify local video file still exists & get file size in KB
            let fileSizeKb = 0;
            try {
              const info = await LegacyFileSystem.getInfoAsync(clip.localVideoUri);
              if (!info.exists) {
                console.warn(
                  '[Upload] Local video file does not exist, removing dead clip from queue:',
                  clip.id,
                  clip.localVideoUri,
                );
                set((state) => ({
                  queue: state.queue.filter((c) => c.id !== clip.id),
                }));
                continue;
              }
              fileSizeKb = info.size ? Math.round(info.size / 1024) : 0;
            } catch (fsErr) {
              console.warn('[Upload] Could not check file info:', fsErr);
            }

            // Mark clip as uploading (10%)
            set((state) => ({
              queue: state.queue.map((c) =>
                c.id === clip.id ? { ...c, status: 'uploading', progress: 0.1 } : c,
              ),
            }));

            try {
              // 2. Stream video natively directly from disk into Supabase Storage
              console.log(
                `[Upload 1/3] Streaming video (${fileSizeKb} KB):`,
                clip.localVideoUri,
                clip.storagePath,
              );
              await uploadFileNative(
                'clips',
                clip.storagePath,
                clip.localVideoUri,
                'video/mp4',
                240_000,
                (fraction) => {
                  const progress = Math.round((0.1 + fraction * 0.75) * 100) / 100;
                  set((state) => ({
                    queue: state.queue.map((c) =>
                      c.id === clip.id ? { ...c, progress } : c,
                    ),
                  }));
                },
              );

              // Progress bump after video upload completes
              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id ? { ...c, progress: 0.85 } : c,
                ),
              }));

              // 3. Stream thumbnail safely if present
              if (clip.localThumbUri) {
                try {
                  const thumbInfo = await LegacyFileSystem.getInfoAsync(clip.localThumbUri);
                  if (thumbInfo.exists) {
                    const thumbSizeKb = thumbInfo.size ? Math.round(thumbInfo.size / 1024) : 0;
                    console.log(
                      `[Upload 2/3] Streaming thumb (${thumbSizeKb} KB):`,
                      clip.localThumbUri,
                      clip.thumbStoragePath,
                    );
                    await uploadThumbnailSafe(
                      clip.thumbStoragePath,
                      clip.localThumbUri,
                    );
                  }
                } catch (thumbErr) {
                  console.warn('[Upload] Thumbnail upload warning (non-fatal):', thumbErr);
                }
              }

              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id ? { ...c, progress: 0.95 } : c,
                ),
              }));

              // Grab latest edits made while video/thumb were uploading
              let latestClip = get().queue.find((c) => c.id === clip.id) ?? clip;

              // Upload pending local voiceover audio before creating/updating DB row if needed
              if (latestClip.overlays?.voiceoverUri && !latestClip.overlays.voiceoverPath) {
                try {
                  const voInfo = await LegacyFileSystem.getInfoAsync(latestClip.overlays.voiceoverUri);
                  if (voInfo.exists) {
                    const voPath = await uploadVoiceoverAudio(
                      latestClip.groupId,
                      latestClip.pickId,
                      latestClip.id,
                      latestClip.overlays.voiceoverUri,
                    );
                    const updatedOv: ClipOverlays = {
                      ...latestClip.overlays,
                      voiceoverPath: voPath,
                    };
                    latestClip = { ...latestClip, overlays: updatedOv };
                    set((state) => ({
                      queue: state.queue.map((c) =>
                        c.id === clip.id ? { ...c, overlays: updatedOv } : c,
                      ),
                    }));
                  }
                } catch (voErr) {
                  console.warn('[Upload] Voiceover upload warning (non-fatal):', voErr);
                }
              }

              // 4. Insert row into database
              console.log('[Upload 3/3] Inserting clip row in Postgres...');
              const inserted = await addClipRow({
                pickId: latestClip.pickId,
                storagePath: latestClip.storagePath,
                durationSec: latestClip.durationSec,
                position: latestClip.position,
                recordedAt: latestClip.recordedAt,
                source: latestClip.source ?? 'camera',
                overlays: latestClip.overlays,
                musicTrackId: latestClip.musicTrackId,
              });

              console.log('[Upload 3/3] Clip row inserted!', inserted.id);

              // Check if user edited overlays/music while DB insert was in flight
              const postInsertClip = get().queue.find((c) => c.id === clip.id);
              if (
                postInsertClip &&
                (postInsertClip.overlays !== latestClip.overlays ||
                  postInsertClip.musicTrackId !== latestClip.musicTrackId)
              ) {
                try {
                  await apiUpdateClipEdits(inserted.id, {
                    overlays: postInsertClip.overlays ?? undefined,
                    musicTrackId: postInsertClip.musicTrackId,
                  });
                } catch (syncErr) {
                  console.warn('[Upload] Post-insert edit sync warning:', syncErr);
                }
              }

              // Mark as synced!
              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id
                    ? {
                        ...c,
                        status: 'synced',
                        progress: 1.0,
                        dbClipId: inserted.id,
                        nextRetryAt: undefined,
                      }
                    : c,
                ),
              }));
            } catch (err) {
              console.warn('[Upload Failed Step]:', err);
              const nextRetry = clip.retryCount + 1;
              void track('clip_upload_failed', { pickId: clip.pickId, retryCount: nextRetry });

              // Exponential backoff: 2s, 4s, 8s, 16s, 32s, max 60s
              const delay = Math.min(60000, 1000 * Math.pow(2, nextRetry));
              const nextRetryAt = Date.now() + delay;

              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id
                    ? {
                        ...c,
                        status: 'failed',
                        retryCount: nextRetry,
                        nextRetryAt,
                      }
                    : c,
                ),
              }));

              // Schedule retry with backoff
              setTimeout(() => {
                void get().processQueue();
              }, delay);
            }
          }
        } finally {
          activeUploadLoop = false;
          set({ isProcessing: false });
        }
      },
    }),
    {
      name: 'shft-upload-queue',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        queue: state.queue.map((c) =>
          c.status !== 'synced'
            ? { ...c, status: 'queued', progress: 0, retryCount: 0, nextRetryAt: undefined }
            : c,
        ),
      }),
      onRehydrateStorage: () => (state) => {
        registerRetryListeners();
        if (state) {
          activeUploadLoop = false;
          state.isProcessing = false;
          // Reset any non-synced clip to queued with 0 progress and 0 retries so they try again immediately
          state.queue = state.queue.map((c) =>
            c.status !== 'synced'
              ? { ...c, status: 'queued', progress: 0, retryCount: 0, nextRetryAt: undefined }
              : c,
          );

          // Clean dead clips and kick off upload queue
          setTimeout(() => {
            void state.cleanDeadClips().then(() => {
              void state.processQueue();
            });
          }, 150);
        }
      },
    },
  ),
);

// Register listeners on module load
registerRetryListeners();
