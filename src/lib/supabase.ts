import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import type { Database } from '@/types/database';

const rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const rawAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  rawUrl &&
  rawAnonKey &&
  rawUrl.trim() !== '' &&
  rawAnonKey.trim() !== '' &&
  rawUrl.startsWith('http') &&
  !rawUrl.includes('your-project')
);

// Safe fallback prevents createClient from throwing at module evaluation time if env is missing
const supabaseUrl = isSupabaseConfigured
  ? rawUrl!
  : 'https://placeholder.supabase.co';
const supabaseAnonKey = isSupabaseConfigured
  ? rawAnonKey!
  : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder';

// ─── Robust Auth Storage Wrapper with Resilient Session Backup ────────────────
export const BACKUP_SESSION_KEY = 'shft_persisted_session_backup';

let isExplicitSignOutInProgress = false;

export function markExplicitSignOut(): void {
  isExplicitSignOutInProgress = true;
}

export function isSignOutActive(): boolean {
  return isExplicitSignOutInProgress;
}

export async function clearPersistedSession(): Promise<void> {
  isExplicitSignOutInProgress = true;
  try {
    await AsyncStorage.removeItem(BACKUP_SESSION_KEY);
    const allKeys = await AsyncStorage.getAllKeys();
    const authKeys = allKeys.filter((k) => k.endsWith('-auth-token'));
    if (authKeys.length > 0) {
      await AsyncStorage.multiRemove(authKeys);
    }
  } catch (e) {
    console.warn('[Auth] clearPersistedSession error:', e);
  }
}

export async function getPersistedSessionBackup(): Promise<any | null> {
  try {
    const raw = await AsyncStorage.getItem(BACKUP_SESSION_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
    // Also scan all keys for any existing Supabase auth token
    const allKeys = await AsyncStorage.getAllKeys();
    const authKey = allKeys.find((k) => k.endsWith('-auth-token'));
    if (authKey) {
      const authRaw = await AsyncStorage.getItem(authKey);
      if (authRaw) {
        return JSON.parse(authRaw);
      }
    }
  } catch (e) {
    console.warn('[Auth] getPersistedSessionBackup error:', e);
  }
  return null;
}

const authStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      const value = await AsyncStorage.getItem(key);
      if (value) return value;
      // If Supabase requests the auth token and it's missing in the primary slot,
      // fall back to the backup and restore it so GoTrue can read it.
      if (key.endsWith('-auth-token') && !isExplicitSignOutInProgress) {
        const backup = await AsyncStorage.getItem(BACKUP_SESSION_KEY);
        if (backup) {
          await AsyncStorage.setItem(key, backup);
          return backup;
        }
      }
      return null;
    } catch (e) {
      console.warn('[AuthStorage] getItem error:', e);
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      await AsyncStorage.setItem(key, value);
      if (key.endsWith('-auth-token')) {
        // Keep backup in sync with latest valid session / refreshed tokens
        await AsyncStorage.setItem(BACKUP_SESSION_KEY, value);
      }
    } catch (e) {
      console.warn('[AuthStorage] setItem error:', e);
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      if (key.endsWith('-auth-token')) {
        let isOffline = false;
        try {
          const net = await Network.getNetworkStateAsync();
          isOffline = net.isConnected === false || net.isInternetReachable === false;
        } catch {
          isOffline = false;
        }

        // If GoTrue tries to remove the token during a failed proactive refresh while offline,
        // prevent removing the backup unless explicit sign out is in progress!
        if (isOffline && !isExplicitSignOutInProgress) {
          console.warn('[AuthStorage] Offline removeItem intercepted — preserving session backup');
          return;
        }

        await AsyncStorage.removeItem(BACKUP_SESSION_KEY);
      }
      await AsyncStorage.removeItem(key);
    } catch (e) {
      console.warn('[AuthStorage] removeItem error:', e);
    }
  },
};

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export async function signOutUser(): Promise<void> {
  isExplicitSignOutInProgress = true;
  try {
    await clearPersistedSession();
    await supabase.auth.signOut();
  } catch (e) {
    console.warn('[Auth] signOutUser error:', e);
  } finally {
    isExplicitSignOutInProgress = false;
  }
}

// Tells Supabase Auth to continuously refresh the session token if the app is in the foreground.
// When the app is in the background, stop refreshing to save battery and network.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});

/** Convenience: typed row types re-exported from the client */
export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
