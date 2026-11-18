import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import type { ClipOverlays } from './supabase';

function execFilePromise(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`Command failed: ${cmd} ${args.join(' ')}\nError: ${error.message}\nStderr: ${stderr}`));
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

export async function execFFmpeg(args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFilePromise(config.ffmpegPath, args);
}

export async function execFFprobe(args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFilePromise(config.ffprobePath, args);
}

/**
 * Checks whether a video file contains at least one audio stream
 */
export async function hasAudioStream(filePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFFprobe([
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_type',
      '-of', 'default=nw=1:nk=1',
      filePath,
    ]);
    return stdout.trim().toLowerCase().includes('audio');
  } catch {
    return false;
  }
}

/**
 * Retrieves the total duration of a media file in seconds
 */
export async function getVideoDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFFprobe([
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1',
      filePath,
    ]);
    const parsed = parseFloat(stdout.trim());
    return isNaN(parsed) ? 0 : Math.round(parsed * 10) / 10;
  } catch (err) {
    console.warn(`[FFprobe] Could not get duration for ${filePath}:`, err);
    return 0;
  }
}

/**
 * Extracts cover.jpg from the best-lit frame of the first clip
 * Evaluates candidate frames across the clip and selects the frame with highest luminance
 */
export async function extractCover(firstClipPath: string, outputPath: string): Promise<void> {
  const duration = await getVideoDuration(firstClipPath);

  // Pick candidate timestamps avoiding 0.0s black startup frame
  const candidates: number[] = [];
  if (duration <= 1.0) {
    candidates.push(Math.max(0.1, duration / 2));
  } else {
    // Sample across first few seconds
    const step = Math.min(0.5, duration / 5);
    for (let t = 0.5; t < Math.min(duration, 3.5); t += step) {
      candidates.push(Math.round(t * 100) / 100);
    }
  }

  if (candidates.length === 0) {
    candidates.push(0.5);
  }

  let bestTimestamp = candidates[0];
  let bestLuminance = -1;

  for (const ts of candidates) {
    try {
      // Use signalstats to calculate average Y (luminance)
      const { stderr } = await execFFmpeg([
        '-ss', String(ts),
        '-i', firstClipPath,
        '-vframes', '1',
        '-vf', 'signalstats',
        '-f', 'null',
        '-',
      ]);
      const match = stderr.match(/YAVG[:=]\s*([\d.]+)/i);
      if (match && match[1]) {
        const yavg = parseFloat(match[1]);
        // Prefer well-lit frames (luminance between 40 and 220)
        if (yavg > bestLuminance && yavg <= 245) {
          bestLuminance = yavg;
          bestTimestamp = ts;
        }
      }
    } catch {
      // If signalstats fails for this candidate, proceed
    }
  }

  console.log(`[FFmpeg] Best-lit frame selected at ${bestTimestamp}s (YAVG: ${bestLuminance >= 0 ? bestLuminance : 'thumbnail fallback'})`);

  // Extract the frame, scale and pad to 720x1280
  await execFFmpeg([
    '-y',
    '-ss', String(bestTimestamp),
    '-i', firstClipPath,
    '-vframes', '1',
    '-vf', 'thumbnail=30,scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black,setsar=1',
    '-q:v', '2',
    outputPath,
  ]);
}

export interface NormalizeOptions {
  inputPath: string;
  outputPath: string;
  hasAudio: boolean;
  overlays?: ClipOverlays | null;
  voiceoverAudioPath?: string | null;
  musicAudioPath?: string | null;
  musicStartSec?: number;
  musicVolume?: number;
  originalVolume?: number;
  trimStartSec?: number | null;
  trimEndSec?: number | null;
  isHd?: boolean;
}

/**
 * Helper to escape text for FFmpeg drawtext filter
 */
function escapeDrawText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/%/g, '%%');
}

/**
 * Normalizes an individual clip to 720x1280 (Free) or 1080x1920 (shft+ HD), 30 fps, H.264, AAC 96k stereo 44100Hz
 * Burns Warm/Mono color filter, text overlays, and mixes voiceover/music via amix.
 */
