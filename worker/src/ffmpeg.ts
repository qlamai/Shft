import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { config } from './config';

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

/**
 * Normalizes an individual clip to 720x1280, 30 fps, H.264 CRF 26 veryfast, AAC 96k stereo 44100Hz
 * Adds silent audio if clip lacks an audio stream
 */
export async function normalizeClip(inputPath: string, outputPath: string, hasAudio: boolean): Promise<void> {
  const videoFilter = 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30';

  if (hasAudio) {
    await execFFmpeg([
      '-y',
      '-i', inputPath,
      '-vf', videoFilter,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '26',
      '-c:a', 'aac',
      '-b:a', '96k',
      '-ar', '44100',
      '-ac', '2',
      outputPath,
    ]);
  } else {
    // Clip has no audio: synthesize silent audio stream
    await execFFmpeg([
      '-y',
      '-i', inputPath,
      '-f', 'lavfi',
      '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-vf', videoFilter,
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-c:v', 'libx264',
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
  tempDir: string
): Promise<void> {
  const watermarkedVlog = path.join(tempDir, 'watermarked_vlog.mp4');
  const endcardVideo = path.join(tempDir, 'endcard_clip.mp4');

  // Step 1: Overlay small 40%-white "shft" watermark in bottom-right corner
  // 32px padding from right, 40px padding from bottom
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

  // Step 2: Render 1.5s end card clip with silent audio
  await execFFmpeg([
    '-y',
    '-loop', '1',
    '-t', '1.5',
    '-i', endcardPath,
    '-f', 'lavfi',
    '-t', '1.5',
    '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-vf', 'scale=720:1280,setsar=1,fps=30',
    '-c:v', 'libx264',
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

