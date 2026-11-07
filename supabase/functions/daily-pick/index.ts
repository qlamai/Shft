// supabase/functions/daily-pick/index.ts
// Picks one member per group daily at 9:00 AM IST.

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
    // 2. Mark any past picks still waiting past their deadline as 'missed'
    await supabase
      .from('daily_picks')
      .update({ status: 'missed' })
      .eq('status', 'waiting')
      .lt('deadline', new Date().toISOString());

    // 3. Compute today's date in Asia/Kolkata timezone (YYYY-MM-DD)
    const now = new Date();
    const kolkataFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const todayDate = kolkataFormatter.format(now); // e.g. "2026-11-07"
    const deadline = `${todayDate}T23:59:59+05:30`;

    // 4. Fetch all groups
    const { data: groups, error: groupsError } = await supabase
      .from('groups')
      .select('id, name');

    if (groupsError) {
      throw new Error(`Failed to fetch groups: ${groupsError.message}`);
    }

    const createdPicks: Array<{
      pick_id: string;
      group_id: string;
      group_name: string;
      user_id: string;
      status: string;
    }> = [];

    const pushMessages: PushMessage[] = [];

    for (const group of groups ?? []) {
      // Check if a pick already exists for this group today
      const { data: existingPick } = await supabase
        .from('daily_picks')
        .select('id, user_id, status')
        .eq('group_id', group.id)
        .eq('pick_date', todayDate)
        .maybeSingle();

      if (existingPick) {
        // Pick already exists for today
        continue;
      }

      // Fetch all group members
      const { data: members, error: membersError } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', group.id);

      if (membersError || !members || members.length === 0) {
        continue;
      }

      // Round-robin selection:
      // Find the date each member was last picked in this group
      const { data: pastPicks } = await supabase
        .from('daily_picks')
        .select('user_id, pick_date')
        .eq('group_id', group.id)
        .order('pick_date', { ascending: false });

      const lastPickedMap = new Map<string, string>();
      for (const p of pastPicks ?? []) {
        if (!lastPickedMap.has(p.user_id)) {
          lastPickedMap.set(p.user_id, p.pick_date);
        }
      }

      // Group members who have NEVER been picked in this group come first
      const neverPicked = members.filter((m) => !lastPickedMap.has(m.user_id));

      let chosenUserId: string;

      if (neverPicked.length > 0) {
        // Pick randomly among never picked
        const rand = Math.floor(Math.random() * neverPicked.length);
        chosenUserId = neverPicked[rand].user_id;
      } else {
        // Find the oldest pick_date among members
        let oldestDate = '9999-99-99';
        for (const m of members) {
          const d = lastPickedMap.get(m.user_id) ?? '';
          if (d < oldestDate) oldestDate = d;
        }

        const candidates = members.filter(
          (m) => lastPickedMap.get(m.user_id) === oldestDate,
        );
        const rand = Math.floor(Math.random() * candidates.length);
        chosenUserId = candidates[rand].user_id;
      }

      // Insert new daily pick
      const { data: newPick, error: insertError } = await supabase
        .from('daily_picks')
        .insert({
          group_id: group.id,
          user_id: chosenUserId,
          pick_date: todayDate,
          deadline,
          status: 'waiting',
        })
        .select()
        .single();

      if (insertError || !newPick) {
        console.error(
          `Failed to create pick for group ${group.id}:`,
          insertError?.message,
        );
        continue;
      }

      createdPicks.push({
        pick_id: newPick.id,
        group_id: group.id,
        group_name: group.name,
        user_id: chosenUserId,
        status: newPick.status,
      });

      // Fetch user's push token
      const { data: tokenRow } = await supabase
        .from('push_tokens')
        .select('token')
        .eq('user_id', chosenUserId)
        .maybeSingle();

      if (tokenRow?.token) {
        pushMessages.push({
          to: tokenRow.token,
          sound: 'default',
          title: 'Today, it’s you.',
          body: `It’s your turn to film your day for ${group.name}.`,
          data: {
            type: 'daily_pick',
            groupId: group.id,
            pickId: newPick.id,
            url: `/reveal/${newPick.id}`,
          },
        });
      }
    }

    // Send push notifications to picked users
    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    return new Response(
      JSON.stringify({
        success: true,
        date: todayDate,
        groupsProcessed: groups?.length ?? 0,
        picksCreated: createdPicks.length,
        picks: createdPicks,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('daily-pick error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

