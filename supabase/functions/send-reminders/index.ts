// supabase/functions/send-reminders/index.ts
// Runs every 15 minutes. Sends a reminder push notification when a waiting pick
// is within 4 hours of its deadline and the member has reminders enabled.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import { sendPushNotifications, type PushMessage } from '../_shared/push.ts';

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const reqSecret = req.headers.get('x-cron-secret');

  if (!cronSecret || reqSecret !== cronSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const now = new Date();
    const fourHoursFromNow = new Date(now.getTime() + 4 * 60 * 60 * 1000);

    // Fetch waiting picks within 4 hours of deadline that haven't been reminded yet
    const { data: waitingPicks, error: picksError } = await supabase
      .from('daily_picks')
      .select('id, group_id, user_id, deadline, groups(name)')
      .eq('status', 'waiting')
      .is('reminded_at', null)
      .gt('deadline', now.toISOString())
      .lte('deadline', fourHoursFromNow.toISOString());

    if (picksError) {
      throw new Error(`Failed to fetch picks: ${picksError.message}`);
    }

    const pushMessages: PushMessage[] = [];
    const remindedPickIds: string[] = [];
    const remindedUsers: string[] = [];

    for (const pick of waitingPicks ?? []) {
      const userId = pick.user_id as string;
      const groupId = pick.group_id as string;

      // Only send if member has reminders = true in group_members
      const { data: memberRow } = await supabase
        .from('group_members')
        .select('reminders')
        .eq('group_id', groupId)
        .eq('user_id', userId)
        .maybeSingle();

      if (!memberRow?.reminders) {
        continue;
      }

      const deadlineDate = new Date(pick.deadline as string);
      const diffMs = deadlineDate.getTime() - now.getTime();
      const hoursLeft = Math.max(1, Math.round(diffMs / (1000 * 60 * 60)));

      const groupData = pick.groups as unknown as { name: string } | null;
      const groupName = groupData?.name ?? 'your group';

      const { data: tokenRow } = await supabase
        .from('push_tokens')
        .select('token')
        .eq('user_id', userId)
        .maybeSingle();

      if (tokenRow?.token) {
        pushMessages.push({
          to: tokenRow.token as string,
          sound: 'default',
          title: "Don't forget to post.",
          body: `You have ${hoursLeft} ${hoursLeft === 1 ? 'hour' : 'hours'} left to post your day in ${groupName}.`,
          data: {
            type: 'reminder',
            groupId,
            pickId: pick.id,
            url: `/record/${groupId}`,
          },
        });
        remindedUsers.push(userId);
      }

      remindedPickIds.push(pick.id as string);
    }

    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    if (remindedPickIds.length > 0) {
      await supabase
        .from('daily_picks')
        .update({ reminded_at: now.toISOString() })
        .in('id', remindedPickIds);
    }

    return new Response(
      JSON.stringify({
        success: true,
        remindersSent: pushMessages.length,
        remindedUsers,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('send-reminders error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
