// supabase/functions/daily-pick/index.ts
// Runs every 15 minutes. For each group, checks local date & hour in group.timezone
// and picks one member when local hour >= group.pick_hour and no pick exists today.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import {
  sendPushNotifications,
  filterQuietHoursRecipients,
  type PushMessage,
} from '../_shared/push.ts';

function getLocalParts(
  date: Date,
  tz: string,
): { dateStr: string; year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const year = parseInt(map.year, 10);
  const month = parseInt(map.month, 10);
  const day = parseInt(map.day, 10);
  const hour = parseInt(map.hour, 10) % 24;
  const minute = parseInt(map.minute, 10);
  const second = parseInt(map.second, 10);

  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    year,
    month,
    day,
    hour,
    minute,
    second,
  };
}

/**
 * Convert local wall-clock date + deadline_hour (24 -> 23:59:59) in `tz`
 * to a UTC ISO-8601 string accurately across DST and half-hour offsets.
 */
function buildDeadlineISO(localDateStr: string, deadlineHour: number, tz: string): string {
  const [y, m, d] = localDateStr.split('-').map((n) => parseInt(n, 10));
  const targetH = deadlineHour === 24 ? 23 : deadlineHour;
  const targetMin = deadlineHour === 24 ? 59 : 0;
  const targetSec = deadlineHour === 24 ? 59 : 0;

  const targetAsUtc = Date.UTC(y, m - 1, d, targetH, targetMin, targetSec);
  let guess = new Date(targetAsUtc);

  for (let i = 0; i < 2; i++) {
    const p = getLocalParts(guess, tz);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diffMs = targetAsUtc - localAsUtc;
    if (diffMs === 0) break;
    guess = new Date(guess.getTime() + diffMs);
  }

  return guess.toISOString();
}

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

  const now = new Date();

  try {
    // 1. Close any expired waiting picks cleanly via close_day()
    await supabase.rpc('close_day');

    // 2. Fetch all groups with their habit settings
    const { data: groups, error: groupsError } = await supabase
      .from('groups')
      .select('id, name, timezone, pick_hour, deadline_hour, pick_mode, host_prompted_date');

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
      const tz = (group.timezone as string | null) || 'Asia/Kolkata';
      const pickHour = (group.pick_hour as number | null) ?? 9;
      const deadlineHour = (group.deadline_hour as number | null) ?? 24;
      const pickMode = (group.pick_mode as string | null) ?? 'fair';

      let localNow;
      try {
        localNow = getLocalParts(now, tz);
      } catch {
        localNow = getLocalParts(now, 'Asia/Kolkata');
      }

      const todayDate = localNow.dateStr;

      // Pick only when group's local hour has reached pick_hour
      if (localNow.hour < pickHour) {
        continue;
      }

      // Skip creating a pick if today's deadline has already passed
      if (new Date(buildDeadlineISO(todayDate, deadlineHour, tz)).getTime() <= now.getTime()) {
        continue;
      }

      // Skip if a pick already exists for this group's local date
      const { data: existingPick } = await supabase
        .from('daily_picks')
        .select('id')
        .eq('group_id', group.id)
        .eq('pick_date', todayDate)
        .maybeSingle();

      if (existingPick) {
        continue;
      }

      // Fetch all members with mute flag & role
      const { data: members, error: membersError } = await supabase
        .from('group_members')
        .select('user_id, role, muted')
        .eq('group_id', group.id);

      if (membersError || !members || members.length === 0) {
        continue;
      }

      // Host-picks mode: notify owner once per local date instead of auto-picking
      if (pickMode === 'host') {
        if (group.host_prompted_date === todayDate) {
          continue;
        }

        const owner = members.find((m) => m.role === 'owner');
        if (owner) {
          const { data: ownerToken } = await supabase
            .from('push_tokens')
            .select('token')
            .eq('user_id', owner.user_id)
            .maybeSingle();

          if (ownerToken?.token) {
            pushMessages.push({
              to: ownerToken.token as string,
              sound: 'default',
              title: group.name as string,
              body: `Choose who films today in ${group.name as string}.`,
              data: {
                type: 'host_pick',
                groupId: group.id,
                url: `/group/${group.id as string}`,
              },
            });
          }

          await supabase
            .from('groups')
            .update({ host_prompted_date: todayDate })
            .eq('id', group.id);
        }
        continue;
      }

      // Choose member according to pick_mode
      let chosenUserId: string;

      if (pickMode === 'random') {
        const rand = Math.floor(Math.random() * members.length);
        chosenUserId = members[rand].user_id as string;
      } else {
        // 'fair': least recently picked member (never-picked first)
        const { data: pastPicks } = await supabase
          .from('daily_picks')
          .select('user_id, pick_date')
          .eq('group_id', group.id)
          .order('pick_date', { ascending: false });

        const lastPickedMap = new Map<string, string>();
        for (const p of pastPicks ?? []) {
          if (!lastPickedMap.has(p.user_id as string)) {
            lastPickedMap.set(p.user_id as string, p.pick_date as string);
          }
        }

        const neverPicked = members.filter(
          (m) => !lastPickedMap.has(m.user_id as string),
        );

        if (neverPicked.length > 0) {
          const rand = Math.floor(Math.random() * neverPicked.length);
          chosenUserId = neverPicked[rand].user_id as string;
        } else {
          let oldestDate = '9999-99-99';
          for (const m of members) {
            const d = lastPickedMap.get(m.user_id as string) ?? '';
            if (d < oldestDate) oldestDate = d;
          }
          const candidates = members.filter(
            (m) => lastPickedMap.get(m.user_id as string) === oldestDate,
          );
          const rand = Math.floor(Math.random() * candidates.length);
          chosenUserId = candidates[rand].user_id as string;
        }
      }

      const deadline = buildDeadlineISO(todayDate, deadlineHour, tz);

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
          `Failed to create pick for group ${group.id as string}:`,
          insertError?.message,
        );
        continue;
      }

      createdPicks.push({
        pick_id: newPick.id as string,
        group_id: group.id as string,
        group_name: group.name as string,
        user_id: chosenUserId,
        status: newPick.status as string,
      });

      // Picked person ALWAYS receives "Today, it's you." (even if group is muted)
      const { data: pickedTokenRow } = await supabase
        .from('push_tokens')
        .select('token')
        .eq('user_id', chosenUserId)
        .maybeSingle();

      if (pickedTokenRow?.token) {
        pushMessages.push({
          to: pickedTokenRow.token as string,
          sound: 'default',
          title: 'Today, it’s you.',
          body: `It’s your turn to film your day for ${group.name as string}.`,
          data: {
            type: 'daily_pick',
            groupId: group.id,
            pickId: newPick.id,
            url: `/reveal/${newPick.id as string}`,
          },
        });
      }

      // Other group members receive "Today, {Name} is filming their day." ONLY if not muted
      const { data: pickedProfile } = await supabase
        .from('profiles')
        .select('name')
        .eq('id', chosenUserId)
        .maybeSingle();
      const pickedName = (pickedProfile?.name as string | null) ?? 'A friend';

      const unmutedOtherIds = await filterQuietHoursRecipients(
        supabase,
        members
          .filter((m) => m.user_id !== chosenUserId && !m.muted)
          .map((m) => m.user_id as string),
      );

      if (unmutedOtherIds.length > 0) {
        const { data: otherTokens } = await supabase
          .from('push_tokens')
          .select('token')
          .in('user_id', unmutedOtherIds);

        for (const t of otherTokens ?? []) {
          pushMessages.push({
            to: t.token as string,
            sound: 'default',
            title: group.name as string,
            body: `Today, ${pickedName} is filming their day.`,
            data: {
              type: 'group_pick',
              groupId: group.id,
              pickId: newPick.id,
              url: `/group/${group.id as string}`,
            },
          });
        }
      }
    }

    if (pushMessages.length > 0) {
      await sendPushNotifications(pushMessages);
    }

    return new Response(
      JSON.stringify({
        success: true,
        groupsProcessed: groups?.length ?? 0,
        picksCreated: createdPicks.length,
        picks: createdPicks,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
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