export async function normalizeClip(options: NormalizeOptions): Promise<void> {
  const {
    inputPath,
    outputPath,
    hasAudio,
    overlays,
    voiceoverAudioPath,
    musicAudioPath,
    musicStartSec = 0,
    musicVolume = 0.5,
    originalVolume = 1.0,
    trimStartSec = null,
    trimEndSec = null,
    isHd = false,
  } = options;

  const targetW = isHd ? 1080 : 720;
  const targetH = isHd ? 1920 : 1280;
  const videoBitrate = isHd ? '4500k' : '2000k';
  const maxRate = isHd ? '5000k' : '2500k';
  const bufSize = isHd ? '9000k' : '4000k';

  // ─── 1. Build Video Filter Chain ──────────────────────────────────────────
  const videoFilterParts: string[] = [
    `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease`,
    `pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black`,
    'setsar=1',
    'fps=30',
  ];

  // Film color look
  const filter = overlays?.filter || 'natural';
  if (filter === 'warm') {
    videoFilterParts.push('colorbalance=rs=0.15:gs=0.05:bs=-0.1');
  } else if (filter === 'mono') {
    videoFilterParts.push('hue=s=0,eq=contrast=1.1');
  }

  // Text & detail overlays
  if (overlays?.items && overlays.items.length > 0) {
    for (const item of overlays.items) {
      const cleanText = escapeDrawText(item.text);
      const isTitle = item.style === 'title';
      const isDetail = item.type === 'detail';
      const baseSize = isTitle ? (isHd ? 64 : 48) : isDetail ? (isHd ? 36 : 26) : (isHd ? 42 : 30);
      const fontSize = Math.round(baseSize * (item.scale || 1));
      const xPos = Math.round(Math.max(10, Math.min(targetW - 40, item.x * targetW)));
      const yPos = Math.round(Math.max(40, Math.min(targetH - 60, item.y * targetH)));

      if (isDetail) {
        videoFilterParts.push(
          `drawtext=text='${cleanText}':x=${xPos}:y=${yPos}:fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=8`
        );
      } else if (isTitle) {
        videoFilterParts.push(
          `drawtext=text='${cleanText}':x=${xPos}:y=${yPos}:fontsize=${fontSize}:fontcolor=white:shadowcolor=black@0.8:shadowx=2:shadowy=2`
        );
      } else {
        videoFilterParts.push(
          `drawtext=text='${cleanText}':x=${xPos}:y=${yPos}:fontsize=${fontSize}:fontcolor=white:shadowcolor=black@0.75:shadowx=1:shadowy=1`
        );
      }
    }
  }

  const videoFilterString = videoFilterParts.join(',');

  // ─── 2. Build Audio & Input Options ────────────────────────────────────────
  const trimArgs: string[] = [];
  if (trimStartSec !== null && trimStartSec > 0) {
    trimArgs.push('-ss', trimStartSec.toFixed(2));
  }
  if (trimEndSec !== null && trimEndSec > 0) {
    const startVal = trimStartSec && trimStartSec > 0 ? trimStartSec : 0;
    const span = Math.max(1, trimEndSec - startVal);
    trimArgs.push('-t', span.toFixed(2));
  }

  const inputs: string[] = [...trimArgs, '-i', inputPath];
  let nextInputIdx = 1;

  let voInputIdx: number | null = null;
  if (voiceoverAudioPath && fs.existsSync(voiceoverAudioPath)) {
    inputs.push('-i', voiceoverAudioPath);
    voInputIdx = nextInputIdx++;
  }

  let musicInputIdx: number | null = null;
  if (musicAudioPath && fs.existsSync(musicAudioPath)) {
    if (musicStartSec > 0) {
      inputs.push('-ss', String(musicStartSec));
    }
    inputs.push('-stream_loop', '-1', '-i', musicAudioPath);
    musicInputIdx = nextInputIdx++;
  }

  // Audio filter graph
  const hasVoiceover = voInputIdx !== null;
  const hasMusic = musicInputIdx !== null;

  if (!hasVoiceover && !hasMusic) {
    // Standard case: original clip audio or silent fallback
    if (hasAudio) {
      await execFFmpeg([
        '-y',
        ...inputs,
        '-vf', videoFilterString,
        '-c:v', 'libx264',
        '-b:v', videoBitrate,
        '-maxrate', maxRate,
        '-bufsize', bufSize,
        '-preset', 'veryfast',
        '-crf', '26',
        '-c:a', 'aac',
        '-b:a', '96k',
        '-ar', '44100',
        '-ac', '2',
        outputPath,
      ]);
    } else {
      await execFFmpeg([
        '-y',
        ...trimArgs,
        '-i', inputPath,
        '-f', 'lavfi',
        '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
        '-vf', videoFilterString,
        '-map', '0:v:0',
        '-map', '1:a:0',
        '-c:v', 'libx264',
        '-b:v', videoBitrate,
        '-maxrate', maxRate,
        '-bufsize', bufSize,
        '-preset', 'veryfast',
        '-crf', '26',
        '-c:a', 'aac',
        '-b:a', '96k',
        '-ar', '44100',
        '-ac', '2',
        '-shortest',
        outputPath,
      ]);
    }
    return;
  }

  // ─── Complex Filter Mixing (Video + Original Audio + Voiceover/Music) ──────
  const filterComplexParts: string[] = [];
  filterComplexParts.push(`[0:v]${videoFilterString}[outv]`);

  const audioLabelsToMix: string[] = [];

  if (hasAudio) {
    filterComplexParts.push(`[0:a]volume=${originalVolume.toFixed(2)}[a_orig]`);
    audioLabelsToMix.push('[a_orig]');
  } else {
    // Add silent track as base
    inputs.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    const silentIdx = nextInputIdx++;
    filterComplexParts.push(`[${silentIdx}:a]volume=1.0[a_orig]`);
    audioLabelsToMix.push('[a_orig]');
  }

  if (hasVoiceover && voInputIdx !== null) {
    filterComplexParts.push(`[${voInputIdx}:a]volume=1.0[a_vo]`);
    audioLabelsToMix.push('[a_vo]');
  }

  if (hasMusic && musicInputIdx !== null) {
    filterComplexParts.push(`[${musicInputIdx}:a]volume=${musicVolume.toFixed(2)}[a_mu]`);
    audioLabelsToMix.push('[a_mu]');
  }

  // Mix with amix
  filterComplexParts.push(
    `${audioLabelsToMix.join('')}amix=inputs=${audioLabelsToMix.length}:duration=first:dropout_transition=2[outa]`
  );

  const filterComplexString = filterComplexParts.join(';');

  await execFFmpeg([
    '-y',
    ...inputs,
    '-filter_complex', filterComplexString,
    '-map', '[outv]',
    '-map', '[outa]',
    '-c:v', 'libx264',
    '-b:v', videoBitrate,
    '-maxrate', maxRate,
    '-bufsize', bufSize,
    '-preset', 'veryfast',
    '-crf', '26',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-ar', '44100',
    '-ac', '2',
    '-shortest',
    outputPath,
  ]);
}

