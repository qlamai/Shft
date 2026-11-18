/**
 * src/lib/api.ts
 * ALL Supabase calls live here and nowhere else.
 * Screens and hooks import from this file only.
 */
import * as LegacyFileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import { supabase, signOutUser } from '@/lib/supabase';
import type { Tables } from '@/lib/supabase';
import type { Json } from '@/types/database';
import type { ClipOverlays, MusicTrack } from '@/types/creative';
import { DEFAULT_MUSIC_TRACKS } from '@/types/creative';
import { getPersonalisedPrompt, getTodayPrompt } from '@/lib/prompts';
import { useAppStore } from '@/store/useAppStore';
import { ENABLE_PAYMENTS } from '@/config/features';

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
export type VideoJob = Tables<'video_jobs'>;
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
  thumbSignedUrl?: string;
  voiceoverSignedUrl?: string;
  musicSignedUrl?: string;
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

export interface GroupDay {
  pickId: string;
  pickDate: string;
  status: 'waiting' | 'posted' | 'missed';
  userId: string;
  deadline: string;
  vlogId?: string;
  caption?: string | null;
  authorName?: string;
  authorAvatar?: string | null;
  coverStoragePath?: string;
  coverSignedUrl?: string;
  coverUrl?: string;
  videoStoragePath?: string;
  videoSignedUrl?: string;
  firstVideoUrl?: string;
}

