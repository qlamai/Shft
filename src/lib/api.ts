/**
 * src/lib/api.ts
 * ALL Supabase calls live here and nowhere else.
 * Screens and hooks import from this file only.
 */
import { supabase } from '@/lib/supabase';
import type { Tables } from '@/lib/supabase';

// ─── Shared error helper ──────────────────────────────────────────────────────

function raise(msg: string | null | undefined): never {
  throw new Error(msg ?? 'Something went wrong.');
}

// ─── Convenience row types ────────────────────────────────────────────────────

export type Profile = Tables<'profiles'>;
export type Group = Tables<'groups'>;
export type GroupMember = Tables<'group_members'>;
export type DailyPick = Tables<'daily_picks'>;
export type Clip = Tables<'clips'>;
export type Vlog = Tables<'vlogs'>;
export type Reaction = Tables<'reactions'>;
export type Comment = Tables<'comments'>;
export type VlogView = Tables<'vlog_views'>;
export type Block = Tables<'blocks'>;

export interface GroupToday {
  pick_id: string;
  picked_user: string;
  status: string;
  deadline: string;
  clip_count: number;
}

export interface SignedClip {
  clip: Clip;
  signedUrl: string;
}

// =========================================================
// PROFILES
// =========================================================

export async function getMyProfile(): Promise<Profile> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error) raise(error.message);
  return data;
}

export async function upsertMyProfile(
  updates: Partial<Omit<Profile, 'id' | 'created_at'>>,
): Promise<Profile> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { data, error } = await supabase
    .from('profiles')
    .upsert({ id: user.id, name: '', ...updates })
    .select()
    .single();

  if (error) raise(error.message);
  return data;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('username_available', {
    p_username: username,
  });
  if (error) raise(error.message);
  return data ?? false;
}

export async function uploadAvatar(uri: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const response = await fetch(uri);
  const arrayBuffer = await response.arrayBuffer();
  const path = `${user.id}/avatar.jpg`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(path, arrayBuffer, { contentType: 'image/jpeg', upsert: true });

  if (uploadError) raise(uploadError.message);

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}

// =========================================================
// GROUPS
// =========================================================

export async function getMyGroups(): Promise<Group[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { data, error } = await supabase
    .from('groups')
    .select('*, group_members!inner(user_id)')
    .eq('group_members.user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) raise(error.message);
  return (data ?? []).map(({ group_members: _gm, ...g }) => g as Group);
}

export async function getGroup(groupId: string): Promise<Group> {
  const { data, error } = await supabase
    .from('groups')
    .select('*')
    .eq('id', groupId)
    .single();

  if (error) raise(error.message);
  return data;
}

export interface GroupMemberWithProfile extends GroupMember {
  profile?: Profile | null;
}

export async function getGroupMembers(
  groupId: string,
): Promise<GroupMemberWithProfile[]> {
  const { data, error } = await supabase
    .from('group_members')
    .select('*, profile:profiles(*)')
    .eq('group_id', groupId)
    .order('joined_at', { ascending: true });

  if (error) raise(error.message);
  return (data as unknown as GroupMemberWithProfile[]) ?? [];
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) return null;
  return data;
}

export async function createGroup(params: {
  name: string;
  color?: string;
  emoji?: string | null;
}): Promise<Group> {
  const { data, error } = await supabase.rpc('create_group', {
    p_name: params.name,
    p_color: params.color ?? '#FF7A2F',
    p_emoji: params.emoji ?? undefined,
  });
  if (error) raise(error.message);
  return data;
}

export async function joinGroup(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_group', { p_code: code });
  if (error) raise(error.message);
  return data;
}

export async function leaveGroup(groupId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('group_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', user.id);

  if (error) raise(error.message);
}

// =========================================================
// VLOGS & CLIPS
// =========================================================

export async function getGroupToday(groupId: string): Promise<GroupToday | null> {
  const { data, error } = await supabase.rpc('group_today', {
    p_group_id: groupId,
  });
  if (error) raise(error.message);
  return (data && data.length > 0) ? data[0] : null;
}

export type DailyPickDetail = DailyPick & {
  groups: Group | null;
  profiles: Profile | null;
};

export async function getDailyPick(pickId: string): Promise<DailyPickDetail> {
  const { data, error } = await supabase
    .from('daily_picks')
    .select('*, groups(*), profiles(*)')
    .eq('id', pickId)
    .single();

  if (error) raise(error.message);
  return data as unknown as DailyPickDetail;
}

export async function getGroupVlogs(groupId: string): Promise<Vlog[]> {
  const { data, error } = await supabase
    .from('vlogs')
    .select('*')
    .eq('group_id', groupId)
    .order('posted_at', { ascending: false });

  if (error) raise(error.message);
  return data ?? [];
}

export async function getVlog(vlogId: string): Promise<Vlog> {
  const { data, error } = await supabase
    .from('vlogs')
    .select('*')
    .eq('id', vlogId)
    .single();

  if (error) raise(error.message);
  return data;
}

