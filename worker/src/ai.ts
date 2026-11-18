import fs from 'fs';
import path from 'path';
import { config } from './config';
import { supabase, VideoJob, VlogRecord, ClipRecord } from './supabase';
import {
  hasAudioStream,
  getVideoDuration,
  normalizeClip,
  concatClips,
  extractAudioForSpeech,
  detectSmartHighlightWindow,
} from './ffmpeg';

function formatVttTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rem = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}

/**
 * Picks a 3–6 second highlight window { startSec, endSec } for a clip.
 * Uses Gemini 2.5 Flash if GEMINI_API_KEY is set, otherwise FFmpeg scene/audio detection.
 */
export async function selectMagicCutWindow(
  clipPath: string,
  durationSec: number
): Promise<{ startSec: number; endSec: number }> {
  const baseline = await detectSmartHighlightWindow(clipPath, durationSec);
  const dur = durationSec > 0 ? durationSec : await getVideoDuration(clipPath);
  if (!config.geminiApiKey || dur <= 4.5) {
    return baseline;
  }

  try {
    const stat = await fs.promises.stat(clipPath);
    if (stat.size > 15 * 1024 * 1024) {
      return baseline;
    }

    const base64Video = (await fs.promises.readFile(clipPath)).toString('base64');
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: 'video/mp4',
                  data: base64Video,
                },
              },
              {
                text: `Pick the single most engaging 3 to 6 second continuous highlight window in this ${dur.toFixed(1)}s clip. Reply ONLY with valid JSON: {"startSec": number, "endSec": number}.`,
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) return baseline;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(raw) as { startSec?: number; endSec?: number };
    if (
      typeof parsed.startSec === 'number' &&
      typeof parsed.endSec === 'number' &&
      parsed.endSec > parsed.startSec + 1.5
    ) {
      const startSec = Math.max(0, Math.min(parsed.startSec, Math.max(0, dur - 2.5)));
      const endSec = Math.min(dur, Math.max(startSec + 2.5, Math.min(parsed.endSec, startSec + 6.5)));
      return {
        startSec: Math.round(startSec * 10) / 10,
        endSec: Math.round(endSec * 10) / 10,
      };
    }
  } catch (err) {
    console.warn('[AI MagicCut] Falling back to FFmpeg highlight window:', err);
  }

  return baseline;
}

/**
 * Generates WebVTT captions (supporting Hindi, English, and Hinglish) using
 * OpenAI Whisper or Gemini 2.5 Flash, with a deterministic cue fallback when offline.
 */
export async function generateSubtitlesVtt(
  audioPath: string | null,
  clipRecords: ClipRecord[],
  vlogCaption: string | null
): Promise<string> {
  // 1. OpenAI Whisper transcription (best for Hindi / English / Hinglish audio)
  if (config.openaiApiKey && audioPath && fs.existsSync(audioPath)) {
    try {
      const audioBuf = await fs.promises.readFile(audioPath);
      const form = new FormData();
      form.append('file', new Blob([audioBuf], { type: 'audio/mpeg' }), 'audio.mp3');
      form.append('model', 'whisper-1');
      form.append('response_format', 'vtt');
      form.append(
        'prompt',
        'Transcribe speech accurately in Hindi, English, or mixed Hinglish as spoken.'
      );

      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: form,
      });

      if (res.ok) {
        const vtt = await res.text();
        if (vtt.includes('WEBVTT')) return vtt;
      }
    } catch (err) {
      console.warn('[AI Subtitles] Whisper fallback:', err);
    }
  }

  // 2. Gemini 2.5 Flash multimodal audio transcription fallback
  if (config.geminiApiKey && audioPath && fs.existsSync(audioPath)) {
    try {
      const stat = await fs.promises.stat(audioPath);
      if (stat.size <= 15 * 1024 * 1024) {
        const base64Audio = (await fs.promises.readFile(audioPath)).toString('base64');
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/mp3',
                      data: base64Audio,
                    },
                  },
                  {
                    text: 'Transcribe the spoken Hindi, English, or Hinglish audio into valid WebVTT subtitle format starting with WEBVTT. Keep lines short and concise. If silent, output WEBVTT only.',
                  },
                ],
              },
            ],
          }),
        });

        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text = (json.candidates?.[0]?.content?.parts?.[0]?.text ?? '')
            .replace(/^```(?:vtt)?\s*/i, '')
            .replace(/```\s*$/i, '')
            .trim();
          if (text.startsWith('WEBVTT')) return text;
        }
      }
    } catch (err) {
      console.warn('[AI Subtitles] Gemini fallback:', err);
    }
  }

  // 3. Deterministic fallback WebVTT built from clip overlays / vlog caption
  const lines: string[] = ['WEBVTT', ''];
  let cursor = 0;

  for (let i = 0; i < clipRecords.length; i++) {
    const clip = clipRecords[i];
    const dur = clip.duration_sec && clip.duration_sec > 0 ? Number(clip.duration_sec) : 5;
    const textOverlay = clip.overlays?.items
      ?.map((item) => item.text.trim())
      .filter(Boolean)
      .join(' · ');

    const cueText = textOverlay || (i === 0 && vlogCaption ? vlogCaption.trim() : '');
    if (cueText) {
      const cueEnd = Math.min(cursor + dur, cursor + 4.5);
      lines.push(`${formatVttTime(cursor)} --> ${formatVttTime(cueEnd)}`);
      lines.push(cueText);
      lines.push('');
    }
    cursor += dur;
  }

  return lines.join('\n');
}

