import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  react,
  unreact,
  getReactions,
  addComment,
  deleteComment,
  getComments,
  markViewed,
  getViewers,
  report,
  block,
  unblock,
  getBlocked,
  getBlockedUsers,
  deleteAccount,
  getReplies,
  uploadReply,
  deleteReply,
} from '@/lib/api';

export const socialKeys = {
  reactions: (vlogId: string) => ['vlogs', vlogId, 'reactions'] as const,
  comments: (vlogId: string) => ['vlogs', vlogId, 'comments'] as const,
  viewers: (vlogId: string) => ['vlogs', vlogId, 'viewers'] as const,
  replies: (vlogId: string) => ['vlogs', vlogId, 'replies'] as const,
};

export const moderationKeys = {
  blocked: ['moderation', 'blocked'] as const,
  blockedUsers: ['moderation', 'blockedUsers'] as const,
};

// ─── Reactions ───────────────────────────────────────────────────────────────

export function useReactions(vlogId: string) {
  return useQuery({
    queryKey: socialKeys.reactions(vlogId),
    queryFn: () => getReactions(vlogId),
    enabled: !!vlogId,
  });
}

export function useReact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ vlogId, emoji }: { vlogId: string; emoji: string }) =>
      react(vlogId, emoji),
    onSuccess: (_data, { vlogId }) => {
      void qc.invalidateQueries({ queryKey: socialKeys.reactions(vlogId) });
    },
  });
}

export function useUnreact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ vlogId, emoji }: { vlogId: string; emoji: string }) =>
      unreact(vlogId, emoji),
    onSuccess: (_data, { vlogId }) => {
      void qc.invalidateQueries({ queryKey: socialKeys.reactions(vlogId) });
    },
  });
}

// ─── Comments ────────────────────────────────────────────────────────────────

export function useComments(vlogId: string) {
  return useQuery({
    queryKey: socialKeys.comments(vlogId),
    queryFn: () => getComments(vlogId),
    enabled: !!vlogId,
  });
}

export function useAddComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ vlogId, body }: { vlogId: string; body: string }) =>
      addComment(vlogId, body),
    onSuccess: (_data, { vlogId }) => {
      void qc.invalidateQueries({ queryKey: socialKeys.comments(vlogId) });
    },
  });
}

export function useDeleteComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, vlogId }: { commentId: string; vlogId: string }) =>
      deleteComment(commentId),
    onSuccess: (_data, { vlogId }) => {
      void qc.invalidateQueries({ queryKey: socialKeys.comments(vlogId) });
    },
  });
}

// ─── Views ───────────────────────────────────────────────────────────────────

export function useViewers(vlogId: string) {
  return useQuery({
    queryKey: socialKeys.viewers(vlogId),
    queryFn: () => getViewers(vlogId),
    enabled: !!vlogId,
  });
}

export function useMarkViewed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vlogId: string) => markViewed(vlogId),
    onSuccess: (_data, vlogId) => {
      void qc.invalidateQueries({ queryKey: socialKeys.viewers(vlogId) });
      void qc.invalidateQueries({ queryKey: ['group-latest-vlog-status'] });
      void qc.invalidateQueries({ queryKey: ['groupDays'] });
      void qc.invalidateQueries({ queryKey: ['group-days'] });
    },
  });
}

// ─── Moderation & Blocking ───────────────────────────────────────────────────

export function useGetBlocked() {
  return useQuery({
    queryKey: moderationKeys.blocked,
    queryFn: getBlocked,
  });
}

export function useBlockedUsers() {
  return useQuery({
    queryKey: moderationKeys.blockedUsers,
    queryFn: getBlockedUsers,
  });
}

export function useReport() {
  return useMutation({
    mutationFn: (params: {
      reportedUserId?: string;
      vlogId?: string;
      commentId?: string;
      reason: string;
    }) => report(params),
  });
}

export const useCreateReport = useReport;

export function useBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (blockedId: string) => block(blockedId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: moderationKeys.blocked });
      void qc.invalidateQueries({ queryKey: moderationKeys.blockedUsers });
      void qc.invalidateQueries({ queryKey: ['vlogs'] });
      void qc.invalidateQueries({ queryKey: ['groups'] });
      void qc.invalidateQueries({ queryKey: ['members'] });
      void qc.invalidateQueries({ queryKey: ['groupDays'] });
      void qc.invalidateQueries({ queryKey: ['group-days'] });
      void qc.invalidateQueries({ queryKey: ['group-today'] });
      void qc.invalidateQueries({ queryKey: ['group-latest-vlog-status'] });
      void qc.invalidateQueries({ queryKey: ['on-this-day'] });
      void qc.invalidateQueries({ queryKey: ['camera-eligible-groups'] });
    },
  });
}

export const useBlockUser = useBlock;

export function useUnblock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (blockedId: string) => unblock(blockedId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: moderationKeys.blocked });
      void qc.invalidateQueries({ queryKey: moderationKeys.blockedUsers });
      void qc.invalidateQueries({ queryKey: ['vlogs'] });
      void qc.invalidateQueries({ queryKey: ['groups'] });
      void qc.invalidateQueries({ queryKey: ['members'] });
      void qc.invalidateQueries({ queryKey: ['groupDays'] });
      void qc.invalidateQueries({ queryKey: ['group-days'] });
      void qc.invalidateQueries({ queryKey: ['group-today'] });
      void qc.invalidateQueries({ queryKey: ['group-latest-vlog-status'] });
      void qc.invalidateQueries({ queryKey: ['on-this-day'] });
      void qc.invalidateQueries({ queryKey: ['camera-eligible-groups'] });
    },
  });
}

export const useUnblockUser = useUnblock;

export function useDeleteAccount() {
  return useMutation({
    mutationFn: deleteAccount,
  });
}

// ─── Replies (Video & Selfie) ────────────────────────────────────────────────

export function useReplies(vlogId: string) {
  return useQuery({
    queryKey: socialKeys.replies(vlogId),
    queryFn: () => getReplies(vlogId),
    enabled: !!vlogId,
  });
}

export function useUploadReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      groupId: string;
      vlogId: string;
      kind: 'video' | 'selfie';
      localUri: string;
    }) => uploadReply(params.groupId, params.vlogId, params.kind, params.localUri),
    onSuccess: (_data, { vlogId }) => {
      void qc.invalidateQueries({ queryKey: socialKeys.replies(vlogId) });
    },
  });
}

export function useDeleteReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      replyId: string;
      storagePath: string;
      vlogId: string;
    }) => deleteReply({ id: params.replyId, storage_path: params.storagePath }),
    onSuccess: (_data, { vlogId }) => {
      void qc.invalidateQueries({ queryKey: socialKeys.replies(vlogId) });
    },
  });
}
