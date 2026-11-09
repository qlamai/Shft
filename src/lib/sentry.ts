// src/lib/sentry.ts
// Safe crash reporting client with PII scrubbing and graceful Expo Go fallback.

import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Sentry from '@sentry/react-native';

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export function initSentry(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  // Skip in Expo Go or when DSN is not configured
  if (!dsn || isExpoGo) {
    return;
  }

  try {
    Sentry.init({
      dsn,
      debug: false,
      enableAutoSessionTracking: true,
      // Strip PII, media URLs, captions, and comments before sending
      beforeSend(event) {
        if (event.request) {
          delete event.request.data;
          delete event.request.cookies;
        }

        if (event.user) {
          delete event.user.email;
          delete event.user.ip_address;
          delete event.user.username;
        }

        if (event.breadcrumbs) {
          event.breadcrumbs = event.breadcrumbs.map((b) => {
            if (b.data) {
              const sanitized: Record<string, unknown> = {};
              for (const [key, val] of Object.entries(b.data)) {
                // Strip video signed URLs, storage paths, captions, and comments
                if (
                  key.toLowerCase().includes('url') ||
                  key.toLowerCase().includes('path') ||
                  key.toLowerCase().includes('caption') ||
                  key.toLowerCase().includes('comment') ||
                  key.toLowerCase().includes('body')
                ) {
                  sanitized[key] = '[Scrubbed]';
                } else {
                  sanitized[key] = val;
                }
              }
              return { ...b, data: sanitized };
            }
            return b;
          });
        }

        return event;
      },
    });
  } catch (err) {
    console.warn('[Sentry] Skipped initialization:', err);
  }
}

export function captureException(error: unknown, context?: Record<string, unknown>): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn || isExpoGo) return;

  try {
    Sentry.captureException(error, { extra: context });
  } catch {
    // Fail silently in unsupported environments
  }
}

