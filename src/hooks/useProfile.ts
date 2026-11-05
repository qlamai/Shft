import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMyProfile,
  upsertMyProfile,
  isUsernameAvailable,
  uploadAvatar,
} from '@/lib/api';
import type { Profile } from '@/lib/api';

export const profileKeys = {
  me: ['profile', 'me'] as const,
  usernameAvailable: (username: string) =>
    ['profile', 'username', username] as const,
};

export function useMyProfile() {
  return useQuery({
    queryKey: profileKeys.me,
    queryFn: getMyProfile,
  });
}

export function useIsUsernameAvailable(username: string) {
  return useQuery({
    queryKey: profileKeys.usernameAvailable(username),
    queryFn: () => isUsernameAvailable(username),
    enabled: username.length >= 3,
  });
}

export function useUpsertMyProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (updates: Partial<Omit<Profile, 'id' | 'created_at'>>) =>
      upsertMyProfile(updates),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: profileKeys.me });
    },
  });
}

export function useUploadAvatar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (uri: string) => uploadAvatar(uri),
    onSuccess: (avatarUrl) => {
      // Persist the new URL to the profile after upload
      return upsertMyProfile({ avatar_url: avatarUrl }).then(() => {
        void qc.invalidateQueries({ queryKey: profileKeys.me });
      });
    },
  });
}

