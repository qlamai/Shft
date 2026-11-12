export type FilterType = 'natural' | 'warm' | 'mono';

export type OverlayItemType = 'text' | 'detail';

export type TextStyle = 'caption' | 'title';

export interface OverlayItem {
  id: string;
  type: OverlayItemType;
  text: string;
  style: TextStyle;
  x: number; // Normalized horizontal position 0..1
  y: number; // Normalized vertical position 0..1
  scale: number; // Scale multiplier (default 1)
  rotation: number; // Rotation in degrees (default 0)
  detailType?: 'time' | 'day' | 'place';
}

export interface ClipOverlays {
  filter: FilterType;
  items: OverlayItem[];
  voiceoverPath?: string | null; // Path in clips storage bucket
  voiceoverUri?: string | null; // Local temporary file URI while recording/reviewing
  musicStartSec?: number;
  musicVolume?: number; // 0..1 (default 0.5)
  originalVolume?: number; // 0..1 (default 1.0)
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  license: string;
  storage_path: string;
  duration_sec: number;
  mood: string | null;
  signedUrl?: string;
}

export const DEFAULT_MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'track_golden_hour',
    title: 'Golden Hour',
    artist: 'beatsbychill',
    license: 'Creative Commons CC0 1.0 Universal (Public Domain)',
    storage_path: 'music/golden_hour.mp3',
    duration_sec: 120,
    mood: 'Warm Lo-Fi',
  },
  {
    id: 'track_dawn_reverie',
    title: 'Dawn Reverie',
    artist: 'Solar Drift',
    license: 'Creative Commons CC-BY 4.0 (Royalty-Free)',
    storage_path: 'music/dawn_reverie.mp3',
    duration_sec: 135,
    mood: 'Ambient Calm',
  },
  {
    id: 'track_coffee_tape',
    title: 'Coffee & Tape',
    artist: 'Lofi Coffee',
    license: 'Creative Commons CC-BY 4.0 (Royalty-Free)',
    storage_path: 'music/coffee_tape.mp3',
    duration_sec: 110,
    mood: 'Cozy Beats',
  },
  {
    id: 'track_urban_drift',
    title: 'Late Night Walk',
    artist: 'Urban Drift',
    license: 'Creative Commons CC0 1.0 Universal (Public Domain)',
    storage_path: 'music/urban_drift.mp3',
    duration_sec: 140,
    mood: 'Minimal Night',
  },
];

