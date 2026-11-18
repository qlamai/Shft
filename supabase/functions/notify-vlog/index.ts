// supabase/functions/notify-vlog/index.ts
// Notifies group members when someone posts their day.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import {
  sendPushNotifications,
  filterQuietHoursRecipients,
  type PushMessage,
} from '../_shared/push.ts';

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

  // 1. Authenticate user from JWT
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
    const { vlog_id } = await req.json();
    if (!vlog_id) {
      return new Response(JSON.stringify({ error: 'vlog_id is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 2. Admin client to read group and members securely
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch the vlog
    const { data: vlog, error: vlogError } = await adminClient
      .from('vlogs')
      .select('id, group_id, user_id')
      .eq('id', vlog_id)
      .single();

    if (vlogError || !vlog) {
      return new Response(JSON.stringify({ error: 'Vlog not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Ensure the caller is the author of the vlog
    if (vlog.user_id !== user.id) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Fetch author profile
    const { data: authorProfile } = await adminClient
      .from('profiles')
      .select('name')
      .eq('id', user.id)
      .single();

    // Fetch group details
    const { data: group } = await adminClient
      .from('groups')
      .select('name')
      .eq('id', vlog.group_id)
      .single();

    const authorName = authorProfile?.name ?? 'A friend';
    const groupName = group?.name ?? 'your group';

    // Fetch other non-muted members in the group (excluding the author)
    const { data: members, error: membersError } = await adminClient
      .from('group_members')
      .select('user_id, muted')
      .eq('group_id', vlog.group_id)
      .neq('user_id', user.id);

    const activeMemberIds = (members ?? [])
      .filter((m) => !m.muted)
      .map((m) => m.user_id as string);

    // Query blocks involving author
    const { data: blocks } = await adminClient
      .from('blocks')
      .select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);

    const blockedUserIds = new Set<string>();
    for (const b of blocks ?? []) {
      if (b.blocker_id === user.id) blockedUserIds.add(b.blocked_id);
      if (b.blocked_id === user.id) blockedUserIds.add(b.blocker_id);
    }

    const unblockedMemberIds = activeMemberIds.filter((id) => !blockedUserIds.has(id));
    const memberIds = await filterQuietHoursRecipients(adminClient, unblockedMemberIds);

    if (membersError || memberIds.length === 0) {
      return new Response(
        JSON.stringify({ success: true, recipients: 0, message: 'No eligible members' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    // Fetch push tokens for all recipients
    const { data: tokens } = await adminClient
      .from('push_tokens')
      .select('token')
      .in('user_id', memberIds);

    const pushMessages: PushMessage[] = (tokens ?? []).map((t) => ({
      to: t.token,
      sound: 'default',
      title: `${authorName} posted.`,
      body: `Watch ${authorName}’s day in ${groupName}.`,
      data: {
        type: 'vlog_posted',
        vlogId: vlog.id,
        groupId: vlog.group_id,
        url: `/vlog/${vlog.id}`,
      },
    }));

    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    return new Response(
      JSON.stringify({
        success: true,
        recipients: pushMessages.length,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('notify-vlog error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

