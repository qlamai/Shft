
---

## PROJECT RULES (paste first, every time)

```text
PROJECT RULES — shft. Read and follow these before every task.

PRODUCT: shft is a private daily vlog app for friend groups (max 10 people per group). Every day at 9:00 AM India time the SERVER picks one member per group. That person records up to 10 short clips (max 10 seconds each) before 11:59 PM and posts them. The group watches the clips back to back like Instagram Stories, reacts and comments. No public profiles, no followers, no strangers.

TECH STACK (do not change without asking me): Expo (latest stable SDK) + React Native + TypeScript (strict), Expo Router, Supabase (Auth, Postgres with Row Level Security, Storage, Edge Functions, Cron), expo-camera, expo-video, react-native-reanimated, react-native-gesture-handler, expo-haptics, expo-blur, expo-image, expo-linear-gradient, @tanstack/react-query, zustand, @gorhom/bottom-sheet, expo-notifications. Always install packages with "npx expo install".

DESIGN (the Steve Jobs standard — simple, calm, premium, like an Apple app): Black canvas #000000. Surfaces #1C1C1E and #2C2C2E. Text #FFFFFF, secondary #8E8E93. ONE accent: amber #FF9F0A, used ONLY to mean "today / live". Red #FF3B30 ONLY while recording or for destructive actions. Green #30D158 ONLY for switches that are on. NO gradients, NO emoji in the UI, NO confetti, NO cartoons or illustrations, NO drop shadows, NO bouncy animations. Typography does the work: iOS system font (SF Pro), Inter on Android; Large title 34 bold with tight tracking, Body 17, Footnote 13; tabular numbers for timers. 8-point grid, 20-point screen margins, corners 12 (buttons, rows) / 20 (cards) / 28 (sheets). Exactly ONE primary action per screen: a white pill button with black text. Bars and sheets are frosted black (expo-blur). Motion 200–450 ms, ease-in-out or springs with no overshoot. Pressed = opacity 0.6 + scale 0.98 + selection haptic. Copy is short and calm, sentence case, no exclamation marks. Every list: quiet shimmer while loading, a one-line empty state, "Couldn't load." + Try again on error. Touch targets at least 44x44. Use ONLY the tokens in src/theme.

SECURITY: The app never picks people, never writes to daily_picks, and never inserts into vlogs directly. It calls the RPC functions (create_group, join_group, post_vlog, group_today, username_available). Never put the Supabase service_role key in the app. Only EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY go in .env.

CODE: Screens in app/, components in src/components/, data hooks in src/hooks/, ALL Supabase calls in src/lib/api.ts. No "any". Small files. Friendly toasts for errors.

PROCESS: Show me an implementation plan first. Do not add packages I didn't ask for. Do not delete or rewrite working features outside this step. At the end, list every file you changed and tell me exactly how to test it on my phone.
```
