import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export interface WorkerConfig {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  port: number;
  pollIntervalMs: number;
  ffmpegPath: string;
  ffprobePath: string;
  assetsDir: string;
  geminiApiKey: string;
  openaiApiKey: string;
}

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl) {
  console.warn('[Worker Config] Warning: SUPABASE_URL environment variable is not set.');
}

if (!supabaseServiceRoleKey) {
  console.warn('[Worker Config] Warning: SUPABASE_SERVICE_ROLE_KEY environment variable is not set.');
}

export const config: WorkerConfig = {
  supabaseUrl,
  supabaseServiceRoleKey,
  port: parseInt(process.env.PORT || '8080', 10),
  pollIntervalMs: parseInt(process.env.POLL_INTERVAL_MS || '20000', 10),
  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  ffprobePath: process.env.FFPROBE_PATH || 'ffprobe',
  assetsDir: path.resolve(__dirname, '../assets'),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
};

