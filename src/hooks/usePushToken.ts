import { useMutation } from '@tanstack/react-query';
import { savePushToken } from '@/lib/api';

export function useSavePushToken() {
  return useMutation({
    mutationFn: (token: string) => savePushToken(token),
  });
}

