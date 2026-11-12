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
  subtitles_path?: string | null;
  magic_cut_path?: string | null;
  use_magic_cut?: boolean;
  subtitles_vtt?: string | null;
}

export interface OverlayItem {
  id: string;
  type: 'text' | 'detail';
  text: string;
  style?: 'caption' | 'title';
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
  detailType?: 'time' | 'day' | 'place';
}

export interface ClipOverlays {
  filter?: 'natural' | 'warm' | 'mono';
  items?: OverlayItem[];
  voiceoverPath?: string | null;
  musicStartSec?: number;
  musicVolume?: number;
  originalVolume?: number;
}

export interface ClipRecord {
  id: string;
  pick_id: string;
  user_id: string;
  storage_path: string;
  duration_sec: number | null;
  position: number;
  recorded_at: string;
  overlays?: ClipOverlays | null;
  source?: 'camera' | 'gallery' | null;
  music_track_id?: string | null;
  trim_start_sec?: number | null;
  trim_end_sec?: number | null;
}

export interface GroupRecapRecord {
  id: string;
  group_id: string;
  kind: 'weekly' | 'yearly' | 'on_this_day';
  period_label: string;
  days_filmed: number;
  total_days: number;
  moments_count: number;
  reactions_count: number;
  most_watched_vlog_id: string | null;
  most_watched_label: string | null;
  video_path: string | null;
}

export interface MusicTrackRecord {
  id: string;
  title: string;
  artist: string;
  license: string;
  storage_path: string;
  duration_sec: number;
  mood: string | null;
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
