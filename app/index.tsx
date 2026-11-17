import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Colors } from '@/theme';

type RouteTarget = 'welcome' | 'setup' | 'tabs';

export default function Index() {
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [target, setTarget] = useState<RouteTarget | null>(null);

  useEffect(() => {
    let active = true;

    async function checkAuth() {
      try {
        // Wait for Supabase to restore the persisted session from AsyncStorage
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active) return;

        if (!session) {
          setTarget('welcome');
          setIsAuthReady(true);
          return;
        }

        // Session exists — verify profile
        try {
          const { data: profile, error } = await supabase
            .from('profiles')
            .select('id, username')
            .eq('id', session.user.id)
            .single();

          if (!active) return;

          if (error && error.code !== 'PGRST116') {
            // Transient or network error: session is valid, keep user in tabs
            console.warn('[Index] Profile fetch warning, keeping session:', error.message);
            setTarget('tabs');
            setIsAuthReady(true);
            return;
          }

          if (!profile?.username) {
            setTarget('setup');
          } else {
            setTarget('tabs');
          }
        } catch (err) {
          // Offline / network failure with valid session — fallback directly to tabs
          console.warn('[Index] Profile check error, fallback to tabs:', err);
          if (active) setTarget('tabs');
        }
      } catch (err) {
        console.warn('[Index] checkAuth failed:', err);
        if (active) setTarget('welcome');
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
