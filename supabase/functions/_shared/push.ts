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

