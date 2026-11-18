import { useState, useRef, useCallback } from 'react';
import * as Sharing from 'expo-sharing';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { Haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import {
  getVideoJobForVlog,
  getSignedMediaUrl,
  type Vlog,
  type Clip,
} from '@/lib/api';

export function useShareVlog(vlog?: Vlog | null, clips?: Clip[] | null) {
  const [isPreparing, setIsPreparing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const isCancelledRef = useRef(false);

  const cancelShare = useCallback(() => {
    isCancelledRef.current = true;
    setIsPreparing(false);
  }, []);

  const handleShare = useCallback(async () => {
    if (!vlog?.id) return;

    void Haptics.selectionAsync().catch(() => {});
    isCancelledRef.current = false;

    try {
      // 1. Check if there is an active video job
      let job = await getVideoJobForVlog(vlog.id);

      // If job is queued or processing, poll until done or timed out
      if (job && (job.status === 'queued' || job.status === 'processing')) {
        setIsPreparing(true);

        let attempts = 0;
        const maxAttempts = 25; // 25 * 2s = 50s max

        while (attempts < maxAttempts && !isCancelledRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          if (isCancelledRef.current) return;

          job = await getVideoJobForVlog(vlog.id);
          if (job?.status === 'done' || job?.status === 'failed') {
            break;
          }
          attempts++;
        }
      }

      if (isCancelledRef.current) return;

      // 2. Determine best video path to download & share:
      // Primary: magic.mp4 if magic cut used, or clips/{groupId}/{pickId}/share.mp4 (stitched with end card & watermark)
      // Fallback 1: vlog.stitched_path
      // Fallback 2: first clip
      let signedUrl: string | null = null;
      let variant: 'magic' | 'stitched' | 'fallback' = 'fallback';

      if (vlog.use_magic_cut && vlog.group_id && vlog.pick_id) {
        signedUrl = await getSignedMediaUrl(`${vlog.group_id}/${vlog.pick_id}/magic.mp4`);
        if (signedUrl) {
          variant = 'magic';
        }
      }

      if (!signedUrl && vlog.group_id && vlog.pick_id) {
        // Try share.mp4 first
        signedUrl = await getSignedMediaUrl(`${vlog.group_id}/${vlog.pick_id}/share.mp4`);
        if (signedUrl) {
          variant = 'stitched';
        }
      }

      if (!signedUrl && vlog.stitched_path) {
        signedUrl = await getSignedMediaUrl(vlog.stitched_path);
        if (signedUrl) {
          variant = 'stitched';
        }
      }

      if (!signedUrl && clips && clips.length > 0 && clips[0]?.storage_path) {
        signedUrl = await getSignedMediaUrl(clips[0].storage_path);
        if (signedUrl) {
          variant = 'fallback';
        }
      }

      if (!signedUrl) {
        setToastMessage('Video is still being prepared. Please try again soon.');
        return;
      }

      // 3. Download target video to local cache keyed by variant
      const cachedFileUri = `${LegacyFileSystem.cacheDirectory}share_${vlog.id}_${variant}.mp4`;
      const fileInfo = await LegacyFileSystem.getInfoAsync(cachedFileUri);

      let localUri = cachedFileUri;
      if (!fileInfo.exists) {
        const downloadRes = await LegacyFileSystem.downloadAsync(signedUrl, cachedFileUri);
        if (downloadRes.status !== 200) {
          throw new Error('Failed to download video.');
        }
        localUri = downloadRes.uri;
      }

      if (isCancelledRef.current) return;

      // 4. Open native share sheet via expo-sharing
      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) {
        setToastMessage('Sharing is not supported on this device.');
        return;
      }

      await Sharing.shareAsync(localUri, {
        mimeType: 'video/mp4',
        dialogTitle: 'Share your vlog',
        UTI: 'public.movie',
      });

      void track('vlog_shared', { vlogId: vlog.id, groupId: vlog.group_id });
    } catch (err: unknown) {
      console.warn('[useShareVlog] Sharing error:', err);
      const msg = err instanceof Error ? err.message : 'Couldn’t prepare video for sharing.';
      setToastMessage(msg);
    } finally {
      setIsPreparing(false);
    }
  }, [vlog, clips]);

  return {
    isPreparing,
    toastMessage,
    clearToast: () => setToastMessage(null),
    handleShare,
    cancelShare,
  };
}