export async function processAutoEditJob(job: VideoJob, tempDir: string): Promise<string> {
  if (!job.vlog_id) throw new Error('autoedit job missing vlog_id');

  const { data: vlog, error: vlogErr } = await supabase
    .from('vlogs')
    .select('*')
    .eq('id', job.vlog_id)
    .single();
  if (vlogErr || !vlog) throw new Error(`Vlog ${job.vlog_id} not found`);

  const vlogRecord = vlog as VlogRecord;
  const { data: clips, error: clipsErr } = await supabase
    .from('clips')
    .select('*')
    .eq('pick_id', vlogRecord.pick_id)
    .order('position', { ascending: true });
  if (clipsErr || !clips || clips.length === 0) throw new Error('No clips found for autoedit');

  const clipRecords = clips as ClipRecord[];
  const trimmedClips: string[] = [];

  for (let i = 0; i < clipRecords.length; i++) {
    const clip = clipRecords[i];
    const inPath = path.join(tempDir, `ae_in_${i}.mp4`);
    const outPath = path.join(tempDir, `ae_norm_${i}.mp4`);

    const { data: blob, error: dlErr } = await supabase.storage
      .from('clips')
      .download(clip.storage_path);
    if (dlErr || !blob) throw new Error(`Failed to download ${clip.storage_path}`);

    await fs.promises.writeFile(inPath, Buffer.from(await blob.arrayBuffer()));
    const dur = await getVideoDuration(inPath);
    const window =
      typeof clip.trim_start_sec === 'number' && typeof clip.trim_end_sec === 'number'
        ? { startSec: clip.trim_start_sec, endSec: clip.trim_end_sec }
        : await selectMagicCutWindow(inPath, dur);

    await supabase
      .from('clips')
      .update({
        trim_start_sec: window.startSec,
        trim_end_sec: window.endSec,
      })
      .eq('id', clip.id);

    const hasAudio = await hasAudioStream(inPath);
    await normalizeClip({
      inputPath: inPath,
      outputPath: outPath,
      hasAudio,
      overlays: clip.overlays,
      trimStartSec: window.startSec,
      trimEndSec: window.endSec,
      musicStartSec: clip.overlays?.musicStartSec,
      musicVolume: clip.overlays?.musicVolume,
      originalVolume: clip.overlays?.originalVolume,
    });
    trimmedClips.push(outPath);
  }

  const magicOutPath = path.join(tempDir, 'magic_cut.mp4');
  await concatClips(trimmedClips, magicOutPath, tempDir);

  const remoteMagicPath = `${vlogRecord.group_id}/${vlogRecord.pick_id}/magic_cut.mp4`;
  const buf = await fs.promises.readFile(magicOutPath);
  const { error: upErr } = await supabase.storage
    .from('clips')
    .upload(remoteMagicPath, buf, { contentType: 'video/mp4', upsert: true });
  if (upErr) throw new Error(`Failed to upload magic_cut.mp4: ${upErr.message}`);

  await supabase
    .from('vlogs')
    .update({ magic_cut_path: remoteMagicPath })
    .eq('id', vlogRecord.id);

  return remoteMagicPath;
}

