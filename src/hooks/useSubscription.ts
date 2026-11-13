// src/hooks/useSubscription.ts
// React Query hooks for shft+ subscriptions and group boosts.

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMySubscription,
  setGroupBoost,
  setDevSubscription,
  hasPlusAccess,
  type UserSubscription,
  type SubscriptionPlan,
} from '@/lib/api';
import { useGroup } from '@/hooks/useGroups';
import { useMyProfile } from '@/hooks/useProfile';

export function useSubscription() {
  const query = useQuery<UserSubscription>({
    queryKey: ['my-subscription'],
    queryFn: getMySubscription,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  const plan: SubscriptionPlan = query.data?.plan ?? 'free';
  const isPlus = plan === 'plus';

  return {
    ...query,
    subscription: query.data,
    plan,
    isPlus,
    expiresAt: query.data?.expiresAt ?? null,
  };
}

export function useHasPlusAccess(groupId?: string) {
  const { isPlus, plan, isLoading: subLoading } = useSubscription();
  const { data: group, isLoading: groupLoading } = useGroup(groupId ?? '');
  const { data: profile } = useMyProfile();

  const isGroupBoosted = Boolean(group?.boosted_by);
  const isMyBoost = Boolean(group?.boosted_by && profile?.id && group.boosted_by === profile.id);
  const hasPlus = hasPlusAccess(plan, group);

  return {
    hasPlus,
    isPlus,
    isGroupBoosted,
    isMyBoost,
    isLoading: subLoading || (Boolean(groupId) && groupLoading),
  };
}

export function useSetGroupBoost() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ groupId, boost }: { groupId: string; boost: boolean }) =>
      setGroupBoost(groupId, boost),
    onSuccess: (_, { groupId }) => {
      void queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      void queryClient.invalidateQueries({ queryKey: ['groups'] });
      void queryClient.invalidateQueries({ queryKey: ['my-subscription'] });
    },
  });
}

export function useSetDevSubscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ plan, days }: { plan: SubscriptionPlan; days?: number }) =>
      setDevSubscription(plan, days),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-subscription'] });
      void queryClient.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}

