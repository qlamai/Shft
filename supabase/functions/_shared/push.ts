// supabase/functions/_shared/push.ts
// Shared helper for sending push notifications via Expo's Push API

export interface PushMessage {
  to: string;
  sound?: 'default' | null;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface PushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: Record<string, unknown>;
}

export interface PushResponse {
  data?: PushTicket[];
  errors?: Array<{
    code: string;
    message: string;
  }>;
}

/**
 * Sends push notifications in chunks of 100 to Expo's push service.
 */
export async function sendPushNotifications(
  messages: PushMessage[],
): Promise<PushResponse[]> {
  if (!messages || messages.length === 0) return [];

  // Filter out any invalid tokens
  const validMessages = messages.filter(
    (m) =>
      typeof m.to === 'string' &&
      (m.to.startsWith('ExponentPushToken[') || m.to.startsWith('ExpoPushToken[')),
  );

  if (validMessages.length === 0) return [];

  // Expo recommends batching at most 100 messages per request
  const chunks: PushMessage[][] = [];
  for (let i = 0; i < validMessages.length; i += 100) {
    chunks.push(validMessages.slice(i, i + 100));
  }

  const results: PushResponse[] = [];
  for (const chunk of chunks) {
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
        },
        body: JSON.stringify(chunk),
      });

      const data = (await response.json()) as PushResponse;
      results.push(data);
    } catch (err) {
      console.error('Failed to send Expo push batch:', err);
    }
  }

  return results;
}

/** Returns true if the current local hour in `timezone` is in quiet hours (23:00–07:59). */
export function isInQuietHours(timezone = 'Asia/Kolkata'): boolean {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'Asia/Kolkata',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date());
    const hour = parseInt(hourStr, 10) % 24;
    return hour >= 23 || hour < 8;
  } catch {
    return false;
  }
}

/**
 * Filter a list of recipient user IDs, removing any user who has
 * quiet_hours_enabled = true and is currently between 23:00 and 08:00 local time.
 */
export async function filterQuietHoursRecipients(
  // deno-lint-ignore no-explicit-any
  adminClient: any,
  userIds: string[],
): Promise<string[]> {
  if (userIds.length === 0) return [];

  const { data: profiles } = await adminClient
    .from('profiles')
    .select('id, quiet_hours_enabled, timezone')
    .in('id', userIds);

  if (!profiles || profiles.length === 0) return userIds;

  const profileMap = new Map<string, { quiet_hours_enabled?: boolean; timezone?: string }>(
    profiles.map((p: { id: string; quiet_hours_enabled?: boolean; timezone?: string }) => [
      p.id,
      p,
    ]),
  );

  return userIds.filter((uid) => {
    const prof = profileMap.get(uid);
    const enabled = prof?.quiet_hours_enabled ?? true;
    if (!enabled) return true;
    return !isInQuietHours(prof?.timezone || 'Asia/Kolkata');
  });
}

