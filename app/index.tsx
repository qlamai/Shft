import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { supabase, getPersistedSessionBackup } from '@/lib/supabase';
import { Colors } from '@/theme';

type RouteTarget = 'welcome' | 'setup' | 'tabs';

export default function Index() {
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [target, setTarget] = useState<RouteTarget | null>(null);

  useEffect(() => {
    let active = true;

    async function checkAuth() {
      let currentSession: any = null;
      try {
        // Wait for Supabase to restore the persisted session from AsyncStorage
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active) return;
        currentSession = session;

        // If getSession returned null (e.g. offline during token refresh), check persisted backup
        if (!currentSession) {
          const backup = await getPersistedSessionBackup();
          if (backup && (backup.user || backup.refresh_token)) {
            currentSession = backup;
            // Safely hydrate into Supabase in-memory client
            if (backup.access_token && backup.refresh_token) {
              try {
                await supabase.auth.setSession({
                  access_token: backup.access_token,
                  refresh_token: backup.refresh_token,
                });
              } catch (setErr) {
                console.warn('[Index] setSession fallback notice:', setErr);
              }
            } else if (backup.refresh_token) {
              void supabase.auth
                .refreshSession({ refresh_token: backup.refresh_token })
                .catch((e) => console.warn('[Index] Background session refresh notice:', e));
            }
          }
        }

        if (!currentSession) {
          // Genuinely not signed in
          setTarget('welcome');
          setIsAuthReady(true);
          return;
        }

        // Session exists — verify profile
        try {
          const userId = currentSession.user?.id;
          if (!userId) {
            setTarget('tabs');
            setIsAuthReady(true);
            return;
          }

          const { data: profile, error } = await supabase
            .from('profiles')
            .select('id, username')
            .eq('id', userId)
            .single();

          if (!active) return;

          if (error) {
            if (error.code === 'PGRST116') {
              // Profile row missing -> route to username setup
              setTarget('setup');
            } else {
              // Transient or network error: session is valid, keep user in tabs
              console.warn('[Index] Profile fetch warning, keeping cached session:', error.message);
              setTarget('tabs');
            }
            setIsAuthReady(true);
            return;
          }

          if (!profile?.username) {
            setTarget('setup');
          } else {
            setTarget('tabs');
          }
        } catch (profileErr) {
          // Offline / network failure with valid session — fallback directly to tabs
          console.warn('[Index] Profile check error, fallback to tabs:', profileErr);
          if (active) setTarget('tabs');
        }
      } catch (err) {
        console.warn('[Index] checkAuth transient error:', err);
        // Do NOT redirect to welcome on transient error if session exists or backup exists
        if (active) {
          const backup = await getPersistedSessionBackup();
          if (currentSession || backup) {
            setTarget('tabs');
          } else {
            setTarget('welcome');
          }
        }
      } finally {
        if (active) {
          setIsAuthReady(true);
        }
      }
    }

    void checkAuth();

    return () => {
      active = false;
    };
  }, []);

  // While isAuthReady is false, stay on a calm black screen matching the splash background
  if (!isAuthReady || !target) {
    return <View style={{ flex: 1, backgroundColor: Colors.black }} />;
  }

  if (target === 'tabs') {
    return <Redirect href="/(tabs)" />;
  }

  if (target === 'setup') {
    return <Redirect href="/(auth)/setup" />;
  }

  return <Redirect href="/(auth)/welcome" />;
}
