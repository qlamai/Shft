// supabase/functions/notify-social/index.ts
// Sends push notifications for @mentions in comments and video/selfie replies,
// respecting per-group mute flags and quiet hours (11 PM - 8 AM local time).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import {
  sendPushNotifications,
  filterQuietHoursRecipients,
  type PushMessage,
} from '../_shared/push.ts';

interface NotifySocialRequest {
  type?: 'comment_mention' | 'video_reply' | 'selfie_reply';
  vlogId?: string;
  commentBody?: string;
}

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = (await req.json()) as NotifySocialRequest;
    const { type, vlogId, commentBody } = body;

    if (!type || !vlogId) {
      return new Response(JSON.stringify({ error: 'type and vlogId required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: vlog } = await adminClient
      .from('vlogs')
      .select('id, group_id, user_id, groups(name)')
      .eq('id', vlogId)
      .single();

    if (!vlog) {
      return new Response(JSON.stringify({ error: 'Vlog not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Verify caller belongs to this group
    const { data: callerMember } = await adminClient
      .from('group_members')
      .select('user_id')
      .eq('group_id', vlog.group_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!callerMember) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: actorProfile } = await adminClient
      .from('profiles')
      .select('name')
      .eq('id', user.id)
      .maybeSingle();

    const actorName = actorProfile?.name ?? 'A friend';
    const groupData = vlog.groups as unknown as { name: string } | null;
    const groupName = groupData?.name ?? 'your group';

    let candidateUserIds: string[] = [];
    let title = groupName;
    let notifBody = '';

    if (type === 'comment_mention') {
      const text = commentBody ?? '';
      const matches = Array.from(text.matchAll(/@([a-z0-9_.]{3,20})/gi)).map(
        (m) => m[1].toLowerCase(),
      );
      const uniqueUsernames = Array.from(new Set(matches));

      if (uniqueUsernames.length === 0) {
        return new Response(JSON.stringify({ success: true, notified: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Resolve mentioned usernames within the group
      const { data: groupMembers } = await adminClient
        .from('group_members')
        .select('user_id, muted')
        .eq('group_id', vlog.group_id)
        .eq('muted', false)
        .neq('user_id', user.id);

      const unmutedIds = (groupMembers ?? []).map((m) => m.user_id as string);
      if (unmutedIds.length > 0) {
        const { data: mentionedProfiles } = await adminClient
          .from('profiles')
          .select('id, username')
          .in('id', unmutedIds)
          .in('username', uniqueUsernames);

        candidateUserIds = (mentionedProfiles ?? []).map((p) => p.id as string);
      }

      title = groupName;
      notifBody = `${actorName} mentioned you in a comment.`;
    } else {
      // video_reply or selfie_reply -> notify vlog author if not self and not muted
      if (vlog.user_id !== user.id) {
        const { data: ownerMember } = await adminClient
          .from('group_members')
          .select('muted')
          .eq('group_id', vlog.group_id)
          .eq('user_id', vlog.user_id)
          .maybeSingle();

        if (!ownerMember?.muted) {
          candidateUserIds = [vlog.user_id as string];
        }
      }

      title = groupName;
      notifBody =
        type === 'video_reply'
          ? `${actorName} sent a video reply.`
          : `${actorName} reacted with a selfie.`;
    }

    // Filter out users who blocked or are blocked by the actor
    if (candidateUserIds.length > 0) {
      const { data: blocks } = await adminClient
        .from('blocks')
        .select('blocker_id, blocked_id')
        .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);

      const blockedUserIds = new Set<string>();
      for (const b of blocks ?? []) {
        if (b.blocker_id === user.id) blockedUserIds.add(b.blocked_id);
        if (b.blocked_id === user.id) blockedUserIds.add(b.blocker_id);
      }

      candidateUserIds = candidateUserIds.filter((id) => !blockedUserIds.has(id));
    }

    const eligibleUserIds = await filterQuietHoursRecipients(
      adminClient,
      candidateUserIds,
    );

    if (eligibleUserIds.length === 0) {
      return new Response(JSON.stringify({ success: true, notified: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: tokens } = await adminClient
      .from('push_tokens')
      .select('token')
      .in('user_id', eligibleUserIds);

    const pushMessages: PushMessage[] = (tokens ?? []).map((t) => ({
      to: t.token as string,
      sound: 'default',
      title,
      body: notifBody,
      data: {
        type,
        vlogId: vlog.id,
        groupId: vlog.group_id,
        url: `/vlog/${vlog.id as string}`,
      },
    }));

    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    return new Response(
      JSON.stringify({ success: true, notified: pushMessages.length }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('notify-social error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