export async function processSubtitlesJob(job: VideoJob, tempDir: string): Promise<string> {
  if (!job.vlog_id) throw new Error('subtitles job missing vlog_id');

  const { data: vlog, error: vlogErr } = await supabase
    .from('vlogs')
    .select('*')
    .eq('id', job.vlog_id)
    .single();
  if (vlogErr || !vlog) throw new Error(`Vlog ${job.vlog_id} not found`);

  const vlogRecord = vlog as VlogRecord;
  const { data: clips } = await supabase
    .from('clips')
    .select('*')
    .eq('pick_id', vlogRecord.pick_id)
    .order('position', { ascending: true });
  const clipRecords = (clips ?? []) as ClipRecord[];

  const sourcePath = vlogRecord.stitched_path || clipRecords[0]?.storage_path;
  let audioPath: string | null = null;

  if (sourcePath) {
    const localVideo = path.join(tempDir, 'sub_source.mp4');
    const { data: blob } = await supabase.storage.from('clips').download(sourcePath);
    if (blob) {
      await fs.promises.writeFile(localVideo, Buffer.from(await blob.arrayBuffer()));
      const extracted = path.join(tempDir, 'speech.mp3');
      const ok = await extractAudioForSpeech(localVideo, extracted);
      if (ok) audioPath = extracted;
    }
  }

  const vttContent = await generateSubtitlesVtt(audioPath, clipRecords, vlogRecord.caption);
  const remoteVttPath = `${vlogRecord.group_id}/${vlogRecord.pick_id}/subtitles.vtt`;

  const { error: upErr } = await supabase.storage
    .from('clips')
    .upload(remoteVttPath, Buffer.from(vttContent, 'utf8'), {
      contentType: 'text/vtt',
      upsert: true,
    });

  if (upErr) {
    throw new Error(`Failed to upload subtitles.vtt: ${upErr.message}`);
  }

  await supabase
    .from('vlogs')
    .update({
      subtitles_path: remoteVttPath,
      subtitles_vtt: vttContent,
    })
    .eq('id', vlogRecord.id);

  return remoteVttPath;
}

export async function processRecapJob(job: VideoJob, tempDir: string): Promise<string> {
  if (!job.group_id) throw new Error('recap job missing group_id');

  const recapKind =
    ((job as unknown as { payload?: { kind?: string } })?.payload?.kind as
      | 'weekly'
      | 'yearly'
      | 'on_this_day'
      | undefined) || 'weekly';

  const { data: latestRecap } = await supabase
    .from('group_recaps')
    .select('*')
    .eq('group_id', job.group_id)
    .eq('kind', recapKind)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const sinceIso = new Date(
    Date.now() - (recapKind === 'yearly' ? 365 : 7) * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: vlogs } = await supabase
    .from('vlogs')
    .select('*')
    .eq('group_id', job.group_id)
    .gte('posted_at', sinceIso)
    .order('posted_at', { ascending: true });

  const vlogList = (vlogs ?? []) as VlogRecord[];
  if (vlogList.length === 0) {
    throw new Error('No vlogs found in recap window');
  }

  // Cap recap at ~60 seconds by picking 1 highlight clip per vlog (3-5 seconds each)
  const clipSecEach = Math.max(3, Math.min(5, Math.floor(60 / vlogList.length)));
  const recapSegments: string[] = [];

  for (let i = 0; i < vlogList.length && recapSegments.length < 15; i++) {
    const v = vlogList[i];
    const { data: clips } = await supabase
      .from('clips')
      .select('*')
      .eq('pick_id', v.pick_id)
      .order('position', { ascending: true })
      .limit(1);

    const firstClip = (clips ?? [])[0] as ClipRecord | undefined;
    if (!firstClip) continue;

    const inPath = path.join(tempDir, `recap_in_${i}.mp4`);
    const outPath = path.join(tempDir, `recap_norm_${i}.mp4`);

    const { data: blob } = await supabase.storage.from('clips').download(firstClip.storage_path);
    if (!blob) continue;

    await fs.promises.writeFile(inPath, Buffer.from(await blob.arrayBuffer()));
    const dur = await getVideoDuration(inPath);
    const hasAudio = await hasAudioStream(inPath);
    const endSec = Math.min(dur > 0 ? dur : clipSecEach, clipSecEach);

    await normalizeClip({
      inputPath: inPath,
      outputPath: outPath,
      hasAudio,
      overlays: firstClip.overlays,
      trimStartSec: 0,
      trimEndSec: endSec,
    });
    recapSegments.push(outPath);
  }

  if (recapSegments.length === 0) {
    throw new Error('No clips available to assemble recap');
  }

  const recapOut = path.join(tempDir, 'recap.mp4');
  await concatClips(recapSegments, recapOut, tempDir);

  const recapId = latestRecap?.id ?? job.id;
  const remoteRecapPath = `${job.group_id}/recaps/${recapId}.mp4`;
  const buf = await fs.promises.readFile(recapOut);

  const { error: upErr } = await supabase.storage
    .from('clips')
    .upload(remoteRecapPath, buf, { contentType: 'video/mp4', upsert: true });
  if (upErr) throw new Error(`Failed to upload recap: ${upErr.message}`);

  if (latestRecap?.id) {
    await supabase
      .from('group_recaps')
      .update({ video_path: remoteRecapPath })
      .eq('id', latestRecap.id);
  }

  return remoteRecapPath;
}

