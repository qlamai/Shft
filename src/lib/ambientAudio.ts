import * as LegacyFileSystem from 'expo-file-system/legacy';

const SAMPLE_RATE = 16000;
const LOOP_DURATION_SEC = 15; // 15s * 16000 * 2 bytes = 480,000 bytes (divisible by 3 for seamless Base64 tiling)
const REPEAT_COUNT = 5; // 75 seconds total so 0s..60s seek offsets all work
const LOOP_SAMPLES = SAMPLE_RATE * LOOP_DURATION_SEC;
const LOOP_DATA_BYTES = LOOP_SAMPLES * 2;
const TOTAL_DATA_BYTES = LOOP_DATA_BYTES * REPEAT_COUNT;

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Precompute 4096-entry sine lookup table for fast synthesis on mobile JS runtimes
const LUT_SIZE = 4096;
const SIN_LUT = new Float32Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / LUT_SIZE) * Math.PI * 2);
}

function fastSin(phaseCycles: number): number {
  const frac = phaseCycles - Math.floor(phaseCycles);
  return SIN_LUT[(frac * LUT_SIZE) | 0];
}

function encodeBytesBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const len = bytes.length;
  let chunk = '';

  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;

    chunk +=
      BASE64_CHARS[(triplet >> 18) & 63] +
      BASE64_CHARS[(triplet >> 12) & 63] +
      (i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 63] : '=') +
      (i + 2 < len ? BASE64_CHARS[triplet & 63] : '=');

    if (chunk.length >= 16384) {
      parts.push(chunk);
      chunk = '';
    }
  }
  if (chunk.length > 0) parts.push(chunk);
  return parts.join('');
}

interface TrackPreset {
  chords: number[][]; // 4 chords (each a list of Hz frequencies) across the 15s loop
  bpm: number;
  warmthHarmonic: number;
  pulseDepth: number;
  bellFreqs: number[];
}

const TRACK_PRESETS: Record<string, TrackPreset> = {
  // Golden Hour: Warm Lo-Fi (Fmaj7 -> Em7 -> Dm9 -> Cmaj7)
  track_golden_hour: {
    chords: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
    ],
    bpm: 80,
    warmthHarmonic: 0.25,
    pulseDepth: 0.18,
    bellFreqs: [523.25, 659.25, 587.33, 523.25],
  },
  // Dawn Reverie: Ambient Calm (Csus2 -> G/B -> Am7 -> Fmaj7)
  track_dawn_reverie: {
    chords: [
      [130.81, 196.0, 293.66, 392.0], // Csus2
      [123.47, 196.0, 246.94, 392.0], // G/B
      [110.0, 196.0, 261.63, 329.63], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
    ],
    bpm: 64,
    warmthHarmonic: 0.14,
    pulseDepth: 0.08,
    bellFreqs: [523.25, 493.88, 440.0, 523.25],
  },
  // Coffee & Tape: Cozy Beats (Am9 -> Dm9 -> G13 -> Cmaj7)
  track_coffee_tape: {
    chords: [
      [110.0, 196.0, 246.94, 329.63], // Am9
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [196.0, 246.94, 329.63, 349.23], // G13
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
    ],
    bpm: 72,
    warmthHarmonic: 0.3,
    pulseDepth: 0.28,
    bellFreqs: [659.25, 587.33, 659.25, 783.99],
  },
  // Late Night Walk: Minimal Night (Cm9 -> Abmaj7 -> Fm7 -> G7sus4)
  track_urban_drift: {
    chords: [
      [130.81, 155.56, 233.08, 293.66], // Cm9
      [103.83, 155.56, 207.65, 311.13], // Abmaj7
      [87.31, 174.61, 207.65, 311.13], // Fm7
      [98.0, 174.61, 233.08, 293.66], // G7sus4
    ],
    bpm: 64,
    warmthHarmonic: 0.2,
    pulseDepth: 0.22,
    bellFreqs: [466.16, 392.0, 415.3, 392.0],
  },
};

