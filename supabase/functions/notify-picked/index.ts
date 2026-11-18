// supabase/functions/notify-picked/index.ts
// Called by the app when skip_turn or host_pick assigns a turn to a user.
// Sends "Today, it's you." or "{PasserName} passed their turn to you in {GroupName}."

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import {
  sendPushNotifications,
  filterQuietHoursRecipients,
  type PushMessage,
} from '../_shared/push.ts';

interface NotifyPickedRequest {
  pickId?: string;
  passerUserId?: string;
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
    const body = (await req.json()) as NotifyPickedRequest;
    const { pickId, passerUserId } = body;

    if (!pickId) {
      return new Response(JSON.stringify({ error: 'pickId is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: pick, error: pickError } = await adminClient
      .from('daily_picks')
      .select('id, user_id, group_id, groups(name)')
      .eq('id', pickId)
      .single();

    if (pickError || !pick) {
      return new Response(JSON.stringify({ error: 'Pick not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Verify caller belongs to this group
    const { data: callerMember } = await adminClient
      .from('group_members')
      .select('user_id')
      .eq('group_id', pick.group_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!callerMember) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const groupData = pick.groups as unknown as { name: string } | null;
    const groupName = groupData?.name ?? 'your group';

    let notifBody = `It’s your turn to film your day for ${groupName}.`;

    if (passerUserId) {
      const { data: passer } = await adminClient
        .from('profiles')
        .select('name')
        .eq('id', passerUserId)
        .maybeSingle();
      const passerName = passer?.name ?? 'Someone';
      notifBody = `${passerName} passed their turn to you in ${groupName}.`;
    }

    // Query blocks involving the actor
    const { data: blocks } = await adminClient
      .from('blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);

    const blockedUserIds = new Set<string>();
    for (const b of blocks ?? []) {
      if (b.blocker_id === user.id) blockedUserIds.add(b.blocked_id);
      if (b.blocked_id === user.id) blockedUserIds.add(b.blocker_id);
    }

    const pushMessages: PushMessage[] = [];

    // Notify the newly picked person (if not blocked with caller)
    if (!blockedUserIds.has(pick.user_id)) {
      const { data: pickedToken } = await adminClient
        .from('push_tokens')
        .select('token')
        .eq('user_id', pick.user_id)
        .maybeSingle();

      if (pickedToken?.token) {
        pushMessages.push({
          to: pickedToken.token,
          sound: 'default',
          title: 'Today, it’s you.',
          body: notifBody,
          data: {
            type: 'daily_pick',
            groupId: pick.group_id,
            pickId: pick.id,
            url: `/reveal/${pick.id}`,
          },
        });
      }
    }

    // Also notify non-muted group members who is filming today
    const { data: pickedProfile } = await adminClient
      .from('profiles')
      .select('name')
      .eq('id', pick.user_id)
      .maybeSingle();
    const pickedName = pickedProfile?.name ?? 'Someone';

    const { data: members } = await adminClient
      .from('group_members')
      .select('user_id, muted')
      .eq('group_id', pick.group_id)
      .eq('muted', false)
      .neq('user_id', pick.user_id);

    const otherIds = (members ?? [])
      .map((m) => m.user_id as string)
      .filter((id) => id !== passerUserId && !blockedUserIds.has(id));

    if (otherIds.length > 0) {
      const eligibleOtherIds = await filterQuietHoursRecipients(adminClient, otherIds);
      if (eligibleOtherIds.length > 0) {
        const { data: otherTokens } = await adminClient
          .from('push_tokens')
          .select('token')
          .in('user_id', eligibleOtherIds);

        for (const t of otherTokens ?? []) {
          pushMessages.push({
            to: t.token as string,
            sound: 'default',
            title: groupName,
            body: `Today, ${pickedName} is filming their day.`,
            data: {
              type: 'group_pick',
              groupId: pick.group_id,
              pickId: pick.id,
              url: `/group/${pick.group_id}`,
            },
          });
        }
      }
    }

    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    return new Response(
      JSON.stringify({ success: true, notified: pushMessages.length }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('notify-picked error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