export async function getVlogClips(pickId: string): Promise<Clip[]> {
  const { data, error } = await supabase
    .from('clips')
    .select('*')
    .eq('pick_id', pickId)
    .order('position', { ascending: true });

  if (error) raise(error.message);
  return data ?? [];
}

export async function getSignedClipUrls(clips: Clip[]): Promise<SignedClip[]> {
  if (clips.length === 0) return [];

  const paths = clips.map((c) => c.storage_path);
  const { data, error } = await supabase.storage
    .from('clips')
    .createSignedUrls(paths, 60 * 60); // 1 hour

  if (error) raise(error.message);

  return clips.map((clip, i) => ({
    clip,
    signedUrl: data?.[i]?.signedUrl ?? '',
  }));
}

export async function addClipRow(params: {
  pickId: string;
  storagePath: string;
  durationSec?: number;
  position: number;
}): Promise<Clip> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { data, error } = await supabase
    .from('clips')
    .insert({
      pick_id: params.pickId,
      user_id: user.id,
      storage_path: params.storagePath,
      duration_sec: params.durationSec ?? null,
      position: params.position,
    })
    .select()
    .single();

  if (error) raise(error.message);
  return data;
}

export async function deleteClip(clipId: string): Promise<void> {
  const { error } = await supabase.from('clips').delete().eq('id', clipId);
  if (error) raise(error.message);
}

export async function postVlog(params: {
  pickId: string;
  caption?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('post_vlog', {
    p_pick_id: params.pickId,
    p_caption: params.caption ?? undefined,
  });
  if (error) raise(error.message);
  return data;
}

export async function notifyVlogPosted(vlogId: string): Promise<void> {
  const { error } = await supabase.functions.invoke('notify-vlog', {
    body: { vlog_id: vlogId },
  });
  if (error) raise(error.message);
}

// =========================================================
// REACTIONS
// =========================================================

export async function react(vlogId: string, emoji: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('reactions')
    .insert({ vlog_id: vlogId, user_id: user.id, emoji });

  if (error) raise(error.message);
}

export async function unreact(vlogId: string, emoji: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('reactions')
    .delete()
    .eq('vlog_id', vlogId)
    .eq('user_id', user.id)
    .eq('emoji', emoji);

  if (error) raise(error.message);
}

export async function getReactions(vlogId: string): Promise<Reaction[]> {
  const { data, error } = await supabase
    .from('reactions')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('created_at', { ascending: true });

  if (error) raise(error.message);
  return data ?? [];
}

// =========================================================
// COMMENTS
// =========================================================

export async function addComment(vlogId: string, body: string): Promise<Comment> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { data, error } = await supabase
    .from('comments')
    .insert({ vlog_id: vlogId, user_id: user.id, body })
    .select()
    .single();

  if (error) raise(error.message);
  return data;
}

export async function deleteComment(commentId: string): Promise<void> {
  const { error } = await supabase.from('comments').delete().eq('id', commentId);
  if (error) raise(error.message);
}

export async function getComments(vlogId: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from('comments')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('created_at', { ascending: true });

  if (error) raise(error.message);
  return data ?? [];
}

// =========================================================
// VIEWS
// =========================================================

export async function markViewed(vlogId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('vlog_views')
    .insert({ vlog_id: vlogId, user_id: user.id });

  // Ignore unique constraint violation — already viewed is fine
  if (error && !error.message.includes('duplicate')) raise(error.message);
}

export async function getViewers(vlogId: string): Promise<VlogView[]> {
  const { data, error } = await supabase
    .from('vlog_views')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('viewed_at', { ascending: true });

  if (error) raise(error.message);
  return data ?? [];
}

// =========================================================
// PUSH TOKENS
// =========================================================

export async function savePushToken(token: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase.from('push_tokens').upsert({
    user_id: user.id,
    token,
    updated_at: new Date().toISOString(),
  });

  if (error) raise(error.message);
}

// =========================================================
// MODERATION
// =========================================================

export async function report(params: {
  reportedUserId?: string;
  vlogId?: string;
  commentId?: string;
  reason: string;
}): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase.from('reports').insert({
    reporter_id: user.id,
    reported_user_id: params.reportedUserId ?? null,
    vlog_id: params.vlogId ?? null,
    comment_id: params.commentId ?? null,
    reason: params.reason,
  });

  if (error) raise(error.message);
}

export async function block(blockedId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('blocks')
    .insert({ blocker_id: user.id, blocked_id: blockedId });

  if (error) raise(error.message);
}

export async function unblock(blockedId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('blocks')
    .delete()
    .eq('blocker_id', user.id)
    .eq('blocked_id', blockedId);

  if (error) raise(error.message);
}

export async function getBlocked(): Promise<Block[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { data, error } = await supabase
    .from('blocks')
    .select('*')
    .eq('blocker_id', user.id)
    .order('created_at', { ascending: false });

  if (error) raise(error.message);
  return data ?? [];
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account');
  if (error) raise(error.message);
}