/**
 * Concatenates normalized clips into vlog.mp4 using concat demuxer
 */
export async function concatClips(normalizedPaths: string[], outputPath: string, tempDir: string): Promise<void> {
  const listFile = path.join(tempDir, 'concat_list.txt');
  const lines = normalizedPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n');
  await fs.promises.writeFile(listFile, lines, 'utf8');

  await execFFmpeg([
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', listFile,
    '-c', 'copy',
    '-movflags', '+faststart',
    outputPath,
  ]);
}

/**
 * Creates share.mp4:
 * 1) 1.5-second end card (black, white "shft", "One friend. One day. Every day." in grey)
 * 2) Small 40%-white "shft" wordmark in bottom corner
 * 3) Concat video + end card
 */
export async function createShareVideo(
  vlogPath: string,
  watermarkPath: string,
  endcardPath: string,
  outputPath: string,
  tempDir: string,
  subtitlesVttPath?: string | null,
  isHd: boolean = false
): Promise<void> {
  const watermarkedVlog = path.join(tempDir, 'watermarked_vlog.mp4');
  const endcardVideo = path.join(tempDir, 'endcard_clip.mp4');

  // Step 1: Overlay small 40%-white "shft" watermark in bottom-right corner (and burn subtitles if present)
  let filterComplex = '[0:v][1:v]overlay=W-w-32:H-h-40[v]';
  if (subtitlesVttPath && fs.existsSync(subtitlesVttPath)) {
    const escapedSub = subtitlesVttPath
      .replace(/\\/g, '/')
      .replace(/:/g, '\\:')
      .replace(/'/g, "\\'");
    filterComplex = `[0:v][1:v]overlay=W-w-32:H-h-40,subtitles='${escapedSub}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=1,MarginV=48'[v]`;
  }

  try {
    await execFFmpeg([
      '-y',
      '-i', vlogPath,
      '-i', watermarkPath,
      '-filter_complex', filterComplex,
      '-map', '[v]',
      '-map', '0:a',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '26',
      '-c:a', 'copy',
      watermarkedVlog,
    ]);
  } catch (subErr) {
    if (!subtitlesVttPath) throw subErr;
    console.warn('[FFmpeg] Subtitle burn fallback without VTT:', subErr);
    await execFFmpeg([
      '-y',
      '-i', vlogPath,
      '-i', watermarkPath,
      '-filter_complex', '[0:v][1:v]overlay=W-w-32:H-h-40[v]',
      '-map', '[v]',
      '-map', '0:a',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '26',
      '-c:a', 'copy',
      watermarkedVlog,
    ]);
  }

  // Step 2: Render 1.5s end card clip with silent audio
  const endcardScale = isHd ? 'scale=1080:1920,setsar=1,fps=30' : 'scale=720:1280,setsar=1,fps=30';
  const endcardBitrate = isHd ? '4500k' : '2000k';

  await execFFmpeg([
    '-y',
    '-loop', '1',
    '-t', '1.5',
    '-i', endcardPath,
    '-f', 'lavfi',
    '-t', '1.5',
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-vf', endcardScale,
    '-c:v', 'libx264',
    '-b:v', endcardBitrate,
    '-preset', 'veryfast',
    '-crf', '26',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-ar', '44100',
    '-ac', '2',
    '-shortest',
    endcardVideo,
  ]);

  // Step 3: Concat watermarked vlog + endcard clip
  const shareListFile = path.join(tempDir, 'share_concat_list.txt');
  const content = `file '${watermarkedVlog.replace(/\\/g, '/')}'\nfile '${endcardVideo.replace(/\\/g, '/')}'`;
  await fs.promises.writeFile(shareListFile, content, 'utf8');

  await execFFmpeg([
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', shareListFile,
    '-c', 'copy',
    '-movflags', '+faststart',
    outputPath,
  ]);
}

/**
 * Extracts a lightweight 16kHz mono MP3 audio track from a video for speech transcription.
 */
export async function extractAudioForSpeech(inputPath: string, outputAudioPath: string): Promise<boolean> {
  const hasAud = await hasAudioStream(inputPath);
  if (!hasAud) return false;

  await execFFmpeg([
    '-y',
    '-i', inputPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-b:a', '48k',
    outputAudioPath,
  ]);
  return true;
}

/**
 * Computes a smart highlight window [startSec, endSec] (3–6 seconds) using FFmpeg
 * scene detection + audio energy heuristics as a reliable local baseline.
 */
export async function detectSmartHighlightWindow(
  inputPath: string,
  durationSec: number
): Promise<{ startSec: number; endSec: number }> {
  const dur = durationSec > 0 ? durationSec : await getVideoDuration(inputPath);
  if (dur <= 4.5) {
    return { startSec: 0, endSec: Math.max(1, Math.round(dur * 10) / 10) };
  }

  const targetLen = Math.min(5.5, Math.max(3.5, Math.round(dur * 0.55 * 10) / 10));
  let bestTime = Math.max(0, (dur - targetLen) / 2);

  try {
    const { stderr } = await execFFmpeg([
      '-i', inputPath,
      '-af', 'astats=metadata=1:reset=1',
      '-vf', 'scdet=threshold=12',
      '-f', 'null',
      '-',
    ]);

    const scMatch = stderr.match(/lavfi\.scd\.time:\s*([\d.]+)/);
    if (scMatch && scMatch[1]) {
      const sceneTs = parseFloat(scMatch[1]);
      if (!isNaN(sceneTs) && sceneTs + targetLen <= dur) {
        bestTime = Math.max(0, sceneTs - 0.5);
      }
    }
  } catch {
    // Fallback cleanly to centered highlight window
  }

  const startSec = Math.round(Math.max(0, Math.min(bestTime, dur - targetLen)) * 10) / 10;
  const endSec = Math.round(Math.min(dur, startSec + targetLen) * 10) / 10;
  return { startSec, endSec };
}
