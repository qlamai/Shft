// src/lib/i18n.ts
// Lightweight, zero-dependency typed translation system for shft.
// Complete English (en) and Hindi (hi) dictionaries covering all primary flows.

import { useAppStore } from '@/store/useAppStore';

export type SupportedLanguage = 'en' | 'hi';

export const DICTIONARY = {
  en: {
    // ── Common ──
    app_name: 'shft',
    cancel: 'Cancel',
    save: 'Save',
    done: 'Done',
    back: '‹ Back',
    loading: 'Loading...',
    try_again: 'Try again',
    error: 'Something went wrong',
    close: 'Close',
    delete: 'Delete',
    edit: 'Edit',
    continue: 'Continue',
    confirm: 'Confirm',
    got_it: 'Got it',
    now: 'Now',
    today: 'Today',
    yesterday: 'Yesterday',

    // ── Tabs ──
    tab_today: 'Today',
    tab_camera: 'Camera',
    tab_you: 'You',
    tab_groups: 'Groups',
    tab_profile: 'Profile',

    // ── Today Feed ──
    today_title: 'TODAY',
    today_all_caught_up: 'All caught up',
    today_no_groups: 'No groups yet',
    today_no_groups_desc:
      'Join a friend group with a 6-letter invite code, or create your own.',
    today_join_or_create: 'Join or create group',
    today_groups_header: 'GROUPS',
    today_new_group: 'New Group',
    today_join_with_code: 'Join with a Code',
    today_recaps_header: 'RECAPS',
    today_this_week_in: 'This week in {group}',
    today_on_this_day_header: 'ON THIS DAY',
    today_one_week_ago: 'One week ago today',
    today_one_year_ago: 'One year ago today',
    today_you_were_picked: 'You are picked for today',
    today_you_were_picked_desc:
      'Record up to 10 short clips before midnight.',
    today_start_filming: 'Start filming',
    today_continue_filming: 'Continue filming',
    today_filming: 'Filming',
    today_filmed: 'Filmed',
    today_watch_vlog: 'Watch',
    today_waiting: 'Waiting',
    today_missed: 'Missed',
    today_reveal_pick: 'Who was picked?',
    today_reveal_tap: 'Tap to reveal',
    today_someone_filming: '{name} is filming today',
    today_posted_clips: '{count} clips',
    today_one_clip: '1 clip',
    today_author_day_watched: "{name}'s day · watched",

    // ── Reveal Screen ──
    reveal_title: "TODAY'S PICK",
    reveal_subtitle: 'Every day at 9:00 AM, one person is chosen.',
    reveal_tap_instruction: 'Tap the card to reveal who films today',
    reveal_you: "It's you!",
    reveal_friend: '{name} is filming today',
    reveal_prompt_heading: "TODAY'S PROMPT",
    reveal_deadline: 'Deadline: 11:59 PM tonight',
    reveal_record_button: 'Record today’s vlog',
    reveal_pass_turn: 'Pass turn (3 left this month)',
    reveal_pass_heading: 'Pass today’s filming?',
    reveal_pass_desc:
      'The server will immediately pick another friend in your group.',
    reveal_confirm_pass: 'Pass to someone else',

    // ── Camera & Review ──
    camera_hold_to_record: 'Hold to record',
    camera_release_to_stop: 'Release to stop',
    camera_flip_hint: 'Double tap to flip camera',
    camera_torch: 'Torch',
    camera_clip_count: 'Clip {current} of {max}',
    camera_review: 'Review ({count})',
    camera_gallery: 'Add from gallery',
    camera_prompt_pill: "Today's prompt: {prompt}",
    camera_max_clips_reached: 'Max 10 clips reached',
    camera_permission_required: 'Camera and microphone access is required to record.',
    camera_not_your_day: 'Not your day. Tomorrow, it could be.',

    // ── Review Screen ──
    review_title: 'Review Vlog',
    review_post_vlog: 'Post Vlog',
    review_caption_placeholder: 'Add a caption...',
    review_add_music: 'Music',
    review_music_selected: 'Music: {title}',
    review_add_text: 'Text',
    review_voiceover: 'Voiceover',
    review_uploading: 'Uploading clips...',
    review_almost_done: 'Almost ready...',
    review_upload_failed: 'Upload failed. Tap to retry.',
    review_retry_button: 'Retry upload',
    review_delete_clip: 'Delete clip',

    // ── Vlog Playback ──
    vlog_reaction_sent: 'Reaction sent',
    vlog_add_comment: 'Add a comment...',
    vlog_post_comment: 'Post',
    vlog_comments: 'Comments',
    vlog_replies: 'Replies',
    vlog_viewers: 'Viewers',
    vlog_cc_on: 'Subtitles on',
    vlog_cc_off: 'Subtitles off',
    vlog_magic_cut_on: 'Magic Cut on',
    vlog_magic_cut_off: 'Magic Cut off',
    vlog_video_reply: 'Video reply',
    vlog_selfie_reply: 'Selfie reply',

    // ── Groups & Group Detail ──
    group_tab_days: 'Days',
    group_tab_people: 'People',
    group_invite_friend: 'Invite friend',
    group_streak_label: '{count} day streak',
    group_one_day_streak: '1 day streak',
    group_recap: 'Weekly Recap',
    group_empty_days: 'No days yet. Tomorrow at 9:00, someone is chosen.',
    group_leave: 'Leave group',
    group_settings: 'Group settings',
    group_member_count: '{count} members',
    group_owner_badge: 'Owner',

    // ── Profile Screen ──
    profile_title: 'Profile',
    profile_edit_name: 'Edit name',
    profile_edit_profile: 'Edit profile',
    profile_plus_features_summary: 'Unlimited groups, 1080p, full archive',
    profile_language: 'Language',
    profile_language_en: 'English',
    profile_language_hi: 'हिन्दी (Hindi)',
    profile_subscription: 'shft+ Subscription',
    profile_plus_active: 'shft+ Active',
    profile_upgrade_plus: 'Upgrade to shft+',
    profile_notifications: 'Notifications',
    profile_sign_out: 'Sign out',
    profile_version: 'Version {version}',
    profile_quiet_hours: 'Quiet hours',
    profile_quiet_hours_sub: 'Silence non-urgent alerts from 11 PM to 8 AM',
    profile_settings: 'Settings',
    profile_friends_header: 'FRIENDS',
    profile_allow_discovery: 'Allow friends with my number to find me',
    profile_find_from_contacts: 'Find friends from contacts',
    profile_contacts_hashed: 'Phone numbers are hashed on your device',
    profile_milestones_header: 'MILESTONES',
    profile_developer_header: 'Developer',
    profile_design_gallery: 'Design gallery',
    profile_design_gallery_sub: 'Review every component in every state',
    profile_log_out: 'Log out',

    // ── Settings Screen ──
    settings_title: 'Settings',
    settings_account: 'ACCOUNT',
    settings_preferences: 'PREFERENCES',
    settings_language: 'Language',
    settings_reduce_motion: 'Reduce Motion',
    settings_reduce_motion_desc: 'Minimise animations and transitions',
    settings_sounds: 'App Sounds',
    settings_quiet_hours: 'Quiet Hours (11 PM - 8 AM)',
    settings_clear_cache: 'Clear Video Cache',
    settings_cache_cleared: 'Video cache cleared ({size} freed)',
    settings_privacy: 'Privacy & Analytics',
    settings_delete_account: 'Delete Account',

    // ── shft+ Paywall ──
    plus_title: 'shft+',
    plus_subtitle: 'For close friend groups that never miss a day.',
    plus_feature_archive: '365-day archive (Free: 90 days)',
    plus_feature_boost: 'Group Boost (unlocks for all 10 friends)',
    plus_feature_wrapped: 'Yearly Wrapped & HD stitching',
    plus_continue: 'Continue',
    plus_restore: 'Restore purchases',
    plus_terms: 'Recurring billing. Cancel anytime in App Store / Play Store.',
    plus_monthly_price: '₹99 / month',
    plus_yearly_price: '₹799 / year (₹66.58 / mo)',
  },

  hi: {
    // ── Common ──
    app_name: 'shft',
    cancel: 'रद्द करें',
    save: 'सहेजें',
    done: 'हो गया',
    back: '‹ पीछे',
    loading: 'लोड हो रहा है...',
    try_again: 'फिर से कोशिश करें',
    error: 'कुछ गलत हो गया',
    close: 'बंद करें',
    delete: 'हटाएं',
    edit: 'बदलें',
    continue: 'आगे बढ़ें',
    confirm: 'पुष्टि करें',
    got_it: 'समझ गया',
    now: 'अभी',
    today: 'आज',
    yesterday: 'कल',

    // ── Tabs ──
    tab_today: 'आज',
    tab_camera: 'कैमरा',
    tab_you: 'आप',
    tab_groups: 'ग्रुप्स',
    tab_profile: 'प्रोफ़ाइल',

    // ── Today Feed ──
    today_title: 'आज',
    today_all_caught_up: 'सब देख लिया',
    today_no_groups: 'कोई ग्रुप नहीं है',
    today_no_groups_desc:
      '6-अक्षरों के इनवाइट कोड से दोस्तों के ग्रुप में जुड़ें या अपना नया ग्रुप बनाएं।',
    today_join_or_create: 'ग्रुप बनाएं या जुड़ें',
    today_groups_header: 'ग्रुप्स',
    today_new_group: 'नया ग्रुप',
    today_join_with_code: 'कोड से जुड़ें',
    today_recaps_header: 'रीकैप्स',
    today_this_week_in: '{group} का इस हफ़्ते का रीकैप',
    today_on_this_day_header: 'आज के दिन',
    today_one_week_ago: 'एक हफ़्ते पहले आज',
    today_one_year_ago: 'एक साल पहले आज',
    today_you_were_picked: 'आज आपकी बारी है',
    today_you_were_picked_desc:
      'रात 11:59 से पहले 10 छोटी क्लिप्स रिकॉर्ड करें।',
    today_start_filming: 'रिकॉर्डिंग शुरू करें',
    today_continue_filming: 'शूटिंग जारी रखें',
    today_filming: 'शूटिंग जारी',
    today_filmed: 'अपलोड हो गया',
    today_watch_vlog: 'देखें',
    today_waiting: 'इंतज़ार',
    today_missed: 'छूट गया',
    today_reveal_pick: 'आज किसकी बारी है?',
    today_reveal_tap: 'देखने के लिए टैप करें',
    today_someone_filming: 'आज {name} व्लॉग बना रहा है',
    today_posted_clips: '{count} क्लिप्स',
    today_one_clip: '1 क्लिप',
    today_author_day_watched: '{name} का दिन · देखा गया',

    // ── Reveal Screen ──
    reveal_title: 'आज का व्लॉगर',
    reveal_subtitle: 'हर सुबह 9:00 बजे, ग्रुप से एक सदस्य चुना जाता है।',
    reveal_tap_instruction: 'कार्ड पर टैप करके देखें आज किसकी बारी है',
    reveal_you: 'आपकी बारी है!',
    reveal_friend: 'आज {name} व्लॉग बनाएगा',
    reveal_prompt_heading: 'आज का विषय',
    reveal_deadline: 'समय सीमा: आज रात 11:59 बजे',
    reveal_record_button: 'आज का व्लॉग रिकॉर्ड करें',
    reveal_pass_turn: 'पास करें (इस महीने 3 बाकी)',
    reveal_pass_heading: 'आज की बारी छोड़ना चाहते हैं?',
    reveal_pass_desc:
      'सर्वर तुरंत ग्रुप के किसी अन्य दोस्त को चुन लेगा।',
    reveal_confirm_pass: 'किसी और को सौंपें',

    // ── Camera & Review ──
    camera_hold_to_record: 'रिकॉर्ड करने के लिए दबाकर रखें',
    camera_release_to_stop: 'रोकने के लिए छोड़ें',
    camera_flip_hint: 'कैमरा बदलने के लिए डबल टैप करें',
    camera_torch: 'फ़्लैश',
    camera_clip_count: 'क्लिप {current} / {max}',
    camera_review: 'देखें ({count})',
    camera_gallery: 'गैलरी से जोड़ें',
    camera_prompt_pill: 'आज का विषय: {prompt}',
    camera_max_clips_reached: 'अधिकतम 10 क्लिप्स पूरी हो गईं',
    camera_permission_required: 'रिकॉर्डिंग के लिए कैमरा और माइक्रोफ़ोन की अनुमति आवश्यक है।',
    camera_not_your_day: 'आज आपकी बारी नहीं है। कल हो सकती है।',

    // ── Review Screen ──
    review_title: 'व्लॉग जांचें',
    review_post_vlog: 'व्लॉग पोस्ट करें',
    review_caption_placeholder: 'कुछ लिखें...',
    review_add_music: 'म्यूज़िक',
    review_music_selected: 'म्यूज़िक: {title}',
    review_add_text: 'टेक्स्ट',
    review_voiceover: 'आवाज़ जोड़ें',
    review_uploading: 'क्लिप्स अपलोड हो रही हैं...',
    review_almost_done: 'बस हो गया...',
    review_upload_failed: 'अपलोड विफल रहा। फिर प्रयास करें।',
    review_retry_button: 'फिर से अपलोड करें',
    review_delete_clip: 'क्लिप हटाएं',

    // ── Vlog Playback ──
    vlog_reaction_sent: 'रिएक्शन भेजा गया',
    vlog_add_comment: 'कमेंट करें...',
    vlog_post_comment: 'भेजें',
    vlog_comments: 'कमेंट्स',
    vlog_replies: 'जवाब',
    vlog_viewers: 'दर्शक',
    vlog_cc_on: 'सबटाइटल चालू',
    vlog_cc_off: 'सबटाइटल बंद',
    vlog_magic_cut_on: 'मैजिक कट चालू',
    vlog_magic_cut_off: 'मैजिक कट बंद',
    vlog_video_reply: 'वीडियो जवाब',
    vlog_selfie_reply: 'सेल्फ़ी जवाब',

    // ── Groups & Group Detail ──
    group_tab_days: 'दिन',
    group_tab_people: 'सदस्य',
    group_invite_friend: 'दोस्त को जोड़ें',
    group_streak_label: '{count} दिन की स्ट्रीक',
    group_one_day_streak: '1 दिन की स्ट्रीक',
    group_recap: 'वीकली रीकैप',
    group_empty_days: 'अभी कोई दिन नहीं है। कल सुबह 9:00 बजे किसी को चुना जाएगा।',
    group_leave: 'ग्रुप छोड़ें',
    group_settings: 'ग्रुप सेटिंग्स',
    group_member_count: '{count} सदस्य',
    group_owner_badge: 'मालिक',

    // ── Profile Screen ──
    profile_title: 'प्रोफ़ाइल',
    profile_edit_name: 'नाम बदलें',
    profile_edit_profile: 'प्रोफ़ाइल संपादित करें',
    profile_plus_features_summary: 'असीमित ग्रुप्स, 1080p, पूरा आर्काइव',
    profile_language: 'भाषा',
    profile_language_en: 'English',
    profile_language_hi: 'हिन्दी (Hindi)',
    profile_subscription: 'shft+ सब्सक्रिप्शन',
    profile_plus_active: 'shft+ सक्रिय है',
    profile_upgrade_plus: 'shft+ में अपग्रेड करें',
    profile_notifications: 'सूचनाएं',
    profile_sign_out: 'साइन आउट',
    profile_version: 'वर्शन {version}',
    profile_quiet_hours: 'शांत समय',
    profile_quiet_hours_sub: 'रात 11 बजे से सुबह 8 बजे तक सूचनाएं बंद रखें',
    profile_settings: 'सेटिंग्स',
    profile_friends_header: 'दोस्त',
    profile_allow_discovery: 'मेरे नंबर वाले दोस्तों को मुझे ढूंढने दें',
    profile_find_from_contacts: 'फ़ोन कॉन्टैक्ट्स से दोस्तों को जोड़ें',
    profile_contacts_hashed: 'फ़ोन नंबर केवल आपके डिवाइस पर हैश होते हैं',
    profile_milestones_header: 'उपलब्धियां',
    profile_developer_header: 'डेवलपर',
    profile_design_gallery: 'डिज़ाइन गैलरी',
    profile_design_gallery_sub: 'सभी कंपोनेंट्स की जांच करें',
    profile_log_out: 'लॉग आउट',

    // ── Settings Screen ──
    settings_title: 'सेटिंग्स',
    settings_account: 'अकाउंट',
    settings_preferences: 'पसंद',
    settings_language: 'भाषा',
    settings_reduce_motion: 'मोशन कम करें',
    settings_reduce_motion_desc: 'एनिमेशन और ट्रांज़िशन को न्यूनतम करें',
    settings_sounds: 'ऐप साउंड्स',
    settings_quiet_hours: 'शांत समय (रात 11 बजे - सुबह 8 बजे)',
    settings_clear_cache: 'वीडियो कैश साफ़ करें',
    settings_cache_cleared: 'वीडियो कैश साफ़ किया गया ({size} मुक्त)',
    settings_privacy: 'प्राइवेसी और एनालिटिक्स',
    settings_delete_account: 'अकाउंट हटाएं',

    // ── shft+ Paywall ──
    plus_title: 'shft+',
    plus_subtitle: 'उन ख़ास दोस्तों के लिए जो एक भी दिन नहीं चूकते।',
    plus_feature_archive: '365 दिन का पूरा आर्काइव (फ्री: 90 दिन)',
    plus_feature_boost: 'ग्रुप बूस्ट (सभी 10 दोस्तों के लिए अनलॉक)',
    plus_feature_wrapped: 'ईयरली रैप्ड और एचडी वीडियो',
    plus_continue: 'आगे बढ़ें',
    plus_restore: 'खरीदारी बहाल करें',
    plus_terms: 'सदस्यता कभी भी ऐप स्टोर / प्ले स्टोर में रद्द करें।',
    plus_monthly_price: '₹99 / महीना',
    plus_yearly_price: '₹799 / साल (₹66.58 / माह)',
  },
} as const;

