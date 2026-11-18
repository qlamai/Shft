import fs from 'fs';
import os from 'os';
import path from 'path';
import { supabase, VideoJob, VlogRecord, ClipRecord } from './supabase';
import { config } from './config';
import { writeAmbientWav } from './ambientAudio';
import {
  hasAudioStream,
  getVideoDuration,
  extractCover,
  normalizeClip,
  concatClips,
  createShareVideo,
  extractAudioForSpeech,
} from './ffmpeg';
import {
  generateSubtitlesVtt,
  processAutoEditJob,
  processSubtitlesJob,
  processRecapJob,
} from './ai';

/**
 * Atomically claims one queued stitch job from video_jobs.
 * Uses optimistic concurrency (update ... where id = id and status = 'queued')
 * so multiple workers will never claim or process the same job.
 */
export async function claimNextJob(): Promise<VideoJob | null> {
  // 0. Reset stalled processing jobs older than 15 minutes back to queued
  const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  await supabase
    .from('video_jobs')
    .update({
      status: 'queued',
      updated_at: new Date().toISOString(),
    })
    .eq('status', 'processing')
    .lt('updated_at', fifteenMinutesAgo);

  // 1. Fetch the oldest queued job (stitch, autoedit, subtitles, or recap)
  const { data: candidate, error: fetchErr } = await supabase
    .from('video_jobs')
    .select('*')
    .in('type', ['stitch', 'autoedit', 'subtitles', 'recap'])
    .eq('status', 'queued')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (fetchErr) {
    console.error('[Worker] Error checking for queued jobs:', fetchErr.message);
    return null;
  }

  if (!candidate) {
    return null;
  }

  // 2. Atomically claim it
  const { data: claimed, error: claimErr } = await supabase
    .from('video_jobs')
    .update({
      status: 'processing',
      updated_at: new Date().toISOString(),
    })
    .eq('id', candidate.id)
    .eq('status', 'queued')
    .select()
    .maybeSingle();

  if (claimErr) {
    console.error(`[Worker] Error claiming job ${candidate.id}:`, claimErr.message);
    return null;
  }

  if (!claimed) {
    // Another worker claimed this job in the meantime
    return null;
  }

  return claimed as VideoJob;
}

/**
 * Processes a single stitch job from start to finish
 */
