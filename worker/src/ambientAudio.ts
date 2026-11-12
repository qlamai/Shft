import fs from 'fs';

const SAMPLE_RATE = 16000;
const LOOP_DURATION_SEC = 15;
const REPEAT_COUNT = 5; // 75 seconds total
const LOOP_SAMPLES = SAMPLE_RATE * LOOP_DURATION_SEC;
const LOOP_DATA_BYTES = LOOP_SAMPLES * 2;
const TOTAL_DATA_BYTES = LOOP_DATA_BYTES * REPEAT_COUNT;

const LUT_SIZE = 4096;
const SIN_LUT = new Float32Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / LUT_SIZE) * Math.PI * 2);
}

function fastSin(phaseCycles: number): number {
  const frac = phaseCycles - Math.floor(phaseCycles);
  return SIN_LUT[(frac * LUT_SIZE) | 0];
}

interface TrackPreset {
  chords: number[][];
  bpm: number;
  warmthHarmonic: number;
  pulseDepth: number;
  bellFreqs: number[];
}

const TRACK_PRESETS: Record<string, TrackPreset> = {
  track_golden_hour: {
    chords: [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 220.0, 261.63, 329.63],
      [130.81, 196.0, 246.94, 329.63],
    ],
    bpm: 80,
    warmthHarmonic: 0.25,
    pulseDepth: 0.18,
    bellFreqs: [523.25, 659.25, 587.33, 523.25],
  },
  track_dawn_reverie: {
    chords: [
      [130.81, 196.0, 293.66, 392.0],
      [123.47, 196.0, 246.94, 392.0],
      [110.0, 196.0, 261.63, 329.63],
      [174.61, 220.0, 261.63, 329.63],
    ],
    bpm: 64,
    warmthHarmonic: 0.14,
    pulseDepth: 0.08,
    bellFreqs: [523.25, 493.88, 440.0, 523.25],
  },
  track_coffee_tape: {
    chords: [
      [110.0, 196.0, 246.94, 329.63],
      [146.83, 220.0, 261.63, 329.63],
      [196.0, 246.94, 329.63, 349.23],
      [130.81, 196.0, 246.94, 329.63],
    ],
    bpm: 72,
    warmthHarmonic: 0.3,
    pulseDepth: 0.28,
    bellFreqs: [659.25, 587.33, 659.25, 783.99],
  },
  track_urban_drift: {
    chords: [
      [130.81, 155.56, 233.08, 293.66],
      [103.83, 155.56, 207.65, 311.13],
      [87.31, 174.61, 207.65, 311.13],
      [98.0, 174.61, 233.08, 293.66],
    ],
    bpm: 64,
    warmthHarmonic: 0.2,
    pulseDepth: 0.22,
    bellFreqs: [466.16, 392.0, 415.3, 392.0],
  },
};

export async function writeAmbientWav(trackId: string, outputPath: string): Promise<void> {
  const preset = TRACK_PRESETS[trackId] ?? TRACK_PRESETS.track_golden_hour;
  const loopBuf = Buffer.allocUnsafe(LOOP_DATA_BYTES);

  const samplesPerBar = LOOP_SAMPLES / preset.chords.length;
  const beatHz = preset.bpm / 60;
  const fadeSamples = Math.floor(SAMPLE_RATE * 0.18);

  const voicePhases = new Float64Array(4);
  let bellPhase = 0;
  let lfoPhase = 0;

  for (let i = 0; i < LOOP_SAMPLES; i++) {
    const barIdx = Math.min(preset.chords.length - 1, Math.floor(i / samplesPerBar));
    const sampleInBar = i - barIdx * samplesPerBar;
    const chord = preset.chords[barIdx];

    let env = 1.0;
    if (sampleInBar < fadeSamples) {
      env = sampleInBar / fadeSamples;
    } else if (sampleInBar > samplesPerBar - fadeSamples) {
      env = (samplesPerBar - sampleInBar) / fadeSamples;
    }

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
      const weight = v === 0 ? 0.36 : 0.2;
      sum += (fund + harmonic) * weight;
    }

    const bellFreq = preset.bellFreqs[barIdx];
    bellPhase += bellFreq / SAMPLE_RATE;
    const bellDecay = Math.exp((-sampleInBar / SAMPLE_RATE) * 2.2);
    const bell = fastSin(bellPhase) * bellDecay * 0.14;

    const sampleVal = (sum * env * groove * analogSwirl + bell) * 0.55;
    const clamped = Math.max(-0.95, Math.min(0.95, sampleVal));
    loopBuf.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }

  const fullWav = Buffer.allocUnsafe(44 + TOTAL_DATA_BYTES);
  fullWav.write('RIFF', 0);
  fullWav.writeUInt32LE(36 + TOTAL_DATA_BYTES, 4);
  fullWav.write('WAVE', 8);
  fullWav.write('fmt ', 12);
  fullWav.writeUInt32LE(16, 16);
  fullWav.writeUInt16LE(1, 20);
  fullWav.writeUInt16LE(1, 22);
  fullWav.writeUInt32LE(SAMPLE_RATE, 24);
  fullWav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  fullWav.writeUInt16LE(2, 32);
  fullWav.writeUInt16LE(16, 34);
  fullWav.write('data', 36);
  fullWav.writeUInt32LE(TOTAL_DATA_BYTES, 40);

  for (let r = 0; r < REPEAT_COUNT; r++) {
    loopBuf.copy(fullWav, 44 + r * LOOP_DATA_BYTES);
  }

  await fs.promises.writeFile(outputPath, fullWav);
}