function synthesizeLoopPcmBytes(trackId: string): Uint8Array {
  const preset = TRACK_PRESETS[trackId] ?? TRACK_PRESETS.track_golden_hour;
  const pcmBytes = new Uint8Array(LOOP_DATA_BYTES);
  const view = new DataView(pcmBytes.buffer);

  const samplesPerBar = LOOP_SAMPLES / preset.chords.length; // 60,000 samples (3.75s per chord)
  const beatHz = preset.bpm / 60;
  const fadeSamples = Math.floor(SAMPLE_RATE * 0.18); // Smooth crossfade inside each chord change

  // Keep continuous phase accumulators so frequency transitions never pop
  const voicePhases = new Float64Array(4);
  let bellPhase = 0;
  let lfoPhase = 0;

  for (let i = 0; i < LOOP_SAMPLES; i++) {
    const barIdx = Math.min(preset.chords.length - 1, Math.floor(i / samplesPerBar));
    const sampleInBar = i - barIdx * samplesPerBar;
    const chord = preset.chords[barIdx];

    // Smooth envelope across each 3.75s bar and across the 15s loop boundary
    let env = 1.0;
    if (sampleInBar < fadeSamples) {
      env = sampleInBar / fadeSamples;
    } else if (sampleInBar > samplesPerBar - fadeSamples) {
      env = (samplesPerBar - sampleInBar) / fadeSamples;
    }

    // Soft rhythmic breathing / lo-fi groove pulse synced to BPM
    const beatFrac = ((i / SAMPLE_RATE) * beatHz) % 1;
    const groove = 1.0 - preset.pulseDepth * Math.sin(beatFrac * Math.PI);

    lfoPhase += 0.25 / SAMPLE_RATE;
    const analogSwirl = 1.0 + 0.08 * fastSin(lfoPhase);

    let sum = 0;
    for (let v = 0; v < chord.length; v++) {
      const freq = chord[v];
      voicePhases[v] += freq / SAMPLE_RATE;
      const fund = fastSin(voicePhases[v]);
      const harmonic = fastSin(voicePhases[v] * 2) * preset.warmthHarmonic * 0.4;
      const weight = v === 0 ? 0.36 : 0.2; // Slightly warmer root note
      sum += (fund + harmonic) * weight;
    }

    // Soft electric bell pluck near the start of each bar
    const bellFreq = preset.bellFreqs[barIdx];
    bellPhase += bellFreq / SAMPLE_RATE;
    const bellDecay = Math.exp((-sampleInBar / SAMPLE_RATE) * 2.2);
    const bell = fastSin(bellPhase) * bellDecay * 0.14;

    // Gentle low-level warm air/vinyl floor (seeded pseudo-random deterministic)
    const sampleVal = (sum * env * groove * analogSwirl + bell) * 0.55;
    const clamped = Math.max(-0.95, Math.min(0.95, sampleVal));
    const int16 = Math.round(clamped * 32767);
    view.setInt16(i * 2, int16, true);
  }

  return pcmBytes;
}

const resolvedTrackCache = new Map<string, string>();
const inFlightGeneration = new Map<string, Promise<string>>();

/**
 * Generates (once per app install/cache clear) and caches a 75-second ambient/lo-fi WAV
 * file in CacheDirectory for immediate offline-safe playback and start-offset seeking.
 */
export async function getOrCreateAmbientTrackUri(trackId: string): Promise<string> {
  const cached = resolvedTrackCache.get(trackId);
  if (cached) return cached;

  const existingPromise = inFlightGeneration.get(trackId);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const cacheDir = LegacyFileSystem.cacheDirectory ?? LegacyFileSystem.documentDirectory ?? '';
    const fileUri = `${cacheDir}shft_amb_${trackId}_v1.wav`;

    try {
      const info = await LegacyFileSystem.getInfoAsync(fileUri);
      if (info.exists && (info.size ?? 0) > TOTAL_DATA_BYTES) {
        resolvedTrackCache.set(trackId, fileUri);
        return fileUri;
      }
    } catch {
      // Regenerate if cache check failed
    }

    // Yield one frame before synchronous PCM buffer synthesis
    await new Promise((r) => setTimeout(r, 0));

    const loopBytes = synthesizeLoopPcmBytes(trackId);
    const fullWav = new Uint8Array(44 + TOTAL_DATA_BYTES);
    const headerView = new DataView(fullWav.buffer);
    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) headerView.setUint8(offset + i, s.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    headerView.setUint32(4, 36 + TOTAL_DATA_BYTES, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    headerView.setUint32(16, 16, true);
    headerView.setUint16(20, 1, true);
    headerView.setUint16(22, 1, true);
    headerView.setUint32(24, SAMPLE_RATE, true);
    headerView.setUint32(28, SAMPLE_RATE * 2, true);
    headerView.setUint16(32, 2, true);
    headerView.setUint16(34, 16, true);
    writeStr(36, 'data');
    headerView.setUint32(40, TOTAL_DATA_BYTES, true);

    for (let r = 0; r < REPEAT_COUNT; r++) {
      fullWav.set(loopBytes, 44 + r * LOOP_DATA_BYTES);
    }

    const base64 = encodeBytesBase64(fullWav);
    await LegacyFileSystem.writeAsStringAsync(fileUri, base64, {
      encoding: LegacyFileSystem.EncodingType.Base64,
    });

    resolvedTrackCache.set(trackId, fileUri);
    return fileUri;
  })();

  inFlightGeneration.set(trackId, task);
  try {
    return await task;
  } finally {
    inFlightGeneration.delete(trackId);
  }
}