export async function processJob(job: VideoJob): Promise<void> {
  const startTime = Date.now();
  console.log(`[Worker] Starting ${job.type} job ${job.id}...`);

  const tempDir = path.join(os.tmpdir(), `shft-${job.type}-${job.id}`);
  await fs.promises.mkdir(tempDir, { recursive: true });

  try {
    if (job.type !== 'stitch') {
      let outputPath = '';
      if (job.type === 'autoedit') {
        outputPath = await processAutoEditJob(job, tempDir);
      } else if (job.type === 'subtitles') {
        outputPath = await processSubtitlesJob(job, tempDir);
      } else if (job.type === 'recap') {
        outputPath = await processRecapJob(job, tempDir);
      }

      await supabase
        .from('video_jobs')
        .update({
          status: 'done',
          output_path: outputPath,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id);

      const elapsed = Math.round((Date.now() - startTime) / 1000);
      console.log(`[Worker] Completed ${job.type} job ${job.id} in ${elapsed}s.`);
      return;
    }

    // 1. Fetch vlog details
    const { data: vlog, error: vlogErr } = await supabase
      .from('vlogs')
      .select('*')
      .eq('id', job.vlog_id)
      .single();

    if (vlogErr || !vlog) {
      throw new Error(`Vlog ${job.vlog_id} not found: ${vlogErr?.message}`);
    }

    const vlogRecord = vlog as VlogRecord;
    const groupId = vlogRecord.group_id;
    const pickId = vlogRecord.pick_id;

    // 2. Fetch clips ordered by position
    const { data: clips, error: clipsErr } = await supabase
      .from('clips')
      .select('*')
      .eq('pick_id', pickId)
      .order('position', { ascending: true });

    if (clipsErr || !clips || clips.length === 0) {
      throw new Error(`No clips found for pick ${pickId}: ${clipsErr?.message}`);
    }

    const clipRecords = clips as ClipRecord[];
    console.log(`[Worker] Found ${clipRecords.length} clips to stitch for vlog ${vlogRecord.id}.`);

    // 3. Download clips to temp directory
    const downloadedClips: string[] = [];
    for (let i = 0; i < clipRecords.length; i++) {
      const clip = clipRecords[i];
      const localPath = path.join(tempDir, `input_${i}.mp4`);
      console.log(`[Worker] Downloading clip ${i + 1}/${clipRecords.length} (${clip.storage_path})...`);

      const { data: blob, error: dlErr } = await supabase.storage
        .from('clips')
        .download(clip.storage_path);

      if (dlErr || !blob) {
        throw new Error(`Failed to download clip ${clip.storage_path}: ${dlErr?.message}`);
      }

      const buffer = Buffer.from(await blob.arrayBuffer());
      await fs.promises.writeFile(localPath, buffer);
      downloadedClips.push(localPath);
    }

    // 4. Extract cover.jpg from best-lit frame of the first clip
    const coverPath = path.join(tempDir, 'cover.jpg');
    console.log('[Worker] Extracting best-lit cover frame from first clip...');
    await extractCover(downloadedClips[0], coverPath);

    // Check if author or group has shft+ (for 1080p HD stitching)
    let isHd = false;
    try {
      const { data: sub } = await supabase
        .from('subscriptions')
        .select('plan, expires_at')
        .eq('user_id', vlogRecord.user_id)
        .maybeSingle();

      const isUserPlus =
        sub?.plan === 'plus' &&
        (!sub.expires_at || new Date(sub.expires_at) > new Date());

      const { data: grp } = await supabase
        .from('groups')
        .select('boosted_by')
        .eq('id', groupId)
        .maybeSingle();

      const isGroupBoosted = Boolean(grp?.boosted_by);
      isHd = isUserPlus || isGroupBoosted;
    } catch {
      isHd = false;
    }

    console.log(`[Worker] Stitching tier: ${isHd ? '1080p HD (shft+)' : '720p (Free)'}`);

    // 5. Normalize all clips (scale, pad, 30fps, burn overlays, mix audio)
    const normalizedClips: string[] = [];
    for (let i = 0; i < downloadedClips.length; i++) {
      const clip = clipRecords[i];
      const inPath = downloadedClips[i];
      const normPath = path.join(tempDir, `norm_${i}.mp4`);
      const hasAudio = await hasAudioStream(inPath);

      // Download voiceover audio if present
      let localVoPath: string | null = null;
      if (clip.overlays?.voiceoverPath) {
        try {
          const voLocalFile = path.join(tempDir, `vo_${i}.m4a`);
          const { data: voBlob, error: voErr } = await supabase.storage
            .from('clips')
            .download(clip.overlays.voiceoverPath);

          if (!voErr && voBlob) {
            const voBuf = Buffer.from(await voBlob.arrayBuffer());
            await fs.promises.writeFile(voLocalFile, voBuf);
            localVoPath = voLocalFile;
          }
        } catch (voErr) {
          console.warn(`[Worker] Could not download voiceover for clip ${i}:`, voErr);
        }
      }

      // Download music track if present, or synthesize ambient fallback if not uploaded yet
      let localMusicPath: string | null = null;
      if (clip.music_track_id) {
        try {
          const { data: track } = await supabase
            .from('music_tracks')
            .select('storage_path')
            .eq('id', clip.music_track_id)
            .maybeSingle();

          const storagePath = track?.storage_path ?? `music/${clip.music_track_id.replace(/^track_/, '')}.mp3`;
          const musicLocalFile = path.join(tempDir, `music_${i}.mp3`);
          const { data: mBlob, error: mErr } = await supabase.storage
            .from('clips')
            .download(storagePath);

          if (!mErr && mBlob) {
            const mBuf = Buffer.from(await mBlob.arrayBuffer());
            await fs.promises.writeFile(musicLocalFile, mBuf);
            localMusicPath = musicLocalFile;
          }
        } catch (mErr) {
          console.warn(`[Worker] Could not download music for clip ${i}, using procedural ambient track:`, mErr);
        }

        if (!localMusicPath) {
          const musicWavFile = path.join(tempDir, `music_${i}.wav`);
          await writeAmbientWav(clip.music_track_id, musicWavFile);
          localMusicPath = musicWavFile;
        }
      }

      console.log(
        `[Worker] Normalizing clip ${i + 1}/${downloadedClips.length} (hasAudio: ${hasAudio}, filter: ${clip.overlays?.filter || 'natural'}, items: ${clip.overlays?.items?.length || 0}, vo: ${Boolean(localVoPath)}, music: ${Boolean(localMusicPath)})...`
      );

      const useTrim = Boolean(vlogRecord.use_magic_cut);
      await normalizeClip({
        inputPath: inPath,
        outputPath: normPath,
        hasAudio,
        overlays: clip.overlays,
        voiceoverAudioPath: localVoPath,
        musicAudioPath: localMusicPath,
        musicStartSec: clip.overlays?.musicStartSec,
        musicVolume: clip.overlays?.musicVolume,
        originalVolume: clip.overlays?.originalVolume,
        trimStartSec: useTrim ? clip.trim_start_sec : null,
        trimEndSec: useTrim ? clip.trim_end_sec : null,
        isHd,
      });

      normalizedClips.push(normPath);
    }

    // 6. Concatenate clips into vlog.mp4
    const vlogOutPath = path.join(tempDir, 'vlog.mp4');
    console.log('[Worker] Stitching vlog.mp4...');
    await concatClips(normalizedClips, vlogOutPath, tempDir);

    // 7. Calculate total duration
    const durationSec = await getVideoDuration(vlogOutPath);
    console.log(`[Worker] Total vlog duration: ${durationSec} seconds.`);

    // 7b. Generate WebVTT subtitles if group has AI features enabled and not already present
    let localVttPath: string | null = null;
    let remoteVttPath: string | null = vlogRecord.subtitles_path ?? null;
    let vttText: string | null = vlogRecord.subtitles_vtt ?? null;

    const { data: grpRow } = await supabase
      .from('groups')
      .select('ai_features_enabled')
      .eq('id', groupId)
      .maybeSingle();

    if (grpRow?.ai_features_enabled !== false) {
      try {
        if (!vttText && !remoteVttPath) {
          const speechMp3 = path.join(tempDir, 'speech.mp3');
          const hasSpeechAudio = await extractAudioForSpeech(vlogOutPath, speechMp3);
          vttText = await generateSubtitlesVtt(
            hasSpeechAudio ? speechMp3 : null,
            clipRecords,
            vlogRecord.caption
          );
        }
        if (vttText) {
          localVttPath = path.join(tempDir, 'subtitles.vtt');
          await fs.promises.writeFile(localVttPath, vttText, 'utf8');
          if (!remoteVttPath) {
            remoteVttPath = `${groupId}/${pickId}/subtitles.vtt`;
            await supabase.storage
              .from('clips')
              .upload(remoteVttPath, Buffer.from(vttText, 'utf8'), {
                contentType: 'text/vtt',
                upsert: true,
              });
          }
        } else if (remoteVttPath) {
          try {
            const { data: subBlob } = await supabase.storage
              .from('clips')
              .download(remoteVttPath);
            if (subBlob) {
              localVttPath = path.join(tempDir, 'subtitles.vtt');
              const buf = Buffer.from(await subBlob.arrayBuffer());
              await fs.promises.writeFile(localVttPath, buf);
            }
          } catch (dlSubErr) {
            console.warn('[Worker] Could not download existing subtitles for share video:', dlSubErr);
          }
        }
      } catch (subErr) {
        console.warn('[Worker] Subtitle generation skipped:', subErr);
      }
    }

    // 8. Generate share.mp4 version (video + watermark + burned subtitles + 1.5s end card)
    const shareOutPath = path.join(tempDir, 'share.mp4');
    const watermarkFile = path.join(config.assetsDir, 'watermark.png');
    const endcardFile = path.join(config.assetsDir, 'endcard.png');

    if (!fs.existsSync(watermarkFile) || !fs.existsSync(endcardFile)) {
      throw new Error(`Missing asset files: watermark.png or endcard.png in ${config.assetsDir}`);
    }

    console.log('[Worker] Generating share.mp4 with watermark and end card...');
    await createShareVideo(vlogOutPath, watermarkFile, endcardFile, shareOutPath, tempDir, localVttPath, isHd);

    // 9. Upload artifacts to Supabase Storage:
    // Destination paths in clips bucket:
    // clips/{groupId}/{pickId}/vlog.mp4
    // clips/{groupId}/{pickId}/share.mp4
    // clips/{groupId}/{pickId}/cover.jpg
    const remoteVlogPath = `${groupId}/${pickId}/vlog.mp4`;
    const remoteSharePath = `${groupId}/${pickId}/share.mp4`;
    const remoteCoverPath = `${groupId}/${pickId}/cover.jpg`;

    console.log(`[Worker] Uploading artifacts to bucket 'clips': ${remoteVlogPath}...`);
    const vlogBuffer = await fs.promises.readFile(vlogOutPath);
    const { error: upVlogErr } = await supabase.storage
      .from('clips')
      .upload(remoteVlogPath, vlogBuffer, {
        contentType: 'video/mp4',
        upsert: true,
      });
    if (upVlogErr) throw new Error(`Failed to upload vlog.mp4: ${upVlogErr.message}`);

    console.log(`[Worker] Uploading ${remoteSharePath}...`);
    const shareBuffer = await fs.promises.readFile(shareOutPath);
    const { error: upShareErr } = await supabase.storage
      .from('clips')
      .upload(remoteSharePath, shareBuffer, {
        contentType: 'video/mp4',
        upsert: true,
      });
    if (upShareErr) throw new Error(`Failed to upload share.mp4: ${upShareErr.message}`);

    console.log(`[Worker] Uploading ${remoteCoverPath}...`);
    const coverBuffer = await fs.promises.readFile(coverPath);
    const { error: upCoverErr } = await supabase.storage
      .from('clips')
      .upload(remoteCoverPath, coverBuffer, {
        contentType: 'image/jpeg',
        upsert: true,
      });
    if (upCoverErr) throw new Error(`Failed to upload cover.jpg: ${upCoverErr.message}`);

    // 10. Update vlogs table (stitched_path, cover_path, duration_sec)
    console.log('[Worker] Updating vlogs table...');
    const { error: updateVlogErr } = await supabase
      .from('vlogs')
      .update({
        stitched_path: remoteVlogPath,
        cover_path: remoteCoverPath,
        duration_sec: durationSec,
        ...(remoteVttPath ? { subtitles_path: remoteVttPath } : {}),
        ...(vttText ? { subtitles_vtt: vttText } : {}),
      })
      .eq('id', vlogRecord.id);

    if (updateVlogErr) {
      throw new Error(`Failed to update vlog row: ${updateVlogErr.message}`);
    }

    // 11. Mark video_jobs status as 'done'
    const { error: doneErr } = await supabase
      .from('video_jobs')
      .update({
        status: 'done',
        output_path: remoteVlogPath,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    if (doneErr) {
      console.warn(`[Worker] Warning: Failed to mark job as done: ${doneErr.message}`);
    }

    const elapsed = Math.round((Date.now() - startTime) / 1000);
    console.log(`[Worker] Successfully completed job ${job.id} in ${elapsed}s.`);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[Worker] Job ${job.id} failed:`, errorMsg);

    // Mark job as failed with error description
    try {
      await supabase
        .from('video_jobs')
        .update({
          status: 'failed',
          error: errorMsg,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id);
    } catch (dbErr) {
      console.error('[Worker] Failed to write error status to DB:', dbErr);
    }
  } finally {
    // Clean up temporary files
    try {
      await fs.promises.rm(tempDir, { recursive: true, force: true });
      console.log(`[Worker] Cleaned up temporary directory: ${tempDir}`);
    } catch (cleanErr) {
      console.warn(`[Worker] Could not remove temp dir ${tempDir}:`, cleanErr);
    }
  }
}
