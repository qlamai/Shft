import { useEffect } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { track } from '@/lib/analytics';

/**
 * Universal Link / App Link handler for https://shft.app/j/{code}
 * Immediately forwards to the Join Group screen.
 */
export default function ShortInviteRedirect() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const cleanCode = (code ?? '').trim().toUpperCase();

  useEffect(() => {
    if (cleanCode) {
      void track('invite_link_opened', { code: cleanCode });
    }
  }, [cleanCode]);

  return (
    <Redirect
      href={{
        pathname: '/join/[code]',
        params: { code: cleanCode || 'CODE' },
      }}
    />
  );
}

