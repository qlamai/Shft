// supabase/functions/storage-lifecycle/index.ts
// Scheduled maintenance job that cleans up raw clip MP4s older than 30 days
// ONLY after vlogs.stitched_path is confirmed present in storage.
// Keeps stitched vlog.mp4, share.mp4, and cover.jpg permanently.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';

Deno.serve(async (req) => {
  const cronSecretHeader = req.headers.get('x-cron-secret');
  const expectedSecret = Deno.env.get('CRON_SECRET');
  if (!expectedSecret || cronSecretHeader !== expectedSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized: invalid or missing cron secret' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  // 1. Fetch vlogs older than 30 days with a stitched_path and not yet raw-purged
  const { data: vlogs, error: vlogErr } = await adminClient
    .from('vlogs')
    .select('id, pick_id, stitched_path, cover_path, posted_at')
    .not('stitched_path', 'is', null)
    .is('raw_purged_at', null)
    .lt('posted_at', thirtyDaysAgoIso)
    .order('posted_at', { ascending: true })
    .limit(100);

  if (vlogErr) {
    return new Response(JSON.stringify({ error: vlogErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let cleanedVlogs = 0;
  let deletedFilesCount = 0;

  for (const vlog of vlogs ?? []) {
    if (!vlog.stitched_path || !vlog.pick_id) continue;

    // 2. Confirm stitched_path is physically present in clips bucket
    try {
      const { data: signedCheck, error: checkErr } = await adminClient.storage
        .from('clips')
        .createSignedUrl(vlog.stitched_path, 60);

      if (checkErr || !signedCheck?.signedUrl) {
        console.warn(`[storage-lifecycle] Vlog ${vlog.id} stitched_path missing; skipping clip purge.`);
        continue;
      }
    } catch {
      continue;
    }

    // 3. Fetch clips associated with this vlog's pick_id
    const { data: clips } = await adminClient
      .from('clips')
      .select('id, storage_path')
      .eq('pick_id', vlog.pick_id);

    if (!clips || clips.length === 0) {
      await adminClient
        .from('vlogs')
        .update({ raw_purged_at: new Date().toISOString() })
        .eq('id', vlog.id);
      continue;
    }

    const filesToRemove: string[] = [];

    for (const c of clips) {
      // Never delete stitched master video or cover thumbnail
      if (
        c.storage_path !== vlog.stitched_path &&
        c.storage_path !== vlog.cover_path
      ) {
        filesToRemove.push(c.storage_path);

        // Also purge any companion voiceover file
        const voPath = c.storage_path.replace(/\.mp4$/i, '_vo.m4a');
        filesToRemove.push(voPath);
      }
    }

    if (filesToRemove.length > 0) {
      try {
        const { data: removed } = await adminClient.storage
          .from('clips')
          .remove(filesToRemove);

        if (removed && removed.length > 0) {
          deletedFilesCount += removed.length;
          cleanedVlogs++;
        }
      } catch (removeErr) {
        console.warn(`[storage-lifecycle] Failed to remove files for vlog ${vlog.id}:`, removeErr);
      }
    }

    await adminClient
      .from('vlogs')
      .update({ raw_purged_at: new Date().toISOString() })
      .eq('id', vlog.id);
  }

  console.log(`[storage-lifecycle] Complete: cleaned ${cleanedVlogs} vlogs, purged ${deletedFilesCount} raw clip files.`);

  return new Response(
    JSON.stringify({
      success: true,
      cleanedVlogs,
      deletedFilesCount,
      timestamp: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
});