export type TranslationKey = keyof (typeof DICTIONARY)['en'];

/**
 * Format string with {param} replacement
 */
function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key) => {
    return params[key] !== undefined ? String(params[key]) : `{${key}}`;
  });
}

/**
 * Direct lookup using current persisted language from useAppStore.
 * Works outside React components as well.
 */
export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  let lang: SupportedLanguage = 'en';
  try {
    lang = useAppStore.getState().language;
  } catch {}

  const dict = DICTIONARY[lang] ?? DICTIONARY.en;
  const raw = (dict as Record<string, string>)[key] ?? (DICTIONARY.en as Record<string, string>)[key] ?? key;
  return interpolate(raw, params);
}

/**
 * React hook that returns { t, language, setLanguage } and causes re-render when language changes.
 */
export function useTranslation() {
  const language = useAppStore((state) => state.language);
  const setLanguage = useAppStore((state) => state.setLanguage);

  const translate = (key: TranslationKey, params?: Record<string, string | number>) => {
    const dict = DICTIONARY[language] ?? DICTIONARY.en;
    const raw = (dict as Record<string, string>)[key] ?? (DICTIONARY.en as Record<string, string>)[key] ?? key;
    return interpolate(raw, params);
  };

  return {
    t: translate,
    language,
    setLanguage,
  };
}
