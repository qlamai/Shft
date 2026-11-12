// src/lib/analytics.ts
// Privacy-first analytics client backed by PostHog HTTP REST API.
// Works 100% identically inside Expo Go, dev builds, and production without native conflicts.

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { useAppStore } from '@/store/useAppStore';

export type AnalyticsEvent =
  | 'signed_up'
  | 'profile_completed'
  | 'group_created'
  | 'invite_shared'
  | 'group_joined'
  | 'reveal_seen'
  | 'clip_recorded'
  | 'clip_upload_failed'
  | 'vlog_posted'
  | 'vlog_opened'
  | 'vlog_completed'
  | 'reaction_added'
  | 'comment_added'
  | 'reminder_opened'
  | 'account_deleted'
  | 'vlog_shared'
  | 'invite_link_opened'
  | 'install_from_invite'
  | 'joined_from_invite';

export interface EventPropertiesMap {
  signed_up: { method?: string };
  profile_completed: { hasAvatar?: boolean };
  group_created: { groupId?: string };
  invite_shared: { groupId?: string };
  group_joined: { groupId?: string };
  reveal_seen: { pickId?: string; isMe?: boolean };
  clip_recorded: { pickId?: string; durationSec?: number; position?: number };
  clip_upload_failed: { pickId?: string; retryCount?: number };
  vlog_posted: { vlogId?: string; clipCount?: number };
  vlog_opened: { vlogId?: string };
  vlog_completed: { vlogId?: string; totalClips?: number };
  reaction_added: { vlogId?: string; reactionType?: string };
  comment_added: { vlogId?: string };
  reminder_opened: { type?: string };
  account_deleted: Record<string, never>;
  vlog_shared: { vlogId?: string; groupId?: string };
  invite_link_opened: { code?: string };
  install_from_invite: { code?: string };
  joined_from_invite: { groupId?: string; code?: string };
}

const DISTINCT_ID_KEY = 'shft-analytics-distinct-id';
let cachedDistinctId: string | null = null;

async function getDistinctId(): Promise<string> {
  if (cachedDistinctId) return cachedDistinctId;
  try {
    const stored = await AsyncStorage.getItem(DISTINCT_ID_KEY);
    if (stored) {
      cachedDistinctId = stored;
      return stored;
    }
  } catch {
    // Ignore storage errors
  }

  const generated = Crypto.randomUUID();
  cachedDistinctId = generated;
  void AsyncStorage.setItem(DISTINCT_ID_KEY, generated).catch(() => { });
  return generated;
}

/**
 * Track an approved anonymous event.
 * If analytics is disabled by user in Settings or POSTHOG_KEY is not set, this is a complete no-op.
 * Never transmits PII, names, captions, messages, or video URLs.
 */
export async function track<E extends AnalyticsEvent>(
  event: E,
  properties?: EventPropertiesMap[E],
): Promise<void> {
  const isEnabled = useAppStore.getState().analyticsEnabled;
  if (!isEnabled) return;

  const apiKey = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  if (!apiKey) return;

  const host = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';
  const url = `${host.replace(/\/+$/, '')}/capture/`;

  try {
    const distinctId = await getDistinctId();

    const payload = {
      api_key: apiKey,
      event,
      properties: {
        distinct_id: distinctId,
        $lib: 'shft-analytics',
        $os: Platform.OS,
        ...(properties ?? {}),
      },
      timestamp: new Date().toISOString(),
    };

    // Fire-and-forget HTTP capture
    void fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }).catch(() => {
      // Silently discard capture failures
    });
  } catch {
    // Analytics failures must never throw or affect app execution
  }
}

