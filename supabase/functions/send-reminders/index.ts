// supabase/functions/send-reminders/index.ts
// Sends reminder push notifications to picked users who haven't posted yet.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import { sendPushNotifications, type PushMessage } from '../_shared/push.ts';

Deno.serve(async (req) => {
  // 1. Verify cron secret header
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
    const kolkataFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const todayDate = kolkataFormatter.format(now);

    // 2. Query today's picks that are still waiting and before deadline
    const { data: waitingPicks, error: picksError } = await supabase
      .from('daily_picks')
      .select('id, group_id, user_id, deadline, groups(name)')
      .eq('pick_date', todayDate)
      .eq('status', 'waiting')
      .gt('deadline', now.toISOString());

    if (picksError) {
      throw new Error(`Failed to fetch picks: ${picksError.message}`);
    }

    const pushMessages: PushMessage[] = [];
    const remindedUsers: string[] = [];

    for (const pick of waitingPicks ?? []) {
      // Calculate hours remaining until deadline
      const deadlineDate = new Date(pick.deadline);
      const diffMs = deadlineDate.getTime() - now.getTime();
      const hoursLeft = Math.max(1, Math.round(diffMs / (1000 * 60 * 60)));

      // Extract group name
      const groupData = pick.groups as unknown as { name: string } | null;
      const groupName = groupData?.name ?? 'your group';

      // Fetch user's push token
      const { data: tokenRow } = await supabase
        .from('push_tokens')
        .select('token')
        .eq('user_id', pick.user_id)
        .maybeSingle();

      if (tokenRow?.token) {
        pushMessages.push({
          to: tokenRow.token,
          sound: 'default',
          title: "Don't forget to post.",
          body: `You have ${hoursLeft} ${hoursLeft === 1 ? 'hour' : 'hours'} left to post your day in ${groupName}.`,
          data: {
            type: 'reminder',
            groupId: pick.group_id,
            pickId: pick.id,
            url: `/record/${pick.group_id}`,
          },
        });
        remindedUsers.push(pick.user_id);
      }
    }

    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    return new Response(
      JSON.stringify({
        success: true,
        date: todayDate,
        remindersSent: pushMessages.length,
        remindedUsers,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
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

