import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { Colors } from '@/theme';

type RouteTarget = 'welcome' | 'setup' | 'tabs';

export default function Index() {
  const [target, setTarget] = useState<RouteTarget | null>(null);

  useEffect(() => {
    let active = true;

    // Safety timeout: Guarantee transition out of blank screen within 1200ms
    const safetyTimer = setTimeout(() => {
      if (active) setTarget('welcome');
    }, 1200);

    async function checkAuth() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          if (active) setTarget('welcome');
          return;
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, username')
          .eq('id', session.user.id)
          .single();

        if (!profile?.username) {
          if (active) setTarget('setup');
        } else {
          if (active) setTarget('tabs');
        }
      } catch {
        if (active) setTarget('welcome');
      } finally {
        clearTimeout(safetyTimer);
      }
    }

    void checkAuth();

    return () => {
      active = false;
      clearTimeout(safetyTimer);
    };
  }, []);

  if (!target) {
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
