import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import * as Network from 'expo-network';
import { supabase, getPersistedSessionBackup } from '@/lib/supabase';
import { Colors } from '@/theme';

type RouteTarget = 'welcome' | 'setup' | 'tabs';

function withTimeout<T>(promise: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve(promise).then((res) => {
      clearTimeout(timer);
      return res;
    }),
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]);
}

export default function Index() {
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [target, setTarget] = useState<RouteTarget | null>(null);

  useEffect(() => {
    let active = true;

    // Absolute fallback: if anything stalls unexpectedly, never leave user on black screen
    const failsafeTimer = setTimeout(async () => {
      if (!active) return;
      console.warn('[Index] Emergency failsafe triggered after 4.5s');
      try {
        const backup = await withTimeout(getPersistedSessionBackup(), 500, null);
        setTarget(backup ? 'tabs' : 'welcome');
      } catch {
        setTarget('welcome');
      } finally {
        setIsAuthReady(true);
      }
    }, 4500);

    async function checkAuth() {
      let currentSession: any = null;
      let decidedTarget: RouteTarget | null = null;

      try {
        // Run the auth check with a 4-second hard deadline
        const authCheckWork = (async () => {
          // 1. Check network state with timeout
          try {
            await withTimeout(Network.getNetworkStateAsync(), 2000, null);
          } catch (netErr) {
            console.warn('[Index] Network check notice:', netErr);
          }

          // 2. Wait for Supabase to restore the persisted session with timeout
          const sessionRes = await withTimeout(
            supabase.auth.getSession().catch(() => ({ data: { session: null }, error: null })),
            3000,
            { data: { session: null }, error: null }
          );

          if (!active) return;
          currentSession = sessionRes.data?.session;

          // 3. If session is null (e.g. offline during token refresh), check persisted backup with timeout
          if (!currentSession) {
            const backup = await withTimeout(
              getPersistedSessionBackup().catch(() => null),
              2000,
              null
            );

            if (backup && (backup.user || backup.refresh_token)) {
              currentSession = backup;
              // Safely hydrate into Supabase in-memory client
              if (backup.access_token && backup.refresh_token) {
                try {
                  await withTimeout(
                    supabase.auth.setSession({
                      access_token: backup.access_token,
                      refresh_token: backup.refresh_token,
                    }),
                    2500,
                    null
                  );
                } catch (setErr) {
                  console.warn('[Index] setSession fallback notice:', setErr);
                }
              } else if (backup.refresh_token) {
                void withTimeout(
                  supabase.auth.refreshSession({ refresh_token: backup.refresh_token }),
                  2500,
                  null
                ).catch((e) => console.warn('[Index] Background session refresh notice:', e));
              }
            }
          }

          if (!currentSession) {
            // Genuinely not signed in
            decidedTarget = 'welcome';
            return;
          }

          // 4. Session exists — verify profile with timeout
          try {
            const userId = currentSession.user?.id;
            if (!userId) {
              decidedTarget = 'tabs';
              return;
            }

            const profileRes = await withTimeout(
              supabase
                .from('profiles')
                .select('id, username')
                .eq('id', userId)
                .single(),
              3000,
              { data: null, error: { message: 'Timeout', code: 'TIMEOUT' } } as any
            );

            if (!active) return;

            if (profileRes.error) {
              if (profileRes.error.code === 'PGRST116') {
                // Profile row missing -> route to username setup
                decidedTarget = 'setup';
              } else {
                // Transient or network error: session is valid, keep user in tabs
                console.warn('[Index] Profile fetch warning, keeping cached session:', profileRes.error.message);
                decidedTarget = 'tabs';
              }
              return;
            }

            if (!profileRes.data?.username) {
              decidedTarget = 'setup';
            } else {
              decidedTarget = 'tabs';
            }
          } catch (profileErr) {
            console.warn('[Index] Profile check error, fallback to tabs:', profileErr);
            decidedTarget = 'tabs';
          }
        })();

        // Hard 4-second timeout for the entire checkAuth flow
        const hardTimeout = new Promise<void>((resolve) => {
          setTimeout(() => {
            console.warn('[Index] checkAuth hit 4s timeout boundary');
            resolve();
          }, 4000);
        });

        await Promise.race([authCheckWork, hardTimeout]);
      } catch (err) {
        console.warn('[Index] checkAuth error:', err);
      } finally {
        clearTimeout(failsafeTimer);
        if (active) {
          if (!decidedTarget) {
            // Fallback: if we have a session or backup, route to tabs, otherwise welcome
            if (currentSession) {
              decidedTarget = 'tabs';
            } else {
              const backup = await withTimeout(
                getPersistedSessionBackup().catch(() => null),
                500,
                null
              );
              decidedTarget = backup ? 'tabs' : 'welcome';
            }
          }
          setTarget(decidedTarget);
          setIsAuthReady(true);
        }
      }
    }

    void checkAuth();

    return () => {
      active = false;
      clearTimeout(failsafeTimer);
    };
  }, []);

  // While isAuthReady is false, stay on a calm black screen matching the splash background
  if (!isAuthReady) {
    return <View style={{ flex: 1, backgroundColor: Colors.black }} />;
  }

  const effectiveTarget = target ?? 'welcome';

  if (effectiveTarget === 'tabs') {
    return <Redirect href="/(tabs)" />;
  }

  if (effectiveTarget === 'setup') {
    return <Redirect href="/(auth)/setup" />;
  }

  return <Redirect href="/(auth)/welcome" />;
}
