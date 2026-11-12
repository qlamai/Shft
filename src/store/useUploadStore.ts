import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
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

const BACKOFF_DELAYS_MS = [2000, 5000, 15000, 60000];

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

        const activePickId = clipData.pickId;

        set((state) => ({
          // Auto-purge stale non-synced clips from previous pickIds
          queue: [
            ...state.queue.filter(
              (c) => c.status === 'synced' || c.pickId === activePickId,
            ),
            newClip,
          ],
          // Reset isProcessing if no upload loop is currently active
          isProcessing: activeUploadLoop ? state.isProcessing : false,
        }));

        // Clean dead clips and trigger queue processing immediately
        setTimeout(() => {
          void get()
            .cleanDeadClips(activePickId)
            .then(() => {
              void get().processQueue();
            });
        }, 50);
      },

      removeClipFromQueue: (clipId) => {
        set((state) => ({
          queue: state.queue.filter((c) => c.id !== clipId),
        }));
      },

      clearQueueForPick: (pickId) => {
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

          // If pickId is passed, purge any non-synced clips from other picks
          if (pickId && clip.pickId !== pickId) {
            deadIds.push(clip.id);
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
          // Purge non-synced clips from other picks, and reset failed/uploading clips for this pick to queued
          queue: state.queue
            .filter((c) => c.status === 'synced' || c.pickId === pickId)
            .map((c) =>
              c.pickId === pickId && c.status !== 'synced'
                ? { ...c, status: 'queued' as const, progress: 0, retryCount: 0 }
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
          while (true) {
            const currentQueue = get().queue;
            const pendingClips = currentQueue
              .filter((c) => c.status !== 'synced')
              .sort((a, b) => {
                // Prioritize fresh clips (0 retries) before repeatedly failing ones
                if (a.retryCount !== b.retryCount) {
                  return a.retryCount - b.retryCount;
                }
                return a.position - b.position;
              });

            if (pendingClips.length === 0) break;

            const clip = pendingClips[0];
            // If the next candidate has failed status, break out of loop so backoff setTimeout handles it
            if (clip.status === 'failed') break;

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
              // 2. Stream video natively directly from disk into Supabase Storage (120s timeout)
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

              // 3. Stream thumbnail safely if present (handles cache path permissions and base64 fallback)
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
                      }
                    : c,
                ),
              }));
            } catch (err) {
              console.warn('[Upload Failed Step]:', err);
              const nextRetry = clip.retryCount + 1;
              void track('clip_upload_failed', { pickId: clip.pickId, retryCount: nextRetry });
              const delay =
                BACKOFF_DELAYS_MS[
                  Math.min(nextRetry - 1, BACKOFF_DELAYS_MS.length - 1)
                ];

              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id
                    ? {
                        ...c,
                        status: 'failed',
                        retryCount: nextRetry,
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
          c.status !== 'synced' ? { ...c, status: 'queued', progress: 0, retryCount: 0 } : c,
        ),
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          activeUploadLoop = false;
          state.isProcessing = false;
          // Reset any non-synced clip to queued with 0 progress and 0 retries so they try again immediately
          state.queue = state.queue.map((c) =>
            c.status !== 'synced'
              ? { ...c, status: 'queued', progress: 0, retryCount: 0 }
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
