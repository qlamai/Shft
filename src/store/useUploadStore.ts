import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { supabase } from '@/lib/supabase';
import { addClipRow } from '@/lib/api';
import { track } from '@/lib/analytics';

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
}

const BACKOFF_DELAYS_MS = [2000, 5000, 15000, 60000];

function withTimeout<T>(promise: Promise<T>, timeoutMs = 45000, label = 'Operation'): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} timed out after ${timeoutMs / 1000}s`)),
        timeoutMs,
      ),
    ),
  ]);
}

/**
 * Stream binary file directly from disk into Supabase Storage using Expo's native C++/Kotlin uploader.
 * Bypasses the React Native JS bridge and networking polyfill to eliminate hangs and JS thread locks.
 */
async function uploadFileNative(
  bucket: string,
  storagePath: string,
  fileUri: string,
  contentType: string,
): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`;

  const result = await LegacyFileSystem.uploadAsync(uploadUrl, fileUri, {
    httpMethod: 'POST',
    uploadType: LegacyFileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
      'Content-Type': contentType,
      'x-upsert': 'true',
    },
  });

  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Storage upload failed (${result.status}): ${result.body}`);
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
          queue: [...state.queue.filter((c) => c.id !== newClip.id), newClip],
        }));

        // Trigger queue processing immediately
        setTimeout(() => {
          void get().processQueue();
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
        const candidateClips = pickId
          ? currentQueue.filter((c) => c.pickId === pickId && c.status !== 'synced')
          : currentQueue.filter((c) => c.status !== 'synced');

        const deadIds: string[] = [];
        for (const clip of candidateClips) {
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
          console.log('[Upload] Purged missing cache clips from queue:', deadIds);
          set((state) => ({
            queue: state.queue.filter((c) => !deadIds.includes(c.id)),
          }));
        }
      },

      retryFailedForPick: (pickId: string) => {
        // Reset all non-synced clips for this pick to queued and progress 0
        set((state) => ({
          isProcessing: false,
          queue: state.queue.map((c) =>
            c.pickId === pickId && c.status !== 'synced'
              ? { ...c, status: 'queued', progress: 0, retryCount: 0 }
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

      processQueue: async () => {
        if (get().isProcessing) return;
        set({ isProcessing: true });

        try {
          const currentQueue = get().queue;
          const pendingClips = currentQueue.filter((c) => c.status !== 'synced');

          if (pendingClips.length === 0) return;

          for (const clip of pendingClips) {
            // 1. Verify local video file still exists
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
                '[Upload 1/3] Streaming video natively:',
                clip.localVideoUri,
                clip.storagePath,
              );
              await withTimeout(
                uploadFileNative(
                  'clips',
                  clip.storagePath,
                  clip.localVideoUri,
                  'video/mp4',
                ),
                45000,
                'Native video upload',
              );

              // Progress bump after video upload completes
              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id ? { ...c, progress: 0.65 } : c,
                ),
              }));

              // 3. Stream thumbnail natively if present
              if (clip.localThumbUri) {
                try {
                  const thumbInfo = await LegacyFileSystem.getInfoAsync(clip.localThumbUri);
                  if (thumbInfo.exists) {
                    console.log(
                      '[Upload 2/3] Streaming thumb natively:',
                      clip.localThumbUri,
                      clip.thumbStoragePath,
                    );
                    await withTimeout(
                      uploadFileNative(
                        'clips',
                        clip.thumbStoragePath,
                        clip.localThumbUri,
                        'image/jpeg',
                      ),
                      15000,
                      'Native thumbnail upload',
                    );
                  }
                } catch (thumbErr) {
                  console.warn('[Upload] Thumbnail upload warning (non-fatal):', thumbErr);
                }
              }

              set((state) => ({
                queue: state.queue.map((c) =>
                  c.id === clip.id ? { ...c, progress: 0.85 } : c,
                ),
              }));

              // 4. Insert row into database
              console.log('[Upload 3/3] Inserting clip row in Postgres...');
              const inserted = await addClipRow({
                pickId: clip.pickId,
                storagePath: clip.storagePath,
                durationSec: clip.durationSec,
                position: clip.position,
              });

              console.log('[Upload 3/3] Clip row inserted!', inserted.id);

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
              console.warn('[Upload Retry]', err);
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
