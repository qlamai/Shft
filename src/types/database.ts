export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      badges: {
        Row: {
          code: string
          description: string
          title: string
        }
        Insert: {
          code: string
          description: string
          title: string
        }
        Update: {
          code?: string
          description?: string
          title?: string
        }
        Relationships: []
      }
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      clips: {
        Row: {
          captions_json: Json | null
          created_at: string
          duration_sec: number | null
          id: string
          music_track_id: string | null
          overlays: Json
          pick_id: string
          position: number
          recorded_at: string
          source: 'camera' | 'gallery'
          storage_path: string
          trim_end_sec: number | null
          trim_start_sec: number | null
          user_id: string
        }
        Insert: {
          captions_json?: Json | null
          created_at?: string
          duration_sec?: number | null
          id?: string
          music_track_id?: string | null
          overlays?: Json
          pick_id: string
          position: number
          recorded_at?: string
          source?: 'camera' | 'gallery'
          storage_path: string
          trim_end_sec?: number | null
          trim_start_sec?: number | null
          user_id: string
        }
        Update: {
          captions_json?: Json | null
          created_at?: string
          duration_sec?: number | null
          id?: string
          music_track_id?: string | null
          overlays?: Json
          pick_id?: string
          position?: number
          recorded_at?: string
          source?: 'camera' | 'gallery'
          storage_path?: string
          trim_end_sec?: number | null
          trim_start_sec?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clips_pick_id_fkey"
            columns: ["pick_id"]
            isOneToOne: false
            referencedRelation: "daily_picks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clips_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          body: string
          created_at: string
          id: string
          user_id: string
          vlog_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          user_id: string
          vlog_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          user_id?: string
          vlog_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_vlog_id_fkey"
            columns: ["vlog_id"]
            isOneToOne: false
            referencedRelation: "vlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_hashes: {
        Row: {
          discoverable: boolean
          phone_hash: string
          user_id: string
        }
        Insert: {
          discoverable?: boolean
          phone_hash: string
          user_id: string
        }
        Update: {
          discoverable?: boolean
          phone_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_hashes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_picks: {
        Row: {
          deadline: string
          group_id: string
          id: string
          pick_date: string
          reminded_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          deadline: string
          group_id: string
          id?: string
          pick_date: string
          reminded_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          deadline?: string
          group_id?: string
          id?: string
          pick_date?: string
          reminded_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_picks_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_picks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_prompts: {
        Row: {
          id: string
          language: string
          prompt_date: string
          text: string
        }
        Insert: {
          id?: string
          language?: string
          prompt_date: string
          text: string
        }
        Update: {
          id?: string
          language?: string
          prompt_date?: string
          text?: string
        }
        Relationships: []
      }
      group_members: {
        Row: {
          group_id: string
          joined_at: string
          muted: boolean
          reminders: boolean
          role: string
          user_id: string
        }
        Insert: {
          group_id: string
          joined_at?: string
          muted?: boolean
          reminders?: boolean
          role?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          muted?: boolean
          reminders?: boolean
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_recaps: {
        Row: {
          created_at: string
          days_filmed: number
          group_id: string
          id: string
          kind: 'weekly' | 'yearly' | 'on_this_day'
          moments_count: number
          most_watched_label: string | null
          most_watched_vlog_id: string | null
          period_label: string
          reactions_count: number
          total_days: number
          video_path: string | null
        }
        Insert: {
          created_at?: string
          days_filmed?: number
          group_id: string
          id?: string
          kind: 'weekly' | 'yearly' | 'on_this_day'
          moments_count?: number
          most_watched_label?: string | null
          most_watched_vlog_id?: string | null
          period_label: string
          reactions_count?: number
          total_days?: number
          video_path?: string | null
        }
        Update: {
          created_at?: string
          days_filmed?: number
          group_id?: string
          id?: string
          kind?: 'weekly' | 'yearly' | 'on_this_day'
          moments_count?: number
          most_watched_label?: string | null
          most_watched_vlog_id?: string | null
          period_label?: string
          reactions_count?: number
          total_days?: number
          video_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_recaps_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_streaks: {
        Row: {
          best: number
          current: number
          freezes_left: number
          group_id: string
          last_posted_date: string | null
          updated_at: string
        }
        Insert: {
          best?: number
          current?: number
          freezes_left?: number
          group_id: string
          last_posted_date?: string | null
          updated_at?: string
        }
        Update: {
          best?: number
          current?: number
          freezes_left?: number
          group_id?: string
          last_posted_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_streaks_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: true
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          ai_features_enabled: boolean
          boosted_by: string | null
          clip_seconds: number
          color: string
          created_at: string
          created_by: string | null
          deadline_hour: number
          emoji: string | null
          host_prompted_date: string | null
          id: string
          invite_code: string
          invite_policy: string
          max_clips: number
          name: string
          pick_hour: number
          pick_mode: string
          skips_per_week: number
          timezone: string
        }
        Insert: {
          ai_features_enabled?: boolean
          boosted_by?: string | null
          clip_seconds?: number
          color?: string
          created_at?: string
          created_by?: string | null
          deadline_hour?: number
          emoji?: string | null
          host_prompted_date?: string | null
          id?: string
          invite_code?: string
          invite_policy?: string
          max_clips?: number
          name: string
          pick_hour?: number
          pick_mode?: string
          skips_per_week?: number
          timezone?: string
        }
        Update: {
          ai_features_enabled?: boolean
          boosted_by?: string | null
          clip_seconds?: number
          color?: string
          created_at?: string
          created_by?: string | null
          deadline_hour?: number
          emoji?: string | null
          host_prompted_date?: string | null
          id?: string
          invite_code?: string
          invite_policy?: string
          max_clips?: number
          name?: string
          pick_hour?: number
          pick_mode?: string
          skips_per_week?: number
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_boosted_by_fkey"
            columns: ["boosted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      music_tracks: {
        Row: {
          artist: string
          duration_sec: number
          id: string
          license: string
          mood: string | null
          storage_path: string
          title: string
        }
        Insert: {
          artist: string
          duration_sec: number
          id: string
          license: string
          mood?: string | null
          storage_path: string
          title: string
        }
        Update: {
          artist?: string
          duration_sec?: number
          id?: string
          license?: string
          mood?: string | null
          storage_path?: string
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          id: string
          name: string
          quiet_hours_enabled: boolean
          timezone: string
          username: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          id: string
          name: string
          quiet_hours_enabled?: boolean
          timezone?: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          id?: string
          name?: string
          quiet_hours_enabled?: boolean
          timezone?: string
          username?: string | null
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reactions: {
        Row: {
          created_at: string
          emoji: string
          user_id: string
          vlog_id: string
        }
        Insert: {
          created_at?: string
          emoji: string
          user_id: string
          vlog_id: string
        }
        Update: {
          created_at?: string
          emoji?: string
          user_id?: string
          vlog_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reactions_vlog_id_fkey"
            columns: ["vlog_id"]
            isOneToOne: false
            referencedRelation: "vlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      replies: {
        Row: {
          created_at: string
          id: string
          kind: 'video' | 'selfie'
          storage_path: string
          user_id: string
          vlog_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: 'video' | 'selfie'
          storage_path: string
          user_id: string
          vlog_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: 'video' | 'selfie'
          storage_path?: string
          user_id?: string
          vlog_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "replies_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replies_vlog_id_fkey"
            columns: ["vlog_id"]
            isOneToOne: false
            referencedRelation: "vlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          comment_id: string | null
          created_at: string
          id: string
          reason: string
          reported_user_id: string | null
          reporter_id: string
          vlog_id: string | null
        }
        Insert: {
          comment_id?: string | null
          created_at?: string
          id?: string
          reason: string
          reported_user_id?: string | null
          reporter_id: string
          vlog_id?: string | null
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          id?: string
          reason?: string
          reported_user_id?: string | null
          reporter_id?: string
          vlog_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reports_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reported_user_id_fkey"
            columns: ["reported_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_vlog_id_fkey"
            columns: ["vlog_id"]
            isOneToOne: false
            referencedRelation: "vlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      skips: {
        Row: {
          created_at: string
          id: string
          pick_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          pick_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          pick_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skips_pick_id_fkey"
            columns: ["pick_id"]
            isOneToOne: false
            referencedRelation: "daily_picks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skips_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_badges: {
        Row: {
          badge_code: string
          earned_at: string
          group_id: string
          user_id: string
        }
        Insert: {
          badge_code: string
          earned_at?: string
          group_id: string
          user_id: string
        }
        Update: {
          badge_code?: string
          earned_at?: string
          group_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_badges_badge_code_fkey"
            columns: ["badge_code"]
            isOneToOne: false
            referencedRelation: "badges"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "user_badges_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_badges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vlog_views: {
        Row: {
          user_id: string
          viewed_at: string
          vlog_id: string
        }
        Insert: {
          user_id: string
          viewed_at?: string
          vlog_id: string
        }
        Update: {
          user_id?: string
          viewed_at?: string
          vlog_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vlog_views_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vlog_views_vlog_id_fkey"
            columns: ["vlog_id"]
            isOneToOne: false
            referencedRelation: "vlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          expires_at: string | null
          plan: 'free' | 'plus'
          updated_at: string
          user_id: string
        }
        Insert: {
          expires_at?: string | null
          plan?: 'free' | 'plus'
          updated_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          plan?: 'free' | 'plus'
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      video_jobs: {
        Row: {
          created_at: string
          error: string | null
          group_id: string | null
          id: string
          output_path: string | null
          status: 'queued' | 'processing' | 'done' | 'failed'
          type: 'stitch' | 'subtitles' | 'recap' | 'autoedit'
          updated_at: string
          vlog_id: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          group_id?: string | null
          id?: string
          output_path?: string | null
          status?: 'queued' | 'processing' | 'done' | 'failed'
          type: 'stitch' | 'subtitles' | 'recap' | 'autoedit'
          updated_at?: string
          vlog_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          group_id?: string | null
          id?: string
          output_path?: string | null
          status?: 'queued' | 'processing' | 'done' | 'failed'
          type?: 'stitch' | 'subtitles' | 'recap' | 'autoedit'
          updated_at?: string
          vlog_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "video_jobs_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_jobs_vlog_id_fkey"
            columns: ["vlog_id"]
            isOneToOne: false
            referencedRelation: "vlogs"
            referencedColumns: ["id"]
          },
        ]
      }
      vlogs: {
        Row: {
          caption: string | null
          cover_path: string | null
          duration_sec: number | null
          group_id: string
          id: string
          magic_cut_path: string | null
          pick_id: string
          posted_at: string
          stitched_path: string | null
          subtitles_path: string | null
          subtitles_vtt: string | null
          use_magic_cut: boolean
          user_id: string
        }
        Insert: {
          caption?: string | null
          cover_path?: string | null
          duration_sec?: number | null
          group_id: string
          id?: string
          magic_cut_path?: string | null
          pick_id: string
          posted_at?: string
          stitched_path?: string | null
          subtitles_path?: string | null
          subtitles_vtt?: string | null
          use_magic_cut?: boolean
          user_id: string
        }
        Update: {
          caption?: string | null
          cover_path?: string | null
          duration_sec?: number | null
          group_id?: string
          id?: string
          magic_cut_path?: string | null
          pick_id?: string
          posted_at?: string
          stitched_path?: string | null
          subtitles_path?: string | null
          subtitles_vtt?: string | null
          use_magic_cut?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vlogs_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vlogs_pick_id_fkey"
            columns: ["pick_id"]
            isOneToOne: true
            referencedRelation: "daily_picks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vlogs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      clip_count: { Args: { p_pick_id: string }; Returns: number }
      create_group: {
        Args: { p_color?: string; p_emoji?: string; p_name: string }
        Returns: {
          ai_features_enabled: boolean
          boosted_by: string | null
          clip_seconds: number
          color: string
          created_at: string
          created_by: string | null
          deadline_hour: number
          emoji: string | null
          host_prompted_date: string | null
          id: string
          invite_code: string
          invite_policy: string
          max_clips: number
          name: string
          pick_hour: number
          pick_mode: string
          skips_per_week: number
          timezone: string
        }
        SetofOptions: {
          from: "*"
          to: "groups"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      find_friends: {
        Args: { p_hashes: string[] }
        Returns: {
          avatar_url: string | null
          id: string
          name: string
          username: string | null
        }[]
      }
      group_today: {
        Args: { p_group_id: string }
        Returns: {
          clip_count: number
          deadline: string
          pick_id: string
          picked_user: string
          status: string
        }[]
      }
      host_pick: {
        Args: { p_group_id: string; p_user_id: string }
        Returns: string
      }
      is_group_plus: { Args: { p_group_id: string }; Returns: boolean }
      is_member: { Args: { g: string }; Returns: boolean }
      join_group: { Args: { p_code: string }; Returns: string }
      post_vlog: {
        Args: { p_caption?: string; p_pick_id: string }
        Returns: string
      }
      set_dev_subscription: {
        Args: { p_plan: string; p_days?: number }
        Returns: Json
      }
      set_group_boost: {
        Args: { p_group_id: string; p_boost: boolean }
        Returns: boolean
      }
      skip_turn: {
        Args: { p_pick_id: string }
        Returns: string | null
      }
      username_available: { Args: { p_username: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