export async function getGroupDays(
  groupId: string,
  page = 0,
  pageSize = 30,
): Promise<GroupDay[]> {
  const start = page * pageSize;
  const end = start + pageSize - 1;

  // 1. Fetch daily_picks for this group
  const { data: rawPicks, error } = await supabase
    .from('daily_picks')
    .select('id, pick_date, status, user_id, deadline')
    .eq('group_id', groupId)
    .order('pick_date', { ascending: false })
    .range(start, end);

  if (error) raise(error.message);
  if (!rawPicks || rawPicks.length === 0) return [];

  // 2. Fetch vlogs for these picks to detect posted days accurately
  const rawPickIds = rawPicks.map((p) => p.id);
  const { data: vlogs } = await supabase
    .from('vlogs')
    .select('*')
    .in('pick_id', rawPickIds);

  const vlogByPickId = new Map<string, Vlog>();
  (vlogs ?? []).forEach((v) => vlogByPickId.set(v.pick_id, v));

  // 3. Deduplicate by pick_date:
  // Precedence rank: 'posted' (1) > 'waiting' (2) > 'missed' (3)
  const getRank = (status: string, hasVlog: boolean) => {
    if (status === 'posted' || hasVlog) return 1;
    if (status === 'waiting') return 2;
    return 3;
  };

  const pickDateMap = new Map<string, (typeof rawPicks)[0]>();

  for (const pick of rawPicks) {
    const existing = pickDateMap.get(pick.pick_date);
    if (!existing) {
      pickDateMap.set(pick.pick_date, pick);
      continue;
    }

    const pickRank = getRank(pick.status, vlogByPickId.has(pick.id));
    const existingRank = getRank(existing.status, vlogByPickId.has(existing.id));

    if (pickRank < existingRank) {
      // Current pick has higher priority (e.g. posted replaces missed)
      pickDateMap.set(pick.pick_date, pick);
    }
  }

  const deduplicatedPicks = Array.from(pickDateMap.values());

  // 4. Fetch profiles for user_ids in deduplicated picks
  const userIds = Array.from(new Set(deduplicatedPicks.map((p) => p.user_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, name, avatar_url')
    .in('id', userIds);

  const profileByUserId = new Map<string, Profile>();
  (profiles ?? []).forEach((p) => profileByUserId.set(p.id, p as Profile));

  // 5. Fetch first clips for all deduplicated picks
  const allPickIds = deduplicatedPicks.map((p) => p.id);

  let clips: Array<{ id: string; pick_id: string; position: number; storage_path: string }> = [];
  if (allPickIds.length > 0) {
    const { data: clipData } = await supabase
      .from('clips')
      .select('id, pick_id, position, storage_path')
      .in('pick_id', allPickIds)
      .order('position', { ascending: true });
    clips = clipData ?? [];
  }

  const firstClipByPickId = new Map<string, { storage_path: string }>();
  clips.forEach((c) => {
    if (!firstClipByPickId.has(c.pick_id)) {
      firstClipByPickId.set(c.pick_id, c);
    }
  });

  // 6. Generate signed thumbnail & fallback video URLs
  const pathsToSign: string[] = [];
  const pickIdToThumbPath = new Map<string, string>();
  const pickIdToVideoPath = new Map<string, string>();

  deduplicatedPicks.forEach((p) => {
    const vlog = vlogByPickId.get(p.id);
    const firstClip = firstClipByPickId.get(p.id);
    // Priority: vlog.cover_path (Step 11) -> firstClip jpg fallback
    const thumbPath =
      vlog?.cover_path ||
      (firstClip?.storage_path ? firstClip.storage_path.replace(/\.mp4$/i, '.jpg') : undefined);
    if (thumbPath) {
      pathsToSign.push(thumbPath);
      pickIdToThumbPath.set(p.id, thumbPath);
    }
    const videoPath = firstClip?.storage_path || vlog?.stitched_path;
    if (videoPath) {
      pathsToSign.push(videoPath);
      pickIdToVideoPath.set(p.id, videoPath);
    }
  });

  const signedUrlMap = new Map<string, string>();
  const uniquePaths = Array.from(new Set(pathsToSign.filter((p): p is string => Boolean(p))));
  if (uniquePaths.length > 0) {
    try {
      const { data: signedData } = await supabase.storage
        .from('clips')
        .createSignedUrls(uniquePaths, 3600);
      if (signedData) {
        signedData.forEach((s) => {
          if (s.signedUrl && s.path) {
            signedUrlMap.set(s.path, s.signedUrl);
          }
        });
      }
    } catch {
      // Ignore thumbnail signing failure
    }

    // Ensure every video path has a signed URL even if batch signing skipped or missed it
    for (const vPath of pickIdToVideoPath.values()) {
      if (vPath && !signedUrlMap.get(vPath)) {
        try {
          const { data } = await supabase.storage
            .from('clips')
            .createSignedUrl(vPath, 3600);
          if (data?.signedUrl) {
            signedUrlMap.set(vPath, data.signedUrl);
          }
        } catch {}
      }
    }
  }

  // 7. Map to GroupDay
  return deduplicatedPicks.map((pick) => {
    const vlog = vlogByPickId.get(pick.id);
    const profile = profileByUserId.get(pick.user_id);
    const thumbPath = pickIdToThumbPath.get(pick.id);
    const videoPath = pickIdToVideoPath.get(pick.id);
    const coverSignedUrl = thumbPath ? signedUrlMap.get(thumbPath) : undefined;
    const videoSignedUrl = videoPath ? signedUrlMap.get(videoPath) : undefined;
    const isPosted = pick.status === 'posted' || Boolean(vlog) || Boolean(videoPath);

    return {
      pickId: pick.id,
      pickDate: pick.pick_date,
      status: isPosted ? 'posted' : (pick.status as 'waiting' | 'posted' | 'missed'),
      userId: pick.user_id,
      deadline: pick.deadline,
      vlogId: vlog?.id ?? pick.id,
      caption: vlog?.caption,
      authorName: profile?.name,
      authorAvatar: profile?.avatar_url,
      coverStoragePath: thumbPath,
      coverSignedUrl,
      coverUrl: coverSignedUrl,
      videoStoragePath: videoPath,
      videoSignedUrl,
      firstVideoUrl: videoSignedUrl,
    };
  });
}

export interface GroupLatestVlogStatus {
  vlogId: string | null;
  pickId?: string | null;
  authorName: string | null;
  totalDurationSec: number;
  hasWatched: boolean;
  postedAt: string | null;
  coverSignedUrl?: string | null;
  firstVideoSignedUrl?: string | null;
}

export async function getGroupLatestVlogStatus(
  groupId: string,
): Promise<GroupLatestVlogStatus | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  // 1. Fetch the latest vlog posted for this group
  const { data: vlogs, error: vlogError } = await supabase
    .from('vlogs')
    .select('*')
    .eq('group_id', groupId)
    .order('posted_at', { ascending: false })
    .limit(1);

  if (vlogError || !vlogs || vlogs.length === 0) {
    // Fallback: check if there is a daily_pick with status = 'posted'
    const { data: postedPicks } = await supabase
      .from('daily_picks')
      .select('id, user_id, pick_date, deadline')
      .eq('group_id', groupId)
      .eq('status', 'posted')
      .order('pick_date', { ascending: false })
      .limit(1);

    if (!postedPicks || postedPicks.length === 0) {
      return null;
    }

    const pick = postedPicks[0];
    let authorName = 'Friend';
    if (pick.user_id) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('name')
        .eq('id', pick.user_id)
        .maybeSingle();
      if (prof?.name) authorName = prof.name;
    }

    let totalDurationSec = 0;
    const { data: clips } = await supabase
      .from('clips')
      .select('duration_sec')
      .eq('pick_id', pick.id);
    if (clips && clips.length > 0) {
      totalDurationSec = Math.round(
        clips.reduce((sum, c) => sum + (Number(c.duration_sec) || 0), 0),
      );
    }

    return {
      vlogId: pick.id,
      pickId: pick.id,
      authorName,
      totalDurationSec,
      hasWatched: false,
      postedAt: pick.deadline,
      coverSignedUrl: null,
    };
  }

  const v = vlogs[0];

  // 2. Fetch author profile
  let authorName = 'Friend';
  if (v.user_id) {
    const { data: prof } = await supabase
      .from('profiles')
      .select('name')
      .eq('id', v.user_id)
      .maybeSingle();
    if (prof?.name) {
      authorName = prof.name;
    }
  }

  // 3. Duration: prefer v.duration_sec if available, else sum clips
  let totalDurationSec = 0;
  if (v.duration_sec != null) {
    totalDurationSec = Math.round(Number(v.duration_sec));
  } else if (v.pick_id) {
    const { data: clips } = await supabase
      .from('clips')
      .select('duration_sec')
      .eq('pick_id', v.pick_id);

    if (clips && clips.length > 0) {
      totalDurationSec = Math.round(
        clips.reduce((sum, c) => sum + (Number(c.duration_sec) || 0), 0),
      );
    }
  }

  // 4. Cover Signed URL: prefer cover_path, fallback to first clip thumbnail
  let coverSignedUrl: string | null = null;
  if (v.cover_path) {
    try {
      const { data: signedCover } = await supabase.storage
        .from('clips')
        .createSignedUrl(v.cover_path, 3600);
      coverSignedUrl = signedCover?.signedUrl ?? null;
    } catch {}
  }
  if (!coverSignedUrl && v.pick_id) {
    const { data: firstClip } = await supabase
      .from('clips')
      .select('storage_path')
      .eq('pick_id', v.pick_id)
      .order('position', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (firstClip?.storage_path) {
      try {
        const { data: signedCover } = await supabase.storage
          .from('clips')
          .createSignedUrl(firstClip.storage_path.replace(/\.mp4$/i, '.jpg'), 3600);
        coverSignedUrl = signedCover?.signedUrl ?? null;
      } catch {}
    }
  }

  // 5. Check if current user has watched this vlog
  const { data: views } = await supabase
    .from('vlog_views')
    .select('user_id')
    .eq('vlog_id', v.id)
    .eq('user_id', user.id)
    .limit(1);

  const hasWatched = Boolean(views && views.length > 0);

  // 6. Sign first video or stitched vlog for prefetching
  let firstVideoSignedUrl: string | null = null;
  const videoTarget = v.stitched_path;
  if (videoTarget) {
    try {
      const { data: signedVid } = await supabase.storage
        .from('clips')
        .createSignedUrl(videoTarget, 3600);
      firstVideoSignedUrl = signedVid?.signedUrl ?? null;
    } catch {}
  }

  return {
    vlogId: v.id,
    pickId: v.pick_id,
    authorName,
    totalDurationSec,
    hasWatched,
    postedAt: v.posted_at,
    coverSignedUrl,
    firstVideoSignedUrl,
  };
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
  const { data: pick, error } = await supabase
    .from('daily_picks')
    .select('*')
    .eq('id', pickId)
    .single();

  if (error) raise(error.message);

  let group: Group | null = null;
  if (pick.group_id) {
    const { data: g } = await supabase.from('groups').select('*').eq('id', pick.group_id).maybeSingle();
    group = g as Group | null;
  }

  let profile: Profile | null = null;
  if (pick.user_id) {
    const { data: p } = await supabase.from('profiles').select('*').eq('id', pick.user_id).maybeSingle();
    profile = p as Profile | null;
  }

  return {
    ...pick,
    groups: group,
    profiles: profile,
  };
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

export type VlogDetail = Vlog & {
  profiles: Profile | null;
  groups: Group | null;
  daily_picks: DailyPick | null;
};

export async function getVlog(vlogId: string): Promise<VlogDetail> {
  if (!vlogId) raise('Invalid vlog ID');

  // 1. Try finding by primary key id
  let vlogRow: Vlog | null = null;
  const { data: byId } = await supabase
    .from('vlogs')
    .select('*')
    .eq('id', vlogId)
    .maybeSingle();

  if (byId) {
    vlogRow = byId;
  } else {
    // 2. Try finding by pick_id in case a pickId was passed
    const { data: byPick } = await supabase
      .from('vlogs')
      .select('*')
      .eq('pick_id', vlogId)
      .maybeSingle();

    if (byPick) {
      vlogRow = byPick;
    }
  }

  if (!vlogRow) {
    // 3. Fallback: check if there's a daily_pick with this id
    const { data: pick } = await supabase
      .from('daily_picks')
      .select('*')
      .eq('id', vlogId)
      .maybeSingle();

    if (pick) {
      vlogRow = {
        id: pick.id,
        pick_id: pick.id,
        group_id: pick.group_id,
        user_id: pick.user_id,
        caption: null,
        posted_at: pick.deadline || new Date().toISOString(),
        cover_path: null,
        duration_sec: null,
        stitched_path: null,
        magic_cut_path: null,
        subtitles_path: null,
        subtitles_vtt: null,
        use_magic_cut: false,
      };
    } else {
      raise('Vlog not found.');
    }
  }

  // vlogRow is guaranteed non-null here
  const nonNullVlog = vlogRow as Vlog;

  // 4. Fetch related data with individual queries (avoids PostgREST relationship naming ambiguity)
  let profile: Profile | null = null;
  if (nonNullVlog.user_id) {
    const { data: prof } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', nonNullVlog.user_id)
      .maybeSingle();
    profile = prof as Profile | null;
  }

  let group: Group | null = null;
  if (nonNullVlog.group_id) {
    const { data: grp } = await supabase
      .from('groups')
      .select('*')
      .eq('id', nonNullVlog.group_id)
      .maybeSingle();
    group = grp as Group | null;
  }

  let pick: DailyPick | null = null;
  if (nonNullVlog.pick_id) {
    const { data: pk } = await supabase
      .from('daily_picks')
      .select('*')
      .eq('id', nonNullVlog.pick_id)
      .maybeSingle();
    pick = pk as DailyPick | null;
  }

  return {
    ...nonNullVlog,
    profiles: profile,
    groups: group,
    daily_picks: pick,
  };
}

export async function getVideoJobForVlog(vlogId: string): Promise<VideoJob | null> {
  if (!vlogId) return null;
  const { data, error } = await supabase
    .from('video_jobs')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return null;
  return data;
}

export async function getSignedMediaUrl(path: string, expiresIn = 3600): Promise<string | null> {
  if (!path) return null;
  try {
    const { data, error } = await supabase.storage.from('clips').createSignedUrl(path, expiresIn);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function getVlogClips(pickIdOrVlogId: string): Promise<Clip[]> {
  if (!pickIdOrVlogId) return [];

  // Try finding clips by pick_id first
  const { data: clipsByPick } = await supabase
    .from('clips')
    .select('*')
    .eq('pick_id', pickIdOrVlogId)
    .order('position', { ascending: true });

  if (clipsByPick && clipsByPick.length > 0) {
    return clipsByPick;
  }

  // If no clips found, check if it's a vlog_id in vlogs table
  const { data: vlog } = await supabase
    .from('vlogs')
    .select('pick_id')
    .eq('id', pickIdOrVlogId)
    .maybeSingle();

  if (vlog?.pick_id) {
    const { data: clipsAfterLookup } = await supabase
      .from('clips')
      .select('*')
      .eq('pick_id', vlog.pick_id)
      .order('position', { ascending: true });

    if (clipsAfterLookup && clipsAfterLookup.length > 0) {
      return clipsAfterLookup;
    }
  }

  return clipsByPick ?? [];
}

export async function getSignedClipUrls(clips: Clip[]): Promise<SignedClip[]> {
  if (clips.length === 0) return [];

  const videoPaths = clips.map((c) => c.storage_path);
  const thumbPaths = clips.map((c) => c.storage_path.replace(/\.mp4$/i, '.jpg'));
  const allPaths = [...videoPaths, ...thumbPaths];

  // Also sign voiceovers if present in overlays
  clips.forEach((clip) => {
    const overlays = clip.overlays as unknown as ClipOverlays | undefined;
    if (overlays && !Array.isArray(overlays) && overlays.voiceoverPath) {
      allPaths.push(overlays.voiceoverPath);
    }
  });

  // Resolve music track storage paths only if files actually exist in clips/music bucket folder
  const trackIds = Array.from(
    new Set(clips.map((c) => c.music_track_id).filter((id): id is string => Boolean(id))),
  );
  const musicPathByTrackId = new Map<string, string>();
  if (trackIds.length > 0) {
    try {
      const { data: musicFiles } = await supabase.storage.from('clips').list('music');
      const existingFileNames = new Set((musicFiles ?? []).map((f) => `music/${f.name}`));
      if (existingFileNames.size > 0) {
        DEFAULT_MUSIC_TRACKS.forEach((t) => {
          if (existingFileNames.has(t.storage_path)) {
            musicPathByTrackId.set(t.id, t.storage_path);
          }
        });
        const { data: trackRows } = await supabase
          .from('music_tracks')
          .select('id, storage_path')
          .in('id', trackIds);
        trackRows?.forEach((row) => {
          if (row.id && row.storage_path && existingFileNames.has(row.storage_path)) {
            musicPathByTrackId.set(row.id, row.storage_path);
          }
        });
        trackIds.forEach((id) => {
          const p = musicPathByTrackId.get(id);
          if (p) allPaths.push(p);
        });
      }
    } catch {
      // Fallback to local ambient synthesizer in player if storage list fails
    }
  }

  const { data, error } = await supabase.storage
    .from('clips')
    .createSignedUrls(allPaths, 60 * 60); // 1 hour

  if (error) raise(error.message);

  const urlMap = new Map<string, string>();
  if (data) {
    data.forEach((item) => {
      if (item.path && item.signedUrl) {
        urlMap.set(item.path, item.signedUrl);
      }
    });
  }

  return clips.map((clip, i) => {
    const videoUrl = urlMap.get(clip.storage_path) || data?.[i]?.signedUrl || '';
    const thumbPath = clip.storage_path.replace(/\.mp4$/i, '.jpg');
    const thumbUrl = urlMap.get(thumbPath);
    const overlays = clip.overlays as unknown as ClipOverlays | undefined;
    const voiceoverUrl =
      overlays && !Array.isArray(overlays) && overlays.voiceoverPath
        ? urlMap.get(overlays.voiceoverPath)
        : undefined;
    const musicPath = clip.music_track_id ? musicPathByTrackId.get(clip.music_track_id) : undefined;
    const musicUrl = musicPath ? urlMap.get(musicPath) : undefined;

    return {
      clip,
      signedUrl: videoUrl,
      thumbSignedUrl: thumbUrl,
      voiceoverSignedUrl: voiceoverUrl,
      musicSignedUrl: musicUrl,
    };
  });
}

export async function addClipRow(params: {
  pickId: string;
  storagePath: string;
  durationSec?: number;
  position: number;
  recordedAt?: string;
  source?: 'camera' | 'gallery';
  overlays?: ClipOverlays | null;
  musicTrackId?: string | null;
}): Promise<Clip> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  // First try inserting with all Stage 2 creative columns
  const stage2Payload = {
    pick_id: params.pickId,
    user_id: user.id,
    storage_path: params.storagePath,
    duration_sec: params.durationSec ?? null,
    position: params.position,
    ...(params.recordedAt ? { recorded_at: params.recordedAt } : {}),
    source: params.source ?? 'camera',
    overlays: (params.overlays ?? { filter: 'natural', items: [] }) as unknown as Json,
    music_track_id: params.musicTrackId ?? null,
  };

  const { data, error } = await supabase
    .from('clips')
    .insert(stage2Payload)
    .select()
    .single();

  if (!error && data) {
    return data;
  }

  console.warn(
    '[addClipRow] Stage 2 insert error, checking existing row / falling back to Stage 1 columns:',
    error?.code,
    error?.message,
  );

  // Check if clip row was already created on a previous attempt
  const { data: existingRow } = await supabase
    .from('clips')
    .select('*')
    .eq('pick_id', params.pickId)
    .eq('storage_path', params.storagePath)
    .maybeSingle();

  if (existingRow) {
    return existingRow;
  }

  // Fallback to core Stage 1 columns so upload never blocks on Stage 2 schema/cache mismatches (e.g. PGRST204)
  const stage1Payload = {
    pick_id: params.pickId,
    user_id: user.id,
    storage_path: params.storagePath,
    duration_sec: params.durationSec ?? null,
    position: params.position,
    ...(params.recordedAt ? { recorded_at: params.recordedAt } : {}),
  };

  const { data: fallbackData, error: fallbackError } = await supabase
    .from('clips')
    .insert(stage1Payload)
    .select()
    .single();

  if (fallbackError) raise(fallbackError.message);
  return fallbackData;
}

export async function updateClipEdits(
  clipId: string,
  params: {
    overlays?: ClipOverlays;
    musicTrackId?: string | null;
  },
): Promise<void> {
  const updates: { overlays?: Json; music_track_id?: string | null } = {};
  if (params.overlays !== undefined) {
    updates.overlays = params.overlays as unknown as Json;
  }
  if (params.musicTrackId !== undefined) {
    updates.music_track_id = params.musicTrackId;
  }

  const { error } = await supabase
    .from('clips')
    .update(updates)
    .eq('id', clipId);

  if (error) raise(error.message);
}

export async function getMusicTracks(): Promise<MusicTrack[]> {
  let tracks: MusicTrack[] = DEFAULT_MUSIC_TRACKS;
  try {
    const { data, error } = await supabase
      .from('music_tracks')
      .select('*')
      .order('title', { ascending: true });

    if (!error && data && data.length > 0) {
      tracks = data as MusicTrack[];
    } else {
      // Table empty -> attempt seeding
      try {
        await supabase.from('music_tracks').upsert(
          DEFAULT_MUSIC_TRACKS.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            license: t.license,
            storage_path: t.storage_path,
            duration_sec: t.duration_sec,
            mood: t.mood,
          })),
        );
      } catch {
        // Ignore seeding error if RLS or offline
      }
    }
  } catch {
    // Fall back to default tracks
  }

  // Only sign remote music URLs for files that actually exist in storage;
  // tracks without remote MP3s automatically use the on-device ambient synth in ClipEditModal & VlogScreen.
  try {
    const { data: musicFiles } = await supabase.storage.from('clips').list('music');
    const existingNames = new Set((musicFiles ?? []).map((f) => `music/${f.name}`));
    const validPaths = tracks
      .map((t) => t.storage_path)
      .filter((p) => Boolean(p) && existingNames.has(p));

    if (validPaths.length > 0) {
      const { data } = await supabase.storage.from('clips').createSignedUrls(validPaths, 3600);
      if (data) {
        const map = new Map<string, string>();
        data.forEach((item) => {
          if (item.path && item.signedUrl) map.set(item.path, item.signedUrl);
        });
        tracks = tracks.map((t) => ({
          ...t,
          signedUrl: map.get(t.storage_path),
          duration_sec: map.get(t.storage_path) ? t.duration_sec : 75,
        }));
      }
    } else {
      tracks = tracks.map((t) => ({ ...t, signedUrl: undefined, duration_sec: 75 }));
    }
  } catch {
    tracks = tracks.map((t) => ({ ...t, signedUrl: undefined, duration_sec: 75 }));
  }

  return tracks;
}

async function uploadObjectNative(
  bucket: string,
  storagePath: string,
  localUri: string,
  contentType: string,
): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token =
    session?.access_token || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`;

  const result = await LegacyFileSystem.uploadAsync(uploadUrl, localUri, {
    httpMethod: 'POST',
    uploadType: LegacyFileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
      'Content-Type': contentType,
      'x-upsert': 'true',
    },
  });

  const bodyLower = (result.body || '').toLowerCase();
  const isDuplicate =
    result.status === 409 ||
    bodyLower.includes('already exists') ||
    bodyLower.includes('duplicate');

  if (!isDuplicate && (result.status < 200 || result.status >= 300)) {
    raise(`Upload failed (${result.status}): ${result.body}`);
  }
  return storagePath;
}

export async function uploadVoiceoverAudio(
  groupId: string,
  pickId: string,
  clipId: string,
  localAudioUri: string,
): Promise<string> {
  const storagePath = `${groupId}/${pickId}/${clipId}_vo.m4a`;
  return uploadObjectNative('clips', storagePath, localAudioUri, 'audio/m4a');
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

  if (/@[a-z0-9_.]{3,20}/i.test(body)) {
    void notifySocial({
      type: 'comment_mention',
      vlogId,
      commentBody: body,
    });
  }

  return data;
}

export async function deleteComment(commentId: string): Promise<void> {
  const { error } = await supabase.from('comments').delete().eq('id', commentId);
  if (error) raise(error.message);
}

export type CommentWithProfile = Comment & {
  profiles: Profile | null;
};

export async function getComments(vlogId: string): Promise<CommentWithProfile[]> {
  const { data: comments, error } = await supabase
    .from('comments')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('created_at', { ascending: true });

  if (error) raise(error.message);
  if (!comments || comments.length === 0) return [];

  const userIds = Array.from(new Set(comments.map((c) => c.user_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('*')
    .in('id', userIds);

  const profileMap = new Map<string, Profile>();
  profiles?.forEach((p) => profileMap.set(p.id, p as Profile));

  return comments.map((c) => ({
    ...c,
    profiles: profileMap.get(c.user_id) ?? null,
  }));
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

export type ViewerWithProfile = VlogView & {
  profiles: Profile | null;
};

export async function getViewers(vlogId: string): Promise<ViewerWithProfile[]> {
  const { data: views, error } = await supabase
    .from('vlog_views')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('viewed_at', { ascending: true });

  if (error) raise(error.message);
  if (!views || views.length === 0) return [];

  const userIds = Array.from(new Set(views.map((v) => v.user_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('*')
    .in('id', userIds);

  const profileMap = new Map<string, Profile>();
  profiles?.forEach((p) => profileMap.set(p.id, p as Profile));

  return views.map((v) => ({
    ...v,
    profiles: profileMap.get(v.user_id) ?? null,
  }));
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

export const createReport = report;

export async function block(blockedId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('blocks')
    .insert({ blocker_id: user.id, blocked_id: blockedId });

  if (error) raise(error.message);
}

export const blockUser = block;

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

export const unblockUser = unblock;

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

export interface BlockedUserWithProfile {
  blocked_id: string;
  blocker_id: string;
  created_at: string;
  profile: Profile | null;
}

export async function getBlockedUsers(): Promise<BlockedUserWithProfile[]> {
  const blocks = await getBlocked();
  if (blocks.length === 0) return [];

  const blockedIds = blocks.map((b) => b.blocked_id);
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('*')
    .in('id', blockedIds);

  if (error) raise(error.message);

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  return blocks.map((b) => ({
    ...b,
    profile: profileMap.get(b.blocked_id) ?? null,
  }));
}

export async function deleteAccount(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  let edgeError = false;
  try {
    const { error } = await supabase.functions.invoke('delete-account');
    if (error) edgeError = true;
  } catch {
    edgeError = true;
  }

  // Fallback client-side purge: profile deletion cascades all clips, vlogs, comments, reactions, memberships
  if (edgeError) {
    try {
      await supabase.from('profiles').delete().eq('id', user.id);
    } catch (fallbackErr) {
      console.warn('[deleteAccount] Fallback profile deletion error:', fallbackErr);
    }
  }

  // Sign out user cleanly and clear persisted session backup
  await signOutUser();
}

// =========================================================
// STEP 13: HABIT SYSTEM (SETTINGS, PASSES, STREAKS, PROMPTS, MILESTONES, ON THIS DAY)
// =========================================================

export type GroupSettings = Pick<
  Group,
  | 'pick_hour'
  | 'deadline_hour'
  | 'clip_seconds'
  | 'max_clips'
  | 'skips_per_week'
  | 'pick_mode'
  | 'invite_policy'
  | 'timezone'
  | 'ai_features_enabled'
>;

export async function updateGroupSettings(
  groupId: string,
  settings: Partial<GroupSettings>,
): Promise<void> {
  const { error } = await supabase
    .from('groups')
    .update(settings)
    .eq('id', groupId);
  if (error) raise(error.message);
}

export async function updateMyGroupMembership(
  groupId: string,
  updates: { muted?: boolean; reminders?: boolean },
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const { error } = await supabase
    .from('group_members')
    .update(updates)
    .eq('group_id', groupId)
    .eq('user_id', user.id);
  if (error) raise(error.message);
}

export async function notifyPicked(
  pickId: string,
  passerUserId?: string,
): Promise<void> {
  try {
    await supabase.functions.invoke('notify-picked', {
      body: { pickId, passerUserId },
    });
  } catch (err) {
    console.warn('[notifyPicked] error:', err);
  }
}

/** Pass the current user's turn. Returns the new user UUID, or null if rest day. */
export async function skipTurn(pickId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('skip_turn', {
    p_pick_id: pickId,
  });
  if (error) raise(error.message);
  return (data as string | null) ?? null;
}

/** Host assigns today's pick to a group member when pick_mode === 'host'. */
export async function hostPick(
  groupId: string,
  userId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('host_pick', {
    p_group_id: groupId,
    p_user_id: userId,
  });
  if (error) raise(error.message);
  const pickId = data as string;
  void notifyPicked(pickId);
  return pickId;
}

/** Remaining skips this week for the current user in a specific group. */
export async function getRemainingSkips(
  groupId: string,
  skipsPerWeek: number,
): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return skipsPerWeek;

  const sevenDaysAgo = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data, error } = await supabase
    .from('skips')
    .select('id, daily_picks!inner(group_id)')
    .eq('user_id', user.id)
    .eq('daily_picks.group_id', groupId)
    .gte('created_at', sevenDaysAgo);

  if (error) return skipsPerWeek;
  const used = (data ?? []).length;
  return Math.max(0, skipsPerWeek - used);
}

export type GroupStreak = Tables<'group_streaks'>;

export async function getGroupStreak(
  groupId: string,
): Promise<GroupStreak | null> {
  const { data, error } = await supabase
    .from('group_streaks')
    .select('*')
    .eq('group_id', groupId)
    .maybeSingle();
  if (error) return null;
  return data;
}

/** Returns true if yesterday's pick (in the group's timezone) had status 'missed'. */
export async function wasYesterdayMissed(
  groupId: string,
  timezone = 'Asia/Kolkata',
): Promise<boolean> {
  try {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const yesterdayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(yesterday);

    const { data, error } = await supabase
      .from('daily_picks')
      .select('status')
      .eq('group_id', groupId)
      .eq('pick_date', yesterdayStr)
      .maybeSingle();

    if (error || !data) return false;
    return data.status === 'missed';
  } catch {
    return false;
  }
}

export async function getTodayDailyPromptText(
  language: 'en' | 'hi' = 'en',
  timezone = 'Asia/Kolkata',
): Promise<string | null> {
  try {
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const { data } = await supabase
      .from('daily_prompts')
      .select('text')
      .eq('prompt_date', todayStr)
      .eq('language', language)
      .maybeSingle();

    return data?.text ?? null;
  } catch {
    return null;
  }
}

export interface UserBadgeWithDetails {
  badge_code: string;
  group_id: string;
  earned_at: string;
  badge: {
    code: string;
    title: string;
    description: string;
  } | null;
}

export async function getMyBadges(): Promise<UserBadgeWithDetails[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('user_badges')
    .select(
      'badge_code, group_id, earned_at, badge:badges(code, title, description)',
    )
    .eq('user_id', user.id)
    .order('earned_at', { ascending: false });

  if (error) return [];
  return (data ?? []) as unknown as UserBadgeWithDetails[];
}

export interface OnThisDayEntry {
  label: 'week' | 'month' | 'year';
  vlogId: string;
  groupId: string;
  groupName: string;
  posterName: string;
}

export async function getOnThisDay(): Promise<OnThisDayEntry[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const now = new Date();
  const formatLocal = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);

  const oneWeekAgo = new Date(now);
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  const oneMonthAgo = new Date(now);
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  const targets: Array<{ label: OnThisDayEntry['label']; dateStr: string }> = [
    { label: 'week', dateStr: formatLocal(oneWeekAgo) },
    { label: 'month', dateStr: formatLocal(oneMonthAgo) },
    { label: 'year', dateStr: formatLocal(oneYearAgo) },
  ];

  const results: OnThisDayEntry[] = [];

  for (const target of targets) {
    const { data: picks } = await supabase
      .from('daily_picks')
      .select('id, group_id, user_id, groups(name), profiles(name)')
      .eq('pick_date', target.dateStr)
      .eq('status', 'posted');

    for (const pick of picks ?? []) {
      const { data: vlog } = await supabase
        .from('vlogs')
        .select('id')
        .eq('pick_id', pick.id)
        .maybeSingle();

      if (!vlog) continue;

      const groupData = pick.groups as unknown as { name: string } | null;
      const posterData = pick.profiles as unknown as { name: string } | null;

      results.push({
        label: target.label,
        vlogId: vlog.id,
        groupId: pick.group_id,
        groupName: groupData?.name ?? 'Group',
        posterName: posterData?.name ?? 'Someone',
      });
      break;
    }
  }

  return results;
}

// =========================================================
// STEP 14: SOCIAL LAYER (CONTACTS DISCOVERY, REPLIES, MENTIONS, QUIET HOURS)
// =========================================================

/**
 * Normalize a raw phone string to E.164 format.
 * Defaults 10-digit Indian numbers (and 0-prefixed 11-digit numbers) to +91.
 */
export function normalizePhoneToE164(
  rawPhone: string,
  defaultCountryPrefix = '+91',
): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;

  if (hasPlus) {
    return `+${digits}`;
  }

  // Strip domestic trunk 0 (e.g. 09876543210 -> 9876543210)
  const national = digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;

  // If already starts with 91 and length is 12 (91 + 10 digits)
  if (national.length === 12 && national.startsWith('91')) {
    return `+${national}`;
  }

  if (national.length === 10) {
    return `${defaultCountryPrefix}${national}`;
  }

  return `${defaultCountryPrefix}${national}`;
}

/** Hash an E.164 phone number locally using SHA-256. Never sends raw numbers to server. */
export async function hashPhoneE164(e164Phone: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, e164Phone);
}

export async function getMyContactDiscoverability(): Promise<{
  discoverable: boolean;
  hasHash: boolean;
}> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { discoverable: false, hasHash: false };

  const { data } = await supabase
    .from('contact_hashes')
    .select('discoverable, phone_hash')
    .eq('user_id', user.id)
    .maybeSingle();

  return {
    discoverable: data?.discoverable ?? false,
    hasHash: !!data?.phone_hash,
  };
}

export async function setMyContactDiscoverability(
  discoverable: boolean,
  rawPhone?: string,
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  if (discoverable) {
    const phoneSource = rawPhone || user.phone || '';
    const e164 = normalizePhoneToE164(phoneSource);
    if (!e164) {
      raise('Enter a valid phone number so friends can find you.');
    }
    const phoneHash = await hashPhoneE164(e164);

    const { error } = await supabase
      .from('contact_hashes')
      .upsert(
        {
          user_id: user.id,
          phone_hash: phoneHash,
          discoverable: true,
        },
        { onConflict: 'user_id' },
      );

    if (error) raise(error.message);
    return;
  }

  const { error } = await supabase
    .from('contact_hashes')
    .update({ discoverable: false })
    .eq('user_id', user.id);

  if (error) raise(error.message);
}

export interface DiscoveredFriend {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
}

export async function findFriendsByHashes(
  hashes: string[],
): Promise<DiscoveredFriend[]> {
  if (hashes.length === 0) return [];
  const { data, error } = await supabase.rpc('find_friends', {
    p_hashes: hashes.slice(0, 500),
  });
  if (error) raise(error.message);
  return (data ?? []) as DiscoveredFriend[];
}

export async function updateMyQuietHours(enabled: boolean): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  let localTz = 'Asia/Kolkata';
  try {
    localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    localTz = 'Asia/Kolkata';
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      quiet_hours_enabled: enabled,
      timezone: localTz,
    })
    .eq('id', user.id);

  if (error) {
    console.warn('[updateMyQuietHours] skipped:', error.message);
  }
}

export type Reply = Tables<'replies'>;

export interface ReplyWithProfile extends Reply {
  profile: Profile | null;
  signedUrl: string;
}

export async function getReplies(vlogId: string): Promise<ReplyWithProfile[]> {
  if (!vlogId) return [];

  const { data: rows, error } = await supabase
    .from('replies')
    .select('*')
    .eq('vlog_id', vlogId)
    .order('created_at', { ascending: true });

  if (error) raise(error.message);
  if (!rows || rows.length === 0) return [];

  const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('*')
    .in('id', userIds);

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const paths = rows.map((r) => r.storage_path);
  const { data: signed } = await supabase.storage
    .from('replies')
    .createSignedUrls(paths, 3600);

  const urlMap = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return rows.map((r) => ({
    ...r,
    profile: profileMap.get(r.user_id) ?? null,
    signedUrl: urlMap.get(r.storage_path) ?? '',
  }));
}

export async function uploadReply(
  groupId: string,
  vlogId: string,
  kind: 'video' | 'selfie',
  localUri: string,
): Promise<ReplyWithProfile> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) raise('Not signed in.');

  const replyId = Crypto.randomUUID();
  const ext = kind === 'video' ? 'mp4' : 'jpg';
  const contentType = kind === 'video' ? 'video/mp4' : 'image/jpeg';
  const storagePath = `${groupId}/${vlogId}/${replyId}.${ext}`;

  await uploadObjectNative('replies', storagePath, localUri, contentType);

  const { data: inserted, error } = await supabase
    .from('replies')
    .insert({
      id: replyId,
      vlog_id: vlogId,
      user_id: user.id,
      kind,
      storage_path: storagePath,
    })
    .select()
    .single();

  if (error) raise(error.message);

  const { data: signed } = await supabase.storage
    .from('replies')
    .createSignedUrl(storagePath, 3600);

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  // Notify vlogger quietly via Edge Function
  void notifySocial({
    type: kind === 'video' ? 'video_reply' : 'selfie_reply',
    vlogId,
  });

  return {
    ...inserted,
    profile: profile ?? null,
    signedUrl: signed?.signedUrl ?? '',
  };
}

export async function deleteReply(reply: {
  id: string;
  storage_path: string;
}): Promise<void> {
  const { error } = await supabase.from('replies').delete().eq('id', reply.id);
  if (error) raise(error.message);

  void supabase.storage.from('replies').remove([reply.storage_path]).catch(() => {});
}

export async function notifySocial(params: {
  type: 'comment_mention' | 'video_reply' | 'selfie_reply';
  vlogId: string;
  commentBody?: string;
}): Promise<void> {
  try {
    await supabase.functions.invoke('notify-social', {
      body: params,
    });
  } catch (err) {
    console.warn('[notifySocial] skipped:', err);
  }
}

// =========================================================
// STEP 15: AI FEATURES (MAGIC CUT, SUBTITLES, RECAPS, PERSONALISED PROMPTS)
// =========================================================

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function parseVttTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(clean) || 0;
}

export function parseWebVtt(vttText: string): SubtitleCue[] {
  const blocks = vttText.replace(/\r\n/g, '\n').split('\n\n');
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const [startRaw, endRaw] = lines[timeLineIdx].split('-->');
    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .trim();
    if (!text) continue;

    cues.push({
      startSec: parseVttTimestamp(startRaw),
      endSec: parseVttTimestamp(endRaw),
      text,
    });
  }

  return cues;
}

export async function getPersonalisedGroupPrompt(
  groupId: string,
  aiEnabled = true,
  timezone = 'Asia/Kolkata',
  language: 'en' | 'hi' = 'en',
): Promise<string> {
  // Check explicit DB prompt first
  const dbPrompt = await getTodayDailyPromptText(language, timezone);
  if (!aiEnabled) {
    return dbPrompt ?? getTodayPrompt()[language];
  }

  try {
    const [{ data: recentVlogs }, { data: recentPrompts }] = await Promise.all([
      supabase
        .from('vlogs')
        .select('caption')
        .eq('group_id', groupId)
        .not('caption', 'is', null)
        .order('posted_at', { ascending: false })
        .limit(12),
      supabase
        .from('daily_prompts')
        .select('text')
        .eq('language', language)
        .order('prompt_date', { ascending: false })
        .limit(14),
    ]);

    const captions = (recentVlogs ?? [])
      .map((v) => v.caption ?? '')
      .filter((c) => c.trim().length > 0);
    const history = (recentPrompts ?? []).map((p) => p.text);

    if (captions.length === 0 && dbPrompt) {
      return dbPrompt;
    }

    const suggested = getPersonalisedPrompt({
      recentCaptions: captions,
      promptHistory: history,
      aiEnabled,
    });

    return suggested[language];
  } catch {
    return dbPrompt ?? getTodayPrompt()[language];
  }
}

export async function saveClipMagicCutTrims(
  trims: Array<{ storagePath: string; trimStartSec: number; trimEndSec: number }>,
): Promise<void> {
  for (const item of trims) {
    const { error } = await supabase
      .from('clips')
      .update({
        trim_start_sec: item.trimStartSec,
        trim_end_sec: item.trimEndSec,
      })
      .eq('storage_path', item.storagePath);
    if (error) {
      console.warn('[saveClipMagicCutTrims] skipped:', error.message);
      return;
    }
  }
}

export async function queueVideoJob(
  groupId: string,
  vlogId: string | null,
  type: 'autoedit' | 'subtitles' | 'recap',
): Promise<void> {
  const { error } = await supabase.from('video_jobs').insert({
    group_id: groupId,
    vlog_id: vlogId,
    type,
    status: 'queued',
  });
  if (error) {
    console.warn(`[queueVideoJob:${type}] skipped:`, error.message);
  }
}

export async function setVlogMagicCut(
  vlogId: string,
  groupId: string,
  useMagicCut: boolean,
): Promise<void> {
  const { error } = await supabase
    .from('vlogs')
    .update({ use_magic_cut: useMagicCut })
    .eq('id', vlogId);

  if (error) {
    console.warn('[setVlogMagicCut] skipped:', error.message);
  }

  if (useMagicCut) {
    await queueVideoJob(groupId, vlogId, 'autoedit');
  }
}

export async function getVlogSubtitlesCues(
  vlog: Vlog,
  clips: Clip[],
): Promise<SubtitleCue[]> {
  if (vlog.subtitles_vtt) {
    const parsed = parseWebVtt(vlog.subtitles_vtt);
    if (parsed.length > 0) return parsed;
  }

  if (vlog.subtitles_path) {
    try {
      const signed = await getSignedMediaUrl(vlog.subtitles_path);
      if (signed) {
        const res = await fetch(signed);
        if (res.ok) {
          const text = await res.text();
          const parsed = parseWebVtt(text);
          if (parsed.length > 0) return parsed;
        }
      }
    } catch {
      // Fallback cleanly
    }
  }

  // Fallback cues derived from clip overlays or vlog caption so CC always shows meaningful cues
  const fallbackCues: SubtitleCue[] = [];
  let cursor = 0;

  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    const dur = c.duration_sec && Number(c.duration_sec) > 0 ? Number(c.duration_sec) : 5;
    const rawOv = c.overlays as unknown as ClipOverlays | null | undefined;
    const overlayText = rawOv && !Array.isArray(rawOv)
      ? (rawOv.items ?? []).map((it) => it.text.trim()).filter(Boolean).join(' · ')
      : '';

    const line = overlayText || (i === 0 && vlog.caption ? vlog.caption.trim() : '');
    if (line) {
      fallbackCues.push({
        startSec: cursor,
        endSec: cursor + Math.min(dur, 4.5),
        text: line,
      });
    }
    cursor += dur;
  }

  return fallbackCues;
}

export interface RecapPlayableClip {
  clipId: string;
  signedUrl: string;
  authorName: string;
  authorAvatar: string | null;
  trimStartSec: number;
  trimEndSec: number;
}

export interface GroupRecapSummary {
  kind: 'weekly' | 'yearly';
  groupId: string;
  groupName: string;
  overline: string;
  periodLabel: string;
  daysFilmed: number;
  totalDays: number;
  momentsCount: number;
  reactionsCount: number;
  mostWatchedLabel: string | null;
  mostWatchedVlogId: string | null;
  recapVideoSignedUrl: string | null;
  playableClips: RecapPlayableClip[];
  highlightClips?: RecapPlayableClip[];
}

export async function getGroupRecap(
  groupId: string,
  kind: 'weekly' | 'yearly' = 'weekly',
): Promise<GroupRecapSummary> {
  const group = await getGroup(groupId);
  const tz = group.timezone || 'Asia/Kolkata';
  const totalDays = kind === 'yearly' ? 365 : 7;

  // Calculate sinceDateStr:
  // e.g. for weekly: 7 days ago. Subtract totalDays from current time in group timezone.
  const now = new Date();
  const pastMs = now.getTime() - totalDays * 24 * 60 * 60 * 1000;
  const pastDate = new Date(pastMs);
  const sinceDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(pastDate); // 'YYYY-MM-DD'

  // Read cached recap row if generated by weekly-recap cron/worker
  const { data: savedRecap } = await supabase
    .from('group_recaps')
    .select('*')
    .eq('group_id', groupId)
    .eq('kind', kind)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  // 1. Fetch daily_picks for this group
  // Query recent picks to prevent dropping due to timezone or date math boundaries
  const { data: allPicksData = [] } = await supabase
    .from('daily_picks')
    .select('id, user_id, pick_date, status, deadline')
    .eq('group_id', groupId)
    .order('pick_date', { ascending: false })
    .limit(kind === 'yearly' ? 400 : 30);

  // 2. Fetch vlogs for this group to match pick_ids
  const { data: groupVlogsData = [] } = await supabase
    .from('vlogs')
    .select('id, pick_id, user_id, caption, posted_at')
    .eq('group_id', groupId);

  const groupVlogs = groupVlogsData ?? [];
  type VlogRow = NonNullable<typeof groupVlogsData>[number];
  const vlogByPickId = new Map<string, VlogRow>();
  for (const v of groupVlogs) {
    if (v.pick_id) {
      vlogByPickId.set(v.pick_id, v);
    }
  }

  // Deduplicate picks by pick_date (prefer posted/vlog)
  type PickRow = NonNullable<typeof allPicksData>[number];
  const pickDateMap = new Map<string, PickRow>();
  for (const pick of allPicksData ?? []) {
    const existing = pickDateMap.get(pick.pick_date);
    if (!existing) {
      pickDateMap.set(pick.pick_date, pick);
    } else {
      const currentIsPosted = pick.status === 'posted' || vlogByPickId.has(pick.id);
      const existingIsPosted = existing.status === 'posted' || vlogByPickId.has(existing.id);
      if (currentIsPosted && !existingIsPosted) {
        pickDateMap.set(pick.pick_date, pick);
      }
    }
  }

  // Also include any vlog whose pick wasn't in allPicksData
  const knownPickIds = new Set(Array.from(pickDateMap.values()).map((p) => p.id));
  for (const v of groupVlogs) {
    if (v.pick_id && !knownPickIds.has(v.pick_id)) {
      const vlogDate = v.posted_at
        ? v.posted_at.split('T')[0]
        : new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
      pickDateMap.set(v.pick_id, {
        id: v.pick_id,
        user_id: v.user_id,
        pick_date: vlogDate,
        status: 'posted' as const,
        deadline: new Date().toISOString(),
      });
      knownPickIds.add(v.pick_id);
    }
  }

  const deduplicatedPicks = Array.from(pickDateMap.values()).sort((a, b) =>
    b.pick_date.localeCompare(a.pick_date),
  );

  // All posted picks for this group
  const allPostedPicks = deduplicatedPicks.filter(
    (p) => p.status === 'posted' || vlogByPickId.has(p.id),
  );

  let periodPostedPicks = allPostedPicks.filter((p) => p.pick_date >= sinceDateStr);

  // If strict date filter found no picks or fewer than recent available picks,
  // fallback to the most recent posted picks up to totalDays so recap ALWAYS has content
  if (periodPostedPicks.length === 0 && allPostedPicks.length > 0) {
    periodPostedPicks = allPostedPicks.slice(0, totalDays);
  } else if (
    allPostedPicks.length > 0 &&
    periodPostedPicks.length < Math.min(totalDays, allPostedPicks.length)
  ) {
    periodPostedPicks = allPostedPicks.slice(0, totalDays);
  }

  const pickIds = periodPostedPicks.map((p) => p.id);

  // Collect period vlogs
  const periodVlogs: Array<(typeof groupVlogs)[0]> = [];
  for (const p of periodPostedPicks) {
    const v = vlogByPickId.get(p.id);
    if (v) {
      periodVlogs.push(v);
    }
  }
  const vlogIds = periodVlogs.map((v) => v.id);

  // 3. Fetch author profiles directly
  const authorUserIds = Array.from(
    new Set([
      ...periodPostedPicks.map((p) => p.user_id),
      ...periodVlogs.map((v) => v.user_id),
    ]),
  ).filter((uid): uid is string => Boolean(uid));

  const profileMap = new Map<string, { name: string; avatar_url: string | null }>();
  if (authorUserIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, name, avatar_url')
      .in('id', authorUserIds);
    (profiles ?? []).forEach((prof) => {
      profileMap.set(prof.id, prof);
    });
  }

  // 4. Fetch clips matching pick_id in those picks
  let clipsRows: Clip[] = [];
  if (pickIds.length > 0) {
    const { data: clipsData } = await supabase
      .from('clips')
      .select('*')
      .in('pick_id', pickIds)
      .order('position', { ascending: true });
    clipsRows = (clipsData ?? []) as Clip[];
  }

  // 5. Fetch reactions and views matching vlog_id in those vlogs
  let reactionsCount = 0;
  let viewsRows: Array<{ vlog_id: string }> = [];

  if (vlogIds.length > 0) {
    const [reactRes, viewsRes] = await Promise.all([
      supabase
        .from('reactions')
        .select('vlog_id', { count: 'exact' })
        .in('vlog_id', vlogIds),
      supabase
        .from('vlog_views')
        .select('vlog_id')
        .in('vlog_id', vlogIds),
    ]);
    reactionsCount = reactRes.count ?? (reactRes.data?.length ?? 0);
    viewsRows = (viewsRes.data ?? []) as Array<{ vlog_id: string }>;
  }

  // 6. Live vs Saved Stats (take Math.max so cached 0 rows NEVER hide real stats!)
  const liveDaysFilmed = periodPostedPicks.length;
  const liveMoments = clipsRows.length;
  const liveReactions = reactionsCount;

  const daysFilmed = Math.max(liveDaysFilmed, savedRecap?.days_filmed ?? 0);
  const momentsCount = Math.max(liveMoments, savedRecap?.moments_count ?? 0);
  const finalReactionsCount = Math.max(liveReactions, savedRecap?.reactions_count ?? 0);

  // 7. Compute Most Watched label (e.g. "{AuthorName}’s {Weekday}")
  let mostWatchedLabel = savedRecap?.most_watched_label ?? null;
  let mostWatchedVlogId = savedRecap?.most_watched_vlog_id ?? null;

  if (!mostWatchedLabel?.trim() && periodPostedPicks.length > 0) {
    const viewMap = new Map<string, number>();
    for (const vw of viewsRows) {
      viewMap.set(vw.vlog_id, (viewMap.get(vw.vlog_id) ?? 0) + 1);
    }

    let topPick = periodPostedPicks[0];
    let topScore = -1;

    for (const pick of periodPostedPicks) {
      const v = vlogByPickId.get(pick.id);
      const views = v ? (viewMap.get(v.id) ?? 0) : 0;
      if (views > topScore) {
        topScore = views;
        topPick = pick;
      }
    }

    const topVlog = vlogByPickId.get(topPick.id);
    const authorProf = profileMap.get(topPick.user_id);
    const authorName = (authorProf?.name || 'Friend').trim();
    const firstName = authorName.split(' ')[0] || 'Friend';

    const pickDateObj = new Date(`${topPick.pick_date}T12:00:00Z`);
    const dateLabel = isNaN(pickDateObj.getTime())
      ? 'Day'
      : kind === 'yearly'
      ? new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: tz }).format(pickDateObj)
      : new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: tz }).format(pickDateObj);

    mostWatchedLabel = `${firstName}’s ${dateLabel}`;
    mostWatchedVlogId = topVlog?.id ?? topPick.id;
  }

  // 8. Sign pre-rendered recap video if present
  let recapVideoSignedUrl: string | null = null;
  if (savedRecap?.video_path) {
    recapVideoSignedUrl = await getSignedMediaUrl(savedRecap.video_path);
  }

  // 9. Build highlight playable clips reel
  // Order chronologically (oldest pick to newest pick) so recap reel plays like a week in review
  const chronologicalPicks = [...periodPostedPicks].sort((a, b) =>
    a.pick_date.localeCompare(b.pick_date),
  );

  const clipsByPickId = new Map<string, Clip[]>();
  for (const c of clipsRows) {
    const arr = clipsByPickId.get(c.pick_id) ?? [];
    arr.push(c);
    clipsByPickId.set(c.pick_id, arr);
  }

  const highlightClipsList: Clip[] = [];
  for (const pick of chronologicalPicks) {
    const pClips = clipsByPickId.get(pick.id) ?? [];
    pClips.sort((a, b) => a.position - b.position);
    for (const c of pClips.slice(0, 2)) {
      if (highlightClipsList.length < 15) {
        highlightClipsList.push(c);
      }
    }
  }

  let playableClips: RecapPlayableClip[] = [];
  if (highlightClipsList.length > 0) {
    const paths = highlightClipsList.map((c) => c.storage_path);
    const urlMap = new Map<string, string>();

    try {
      const { data: signedUrls } = await supabase.storage
        .from('clips')
        .createSignedUrls(paths, 3600);
      (signedUrls ?? []).forEach((s) => {
        if (s.path && s.signedUrl) {
          urlMap.set(s.path, s.signedUrl);
        }
      });
    } catch {}

    for (const c of highlightClipsList) {
      if (!urlMap.get(c.storage_path)) {
        try {
          const { data } = await supabase.storage
            .from('clips')
            .createSignedUrl(c.storage_path, 3600);
          if (data?.signedUrl) {
            urlMap.set(c.storage_path, data.signedUrl);
          }
        } catch {}
      }
    }

    const pickById = new Map(periodPostedPicks.map((p) => [p.id, p]));

    playableClips = highlightClipsList
      .map((c) => {
        const pick = pickById.get(c.pick_id);
        const authorProf =
          profileMap.get(c.user_id) ?? (pick ? profileMap.get(pick.user_id) : null);
        const signedUrl = urlMap.get(c.storage_path) ?? '';
        const rawDur =
          c.duration_sec && Number(c.duration_sec) > 0 ? Number(c.duration_sec) : 5;

        return {
          clipId: c.id,
          signedUrl,
          authorName: authorProf?.name ?? 'Friend',
          authorAvatar: authorProf?.avatar_url ?? null,
          trimStartSec: c.trim_start_sec ?? 0,
          trimEndSec:
            c.trim_end_sec && c.trim_end_sec > 0
              ? c.trim_end_sec
              : Math.min(rawDur, 5),
        };
      })
      .filter((c) => Boolean(c.signedUrl));
  }

  const periodLabel =
    savedRecap?.period_label ??
    (kind === 'yearly' ? String(now.getFullYear()) : 'Last 7 days');

  return {
    kind,
    groupId,
    groupName: group.name,
    overline: kind === 'yearly' ? 'THIS YEAR' : 'THIS WEEK',
    periodLabel,
    daysFilmed,
    totalDays: savedRecap?.total_days ?? totalDays,
    momentsCount,
    reactionsCount: finalReactionsCount,
    mostWatchedLabel,
    mostWatchedVlogId,
    recapVideoSignedUrl,
    playableClips,
    highlightClips: playableClips,
  };
}

// =========================================================
// STEP 16: SUBSCRIPTIONS (shft+), GROUP BOOST, LIMITS
// =========================================================

export type SubscriptionPlan = 'free' | 'plus';

export interface UserSubscription {
  userId: string;
  plan: SubscriptionPlan;
  expiresAt: string | null;
  updatedAt: string;
}

export async function getMySubscription(): Promise<UserSubscription> {
  const { data: { user } } = await supabase.auth.getUser();
  let devOverride: 'free' | 'plus' | null = null;
  try {
    devOverride = useAppStore.getState().devPlanOverride;
  } catch {}

  if (!user) {
    return {
      userId: '',
      plan: devOverride ?? 'free',
      expiresAt: null,
      updatedAt: new Date().toISOString(),
    };
  }

  const { data, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') {
    console.warn('[getMySubscription] error:', error);
  }

  if (!data) {
    return {
      userId: user.id,
      plan: devOverride ?? 'free',
      expiresAt: null,
      updatedAt: new Date().toISOString(),
    };
  }

  // Check if plus plan has expired
  const isExpired = data.expires_at ? new Date(data.expires_at).getTime() <= Date.now() : false;
  let effectivePlan: SubscriptionPlan = data.plan === 'plus' && !isExpired ? 'plus' : 'free';

  if (devOverride === 'plus') {
    effectivePlan = 'plus';
  }

  return {
    userId: data.user_id,
    plan: effectivePlan,
    expiresAt: data.expires_at,
    updatedAt: data.updated_at,
  };
}

export async function setGroupBoost(groupId: string, boost: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_group_boost', {
    p_group_id: groupId,
    p_boost: boost,
  });
  if (error) raise(error.message);
}

export async function setDevSubscription(
  plan: SubscriptionPlan,
  days = 30,
): Promise<void> {
  // 1. Update local store immediately for instant offline/dev responsiveness
  try {
    useAppStore.getState().setDevPlanOverride(plan);
  } catch {}

  const { data: { user } } = await supabase.auth.getUser();

  // 2. Try RPC first
  let rpcSucceeded = false;
  try {
    const { error: rpcErr } = await supabase.rpc('set_dev_subscription', {
      p_plan: plan,
      p_days: days,
    });
    if (!rpcErr) {
      rpcSucceeded = true;
    } else {
      console.warn('[setDevSubscription] RPC error, falling back to direct upsert:', rpcErr.message);
    }
  } catch (err) {
    console.warn('[setDevSubscription] RPC exception:', err);
  }

  // 3. Fallback: direct upsert into public.subscriptions table
  if (!rpcSucceeded && user) {
    const expiresAt =
      plan === 'plus'
        ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
        : null;

    try {
      await supabase.from('subscriptions').upsert({
        user_id: user.id,
        plan,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      });
    } catch (upsertErr) {
      console.warn('[setDevSubscription] Direct upsert fallback error:', upsertErr);
    }
  }
}

export async function isGroupPlus(groupId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_group_plus', {
    p_group_id: groupId,
  });
  if (error) {
    console.warn('[isGroupPlus] error:', error);
    return false;
  }
  return Boolean(data);
}

export function hasPlusAccess(
  userPlan?: SubscriptionPlan,
  group?: Group | null,
): boolean {
  if (!ENABLE_PAYMENTS) return true;
  if (userPlan === 'plus') return true;
  if (group?.boosted_by) return true;
  return false;
}

export function canCreateOrJoinGroup(
  userPlan?: SubscriptionPlan,
  currentGroupCount = 0,
): boolean {
  if (!ENABLE_PAYMENTS) return true;
  if (userPlan === 'plus') return true;
  return currentGroupCount < 3;
}


