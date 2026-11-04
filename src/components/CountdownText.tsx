import React, { useEffect, useState } from 'react';
import { TextStyle, StyleProp } from 'react-native';
import { AppText } from './AppText';
import { Colors } from '@/theme';

export interface CountdownTextProps {
  /** Target date in the future */
  targetDate: Date;
  style?: StyleProp<TextStyle>;
}

function formatDuration(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export function CountdownText({ targetDate, style }: CountdownTextProps) {
  const [remaining, setRemaining] = useState(() =>
    targetDate.getTime() - Date.now(),
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(targetDate.getTime() - Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [targetDate]);

  return (
    <AppText
      variant="headline"
      tabular
      style={[{ color: Colors.textPrimary }, style]}
    >
      {formatDuration(remaining)}
    </AppText>
  );
}
