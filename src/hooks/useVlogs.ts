import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getGroupToday,
  getGroupVlogs,
  getVlog,
  getVlogClips,
  getSignedClipUrls,
  getDailyPick,
  addClipRow,
  deleteClip,
  postVlog,
  notifyVlogPosted,
} from '@/lib/api';

export const vlogKeys = {
  today: (groupId: string) => ['vlogs', 'today', groupId] as const,
  groupVlogs: (groupId: string) => ['vlogs', 'group', groupId] as const,
  detail: (id: string) => ['vlogs', id] as const,
  clips: (pickId: string) => ['vlogs', 'clips', pickId] as const,
  signedUrls: (pickId: string) => ['vlogs', 'clips', pickId, 'signed'] as const,
  pick: (pickId: string) => ['picks', pickId] as const,
};

// ─── Queries ─────────────────────────────────────────────────────────────────

export function useDailyPick(pickId: string) {
  return useQuery({
    queryKey: vlogKeys.pick(pickId),
    queryFn: () => getDailyPick(pickId),
    enabled: !!pickId,
  });
}

export function useGroupToday(groupId: string) {
  return useQuery({
    queryKey: vlogKeys.today(groupId),
    queryFn: () => getGroupToday(groupId),
    enabled: !!groupId,
    refetchInterval: 60_000,
  });
}

export function useGroupVlogs(groupId: string) {
  return useQuery({
    queryKey: vlogKeys.groupVlogs(groupId),
    queryFn: () => getGroupVlogs(groupId),
    enabled: !!groupId,
  });
}

export function useVlog(vlogId: string) {
  return useQuery({
    queryKey: vlogKeys.detail(vlogId),
    queryFn: () => getVlog(vlogId),
    enabled: !!vlogId,
  });
}

export function useVlogClips(pickId: string) {
  return useQuery({
    queryKey: vlogKeys.clips(pickId),
    queryFn: () => getVlogClips(pickId),
    enabled: !!pickId,
  });
}

export function useSignedClipUrls(pickId: string) {
  const { data: clips } = useVlogClips(pickId);
  return useQuery({
    queryKey: vlogKeys.signedUrls(pickId),
    queryFn: () => getSignedClipUrls(clips ?? []),
    enabled: !!pickId && (clips?.length ?? 0) > 0,
    // Signed URLs expire in 1 h — refetch 5 min before expiry
    staleTime: 55 * 60 * 1000,
  });
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useAddClipRow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      pickId: string;
      storagePath: string;
      durationSec?: number;
      position: number;
    }) => addClipRow(params),
    onSuccess: (_data, params) => {
      void qc.invalidateQueries({ queryKey: vlogKeys.clips(params.pickId) });
    },
  });
}

export function useDeleteClip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clipId, pickId }: { clipId: string; pickId: string }) =>
      deleteClip(clipId),
    onSuccess: (_data, { pickId }) => {
      void qc.invalidateQueries({ queryKey: vlogKeys.clips(pickId) });
    },
  });
}

export function usePostVlog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      pickId: string;
      caption?: string | null;
      groupId: string;
    }) => postVlog({ pickId: params.pickId, caption: params.caption }),
    onSuccess: async (vlogId, params) => {
      void qc.invalidateQueries({ queryKey: vlogKeys.today(params.groupId) });
      void qc.invalidateQueries({ queryKey: vlogKeys.groupVlogs(params.groupId) });
      // Fire-and-forget push notification — don't block the UI
      notifyVlogPosted(vlogId).catch(() => undefined);
    },
  });
}

export function useNotifyVlogPosted() {
  return useMutation({
    mutationFn: (vlogId: string) => notifyVlogPosted(vlogId),
  });
}
