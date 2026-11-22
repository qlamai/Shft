import { useState, useRef, useCallback } from 'react';
import * as Sharing from 'expo-sharing';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { Haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import {
  getSignedMediaUrl,
  getVlogClips,
  type Vlog,
  type Clip,
  type SignedClip,
} from '@/lib/api';

export function useShareVlog(
  vlog?: Vlog | null,
  clips?: (Clip | SignedClip)[] | null,
) {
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
    setIsPreparing(true);

    try {
      let localUri: string | null = null;

      // 1. If vlog has a completed stitched video, try downloading and sharing that first
      if (vlog.stitched_path) {
        let stitchedSignedUrl: string | null = null;
        let variant: 'magic' | 'stitched' = 'stitched';

        if (vlog.use_magic_cut && vlog.magic_cut_path) {
          stitchedSignedUrl = await getSignedMediaUrl(vlog.magic_cut_path);
          if (stitchedSignedUrl) variant = 'magic';
        }

        if (!stitchedSignedUrl && vlog.group_id && vlog.pick_id) {
          stitchedSignedUrl = await getSignedMediaUrl(`${vlog.group_id}/${vlog.pick_id}/share.mp4`);
          if (stitchedSignedUrl) variant = 'stitched';
        }

        if (!stitchedSignedUrl) {
          stitchedSignedUrl = await getSignedMediaUrl(vlog.stitched_path);
          if (stitchedSignedUrl) variant = 'stitched';
        }

        if (stitchedSignedUrl && !isCancelledRef.current) {
          const cachedFileUri = `${LegacyFileSystem.cacheDirectory}share_${vlog.id}_${variant}.mp4`;
          try {
            const fileInfo = await LegacyFileSystem.getInfoAsync(cachedFileUri);
            if (fileInfo.exists && (fileInfo.size ?? 0) > 1024) {
              localUri = cachedFileUri;
            } else {
              const downloadRes = await LegacyFileSystem.downloadAsync(stitchedSignedUrl, cachedFileUri);
              if (downloadRes.status === 200) {
                localUri = downloadRes.uri;
              } else {
                await LegacyFileSystem.deleteAsync(cachedFileUri, { idempotent: true }).catch(() => {});
              }
            }
          } catch {
            await LegacyFileSystem.deleteAsync(cachedFileUri, { idempotent: true }).catch(() => {});
          }
        }
      }

      if (isCancelledRef.current) return;

      // 2. Fallback: When stitched_path is null (or stitched download failed), cleanly fall back to first clip's signed video URL
      if (!localUri) {
        let clipList = clips && clips.length > 0 ? clips : null;

        // If clips was not passed or is empty, fetch dynamically
        if (!clipList) {
          try {
            const fetched = await getVlogClips(vlog.pick_id || vlog.id);
            if (fetched && fetched.length > 0) {
              clipList = fetched;
            }
          } catch (err) {
            console.warn('[useShareVlog] Failed to fetch clips for fallback:', err);
          }
        }

        const firstClip = clipList?.[0];
        let clipUrl: string | null = null;

        if (firstClip) {
          if ('signedUrl' in firstClip && typeof firstClip.signedUrl === 'string' && firstClip.signedUrl) {
            clipUrl = firstClip.signedUrl;
          } else if ('storage_path' in firstClip && firstClip.storage_path) {
            clipUrl = await getSignedMediaUrl(firstClip.storage_path);
          } else if ('clip' in firstClip && firstClip.clip?.storage_path) {
            clipUrl = await getSignedMediaUrl(firstClip.clip.storage_path);
          }
        }

        if (isCancelledRef.current) return;

        if (!clipUrl) {
          setToastMessage('Video is still being prepared. Please try again soon.');
          return;
        }

        const clipCacheUri = `${LegacyFileSystem.cacheDirectory}share_${vlog.id}_fallback.mp4`;
        try {
          const clipFileInfo = await LegacyFileSystem.getInfoAsync(clipCacheUri);
          if (clipFileInfo.exists && (clipFileInfo.size ?? 0) > 1024) {
            localUri = clipCacheUri;
          } else {
            const downloadRes = await LegacyFileSystem.downloadAsync(clipUrl, clipCacheUri);
            if (downloadRes.status === 200) {
              localUri = downloadRes.uri;
            } else {
              await LegacyFileSystem.deleteAsync(clipCacheUri, { idempotent: true }).catch(() => {});
              throw new Error('Failed to download video.');
            }
          }
        } catch (downloadErr) {
          await LegacyFileSystem.deleteAsync(clipCacheUri, { idempotent: true }).catch(() => {});
          throw downloadErr;
        }
      }

      if (isCancelledRef.current) return;

      if (!localUri) {
        setToastMessage('Video is still being prepared. Please try again soon.');
        return;
      }

      // 3. Open native share sheet via expo-sharing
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

