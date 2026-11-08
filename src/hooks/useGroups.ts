import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMyGroups,
  getGroup,
  getGroupMembers,
  createGroup,
  joinGroup,
  leaveGroup,
  getGroupDays,
  getGroupLatestVlogStatus,
} from '@/lib/api';

export const groupKeys = {
  all: ['groups'] as const,
  mine: ['groups', 'mine'] as const,
  detail: (id: string) => ['groups', id] as const,
  members: (id: string) => ['groups', id, 'members'] as const,
  days: (id: string, page: number) => ['groups', id, 'days', page] as const,
  latestStatus: (id: string) => ['groups', id, 'latest-status'] as const,
};

// ─── Queries ─────────────────────────────────────────────────────────────────

export function useGroupDays(groupId: string, page = 0, pageSize = 30) {
  return useQuery({
    queryKey: groupKeys.days(groupId, page),
    queryFn: () => getGroupDays(groupId, page, pageSize),
    enabled: !!groupId,
  });
}

export function useGroupLatestVlogStatus(groupId: string) {
  return useQuery({
    queryKey: groupKeys.latestStatus(groupId),
    queryFn: () => getGroupLatestVlogStatus(groupId),
    enabled: !!groupId,
    refetchInterval: 30_000,
  });
}

export function useMyGroups() {
  return useQuery({
    queryKey: groupKeys.mine,
    queryFn: getMyGroups,
  });
}

export function useGroup(groupId: string) {
  return useQuery({
    queryKey: groupKeys.detail(groupId),
    queryFn: () => getGroup(groupId),
    enabled: !!groupId,
  });
}

export function useGroupMembers(groupId: string) {
  return useQuery({
    queryKey: groupKeys.members(groupId),
    queryFn: () => getGroupMembers(groupId),
    enabled: !!groupId,
  });
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { name: string; color?: string; emoji?: string | null }) =>
      createGroup(params),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupKeys.mine });
    },
  });
}

export function useJoinGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => joinGroup(code),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: groupKeys.mine });
    },
  });
}

export function useLeaveGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => leaveGroup(groupId),
    onSuccess: (_data, groupId) => {
      void qc.invalidateQueries({ queryKey: groupKeys.mine });
      qc.removeQueries({ queryKey: groupKeys.detail(groupId) });
    },
  });
}
