// supabase/functions/weekly-recap/index.ts
// Runs every Sunday at 8:00 PM IST via pg_cron. Computes 7-day group stats,
// records a group_recaps row, queues a 'recap' video_job, and notifies members.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import {
  sendPushNotifications,
  filterQuietHoursRecipients,
  type PushMessage,
} from '../_shared/push.ts';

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
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const sinceIso = sevenDaysAgo.toISOString();

    const { data: groups, error: groupsErr } = await supabase
      .from('groups')
      .select('id, name, timezone, ai_features_enabled');

    if (groupsErr) {
      throw new Error(`Failed to fetch groups: ${groupsErr.message}`);
    }

    const pushMessages: PushMessage[] = [];
    let recapsCreated = 0;

    for (const group of groups ?? []) {
      if (group.ai_features_enabled === false) continue;

      const tz = (group.timezone as string | null) || 'Asia/Kolkata';

      const { data: vlogs } = await supabase
        .from('vlogs')
        .select('id, pick_id, user_id, posted_at')
        .eq('group_id', group.id)
        .gte('posted_at', sinceIso)
        .order('posted_at', { ascending: false });

      if (!vlogs || vlogs.length === 0) continue;

      const pickIds = vlogs.map((v) => v.pick_id as string);
      const vlogIds = vlogs.map((v) => v.id as string);

      const [{ count: momentsCount }, { count: reactionsCount }, { data: views }] =
        await Promise.all([
          supabase
            .from('clips')
            .select('id', { count: 'exact', head: true })
            .in('pick_id', pickIds),
          supabase
            .from('reactions')
            .select('vlog_id', { count: 'exact', head: true })
            .in('vlog_id', vlogIds),
          supabase
            .from('vlog_views')
            .select('vlog_id')
            .in('vlog_id', vlogIds),
        ]);

      // Determine most-watched vlog of the week
      const viewCounts = new Map<string, number>();
      for (const vw of views ?? []) {
        const vid = vw.vlog_id as string;
        viewCounts.set(vid, (viewCounts.get(vid) ?? 0) + 1);
      }

      let topVlog = vlogs[0];
      let topCount = -1;
      for (const v of vlogs) {
        const count = viewCounts.get(v.id as string) ?? 0;
        if (count > topCount) {
          topCount = count;
          topVlog = v;
        }
      }

      const { data: topAuthor } = await supabase
        .from('profiles')
        .select('name')
        .eq('id', topVlog.user_id)
        .maybeSingle();

      const weekday = new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        timeZone: tz,
      }).format(new Date(topVlog.posted_at as string));
      const authorFirst = ((topAuthor?.name as string | null) ?? 'Friend').split(' ')[0];
      const mostWatchedLabel = `${authorFirst}’s ${weekday}`;

      const periodLabel = `Week of ${new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: tz,
      }).format(sevenDaysAgo)}`;

      const { data: recapRow } = await supabase
        .from('group_recaps')
        .insert({
          group_id: group.id,
          kind: 'weekly',
          period_label: periodLabel,
          days_filmed: vlogs.length,
          total_days: 7,
          moments_count: momentsCount ?? 0,
          reactions_count: reactionsCount ?? 0,
          most_watched_vlog_id: topVlog.id,
          most_watched_label: mostWatchedLabel,
        })
        .select('id')
        .single();

      if (recapRow) {
        recapsCreated += 1;
        await supabase.from('video_jobs').insert({
          group_id: group.id,
          vlog_id: topVlog.id,
          type: 'recap',
          status: 'queued',
        });
      }

      // Notify non-muted members respecting quiet hours
      const { data: members } = await supabase
        .from('group_members')
        .select('user_id, muted')
        .eq('group_id', group.id)
        .eq('muted', false);

      const eligibleIds = await filterQuietHoursRecipients(
        supabase,
        (members ?? []).map((m) => m.user_id as string),
      );

      if (eligibleIds.length > 0) {
        const { data: tokens } = await supabase
          .from('push_tokens')
          .select('token')
          .in('user_id', eligibleIds);

        for (const t of tokens ?? []) {
          pushMessages.push({
            to: t.token as string,
            sound: 'default',
            title: group.name as string,
            body: 'Your week in 60 seconds is ready.',
            data: {
              type: 'weekly_recap',
              groupId: group.id,
              url: `/recap/${group.id as string}`,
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
        recapsCreated,
        notificationsSent: pushMessages.length,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('weekly-recap error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

