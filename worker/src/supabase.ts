import { createClient } from '@supabase/supabase-js';
import { config } from './config';

export interface VideoJob {
  id: string;
  vlog_id: string;
  group_id: string;
  type: 'stitch' | 'subtitles' | 'recap' | 'autoedit';
  status: 'queued' | 'processing' | 'done' | 'failed';
  output_path: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface VlogRecord {
  id: string;
  pick_id: string;
  group_id: string;
  user_id: string;
  caption: string | null;
  posted_at: string;
  stitched_path: string | null;
  cover_path: string | null;
  duration_sec: number | null;
}

export interface ClipRecord {
  id: string;
  pick_id: string;
  user_id: string;
  storage_path: string;
  duration_sec: number | null;
  position: number;
  recorded_at: string;
}

export const supabase = createClient(
  config.supabaseUrl,
  config.supabaseServiceRoleKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

