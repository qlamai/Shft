import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { supabase } from '@/lib/supabase';
import { addClipRow } from '@/lib/api';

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
  addClipToQueue: (clip: Omit<QueuedClip, 'status' | 'progress' | 'retryCount'>) => void;
  removeClipFromQueue: (clipId: string) => void;
  clearQueueForPick: (pickId: string) => void;
  processQueue: () => Promise<void>;
}

const BACKOFF_DELAYS_MS = [2000, 5000, 15000, 60000];

async function readFileAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  try {
    const res = await fetch(uri);
    return await res.arrayBuffer();
  } catch {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
}

export const useUploadStore = create<UploadStoreState>()(
  persist(
    (set, get) => ({
      queue: [],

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

      processQueue: async () => {
        const { queue } = get();
        const pendingClips = queue.filter(
          (c) => c.status === 'queued' || c.status === 'failed',
        );

        if (pendingClips.length === 0) return;

        for (const clip of pendingClips) {
          // Mark as uploading
          set((state) => ({
            queue: state.queue.map((c) =>
              c.id === clip.id ? { ...c, status: 'uploading', progress: 0.1 } : c,
            ),
          }));

          try {
            // 1. Upload video as ArrayBuffer
            const videoBuffer = await readFileAsArrayBuffer(clip.localVideoUri);
            const { error: videoError } = await supabase.storage
              .from('clips')
              .upload(clip.storagePath, videoBuffer, {
                contentType: 'video/mp4',
                upsert: true,
              });

            if (videoError) throw new Error(videoError.message);

            // Progress bump after video
            set((state) => ({
              queue: state.queue.map((c) =>
                c.id === clip.id ? { ...c, progress: 0.6 } : c,
              ),
            }));

            // 2. Upload thumbnail if available
            if (clip.localThumbUri) {
              const thumbBuffer = await readFileAsArrayBuffer(clip.localThumbUri);
              await supabase.storage
                .from('clips')
                .upload(clip.thumbStoragePath, thumbBuffer, {
                  contentType: 'image/jpeg',
                  upsert: true,
                });
            }

            set((state) => ({
              queue: state.queue.map((c) =>
                c.id === clip.id ? { ...c, progress: 0.85 } : c,
              ),
            }));

            // 3. Insert row into database
            const inserted = await addClipRow({
              pickId: clip.pickId,
              storagePath: clip.storagePath,
              durationSec: clip.durationSec,
              position: clip.position,
            });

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
          } catch {
            const nextRetry = clip.retryCount + 1;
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
      },
    }),
    {
      name: 'shft-upload-queue',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        queue: state.queue.map((c) =>
          c.status === 'uploading' ? { ...c, status: 'queued' } : c,
        ),
      }),
    },
  ),
);

