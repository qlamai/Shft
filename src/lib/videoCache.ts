// src/lib/videoCache.ts
// LRU disk video cache capped under 250 MB using expo-file-system/legacy.
// Pre-fetches first clip / stitched vlog for unwatched groups and evicts oldest items.

import * as LegacyFileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const MAX_CACHE_BYTES = 250 * 1024 * 1024; // 250 MB
const CACHE_DIR = `${LegacyFileSystem.cacheDirectory}shft_video_cache/`;
const META_KEY = 'shft_video_cache_meta_v1';

export interface CacheEntry {
  cacheKey: string;
  remoteUrl: string;
  localUri: string;
  sizeBytes: number;
  lastAccessedAt: number;
}

type CacheMetaIndex = Record<string, CacheEntry>;

let memoryIndex: CacheMetaIndex | null = null;
let isInitialising = false;
const inFlightDownloads = new Map<string, Promise<string>>();
let savePromiseChain: Promise<void> = Promise.resolve();

/**
 * Returns a tokenless base URL so varying signed tokens or cache busters
 * resolve to the exact same cache entry.
 */
export function getCacheKey(url: string): string {
  if (!url) return '';
  return url.split('?')[0];
}

/**
 * Deterministically hash tokenless base URL to create a safe local filename.
 */
function getFileNameForUrl(url: string): string {
  const clean = getCacheKey(url);
  const ext = clean.endsWith('.jpg') ? '.jpg' : '.mp4';

  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }
  const positive = Math.abs(hash).toString(36);
  return `v_${positive}${ext}`;
}

async function loadMetaIndex(): Promise<CacheMetaIndex> {
  if (memoryIndex !== null) return memoryIndex;
  try {
    const raw = await AsyncStorage.getItem(META_KEY);
    if (raw) {
      memoryIndex = JSON.parse(raw);
      return memoryIndex!;
    }
  } catch {}
  memoryIndex = {};
  return memoryIndex;
}

function saveMetaIndex(index: CacheMetaIndex): Promise<void> {
  memoryIndex = index;
  savePromiseChain = savePromiseChain
    .then(async () => {
      try {
        await AsyncStorage.setItem(META_KEY, JSON.stringify(index));
      } catch (err) {
        console.warn('[VideoCache] saveMetaIndex error:', err);
      }
    })
    .catch(() => {});
  return savePromiseChain;
}

/**
 * Initialise cache directory if not present.
 */
export async function initVideoCache(): Promise<void> {
  if (isInitialising) return;
  isInitialising = true;
  try {
    const dirInfo = await LegacyFileSystem.getInfoAsync(CACHE_DIR);
    if (!dirInfo.exists) {
      await LegacyFileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
    }
    await loadMetaIndex();
  } catch (err) {
    console.warn('[VideoCache] init error:', err);
  } finally {
    isInitialising = false;
  }
}

/**
 * Returns cached local file URI if already cached and exists on disk.
 */
export async function getCachedVideoUri(remoteUrl: string): Promise<string | null> {
  if (!remoteUrl) return null;
  const key = getCacheKey(remoteUrl);
  const index = await loadMetaIndex();
  const entry = index[key] || index[remoteUrl];
  if (!entry) return null;

  try {
    const info = await LegacyFileSystem.getInfoAsync(entry.localUri);
    if (info.exists) {
      // Touch lastAccessedAt (LRU)
      entry.lastAccessedAt = Date.now();
      void saveMetaIndex(index);
      return entry.localUri;
    } else {
      // Stale entry
      delete index[key];
      delete index[remoteUrl];
      void saveMetaIndex(index);
      return null;
    }
  } catch {
    return null;
  }
}

/**
 * Calculate total size of video cache.
 */
export async function getVideoCacheSizeBytes(): Promise<number> {
  const index = await loadMetaIndex();
  let total = 0;
  for (const key in index) {
    total += index[key].sizeBytes || 0;
  }
  return total;
}

/**
 * Format bytes into human-readable string (e.g. "14.2 MB").
 */
export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

/**
 * Evict oldest accessed entries until total cache is below MAX_CACHE_BYTES.
 */
async function evictOldestIfNeeded(): Promise<void> {
  const index = await loadMetaIndex();
  const entries = Object.values(index);
  let totalBytes = entries.reduce((sum, e) => sum + (e.sizeBytes || 0), 0);

  if (totalBytes <= MAX_CACHE_BYTES) return;

  // Sort ascending by lastAccessedAt (oldest first)
  entries.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  for (const entry of entries) {
    if (totalBytes <= MAX_CACHE_BYTES) break;
    try {
      await LegacyFileSystem.deleteAsync(entry.localUri, { idempotent: true });
      totalBytes -= entry.sizeBytes || 0;
      delete index[entry.cacheKey || entry.remoteUrl];
    } catch {
      // Continue next eviction
    }
  }

  await saveMetaIndex(index);
}

/**
 * Downloads a remote video / clip to local disk cache with LRU eviction.
 * Uses in-flight deduplication to avoid duplicate downloads of the same media.
 * Returns local file URI if successful, or remoteUrl if download fails.
 */
export async function prefetchVideo(remoteUrl: string): Promise<string> {
  if (!remoteUrl || !remoteUrl.startsWith('http')) return remoteUrl;

  const key = getCacheKey(remoteUrl);
  const inFlight = inFlightDownloads.get(key);
  if (inFlight) {
    return inFlight;
  }

  const downloadPromise = (async () => {
    await initVideoCache();

    // 1. Check existing
    const existing = await getCachedVideoUri(remoteUrl);
    if (existing) return existing;

    const targetFilename = getFileNameForUrl(key);
    const targetUri = `${CACHE_DIR}${targetFilename}`;

    try {
      const downloadResult = await LegacyFileSystem.downloadAsync(remoteUrl, targetUri);
      if (downloadResult.status === 200) {
        const fileInfo = await LegacyFileSystem.getInfoAsync(targetUri);
        const sizeBytes = fileInfo.exists && typeof fileInfo.size === 'number' ? fileInfo.size : 0;

        const index = await loadMetaIndex();
        index[key] = {
          cacheKey: key,
          remoteUrl,
          localUri: targetUri,
          sizeBytes,
          lastAccessedAt: Date.now(),
        };
        await saveMetaIndex(index);

        // Enforce 250 MB ceiling
        void evictOldestIfNeeded();
        return targetUri;
      }
    } catch (err) {
      console.warn('[VideoCache] Prefetch failed for:', remoteUrl, err);
    }

    return remoteUrl;
  })();

  inFlightDownloads.set(key, downloadPromise);
  try {
    return await downloadPromise;
  } finally {
    inFlightDownloads.delete(key);
  }
}

/**
 * Clears the entire disk video cache and removes index.
 * Returns bytes freed.
 */
export async function clearVideoCache(): Promise<number> {
  try {
    const bytesFreed = await getVideoCacheSizeBytes();
    await LegacyFileSystem.deleteAsync(CACHE_DIR, { idempotent: true });
    await LegacyFileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
    memoryIndex = {};
    await AsyncStorage.removeItem(META_KEY);
    return bytesFreed;
  } catch (err) {
    console.warn('[VideoCache] clearVideoCache error:', err);
    return 0;
  }
}
