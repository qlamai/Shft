# shft — Store Release & Operations Playbook

**Version: 1.0.0**  
**Bundle Identifier / Package:** `com.shft.app`  
**Android versionCode:** `1`  
**iOS buildNumber:** `1`  
**Runtime Policy:** `appVersion`

This document describes how to deploy the backend services, stitcher video worker, web invite links, and build/submit the native client binaries for `shft` on Android (Google Play Console) and iOS (Apple App Store / TestFlight).

---

## 0. Backend & Infrastructure Deployment

### A. Supabase Database & Migrations
Ensure all migrations (`0001` through `0007`) and the consolidated schema verification are applied to your Supabase project:
```powershell
# Link your remote Supabase project
npx supabase link --project-ref aiqcxtixbbrmboowrxyg

# Apply all database migrations
npx supabase db push

# Run the idempotent verification script to verify all tables, RLS policies, and RPCs
npx supabase db execute --file supabase/VERIFY_ALL.sql
```

### B. Supabase Edge Functions Deployment
Deploy the serverless Edge Functions for daily picks, reminder push notifications, AI weekly recaps, storage lifecycles, and RevenueCat webhooks:
```powershell
npx supabase functions deploy daily-pick --no-verify-jwt
npx supabase functions deploy send-reminders --no-verify-jwt
npx supabase functions deploy notify-picked --no-verify-jwt
npx supabase functions deploy weekly-recap --no-verify-jwt
npx supabase functions deploy storage-lifecycle --no-verify-jwt
npx supabase functions deploy revenuecat-webhook --no-verify-jwt
```

### C. Video Stitcher Worker (Docker on Render / Railway / Fly.io)
The worker processes multi-clip stitching, ambient music mixing, and AI subtitles in the cloud:
```powershell
# Build Docker image locally to test
docker build -t shft-video-worker ./worker

# Deploy to Render / Railway / Fly.io:
# Provide these environment variables to the container:
# - SUPABASE_URL=https://aiqcxtixbbrmboowrxyg.supabase.co
# - SUPABASE_SERVICE_ROLE_KEY=<service_role_secret>
# - OPENAI_API_KEY=<openai_whisper_api_key>
# - PORT=8080
```

### D. Web Landing Page & Invite Links (Vercel / Netlify)
The static web directory (`web/`) hosts smart redirect pages for `https://shft.app/j/{code}` and `/.well-known/apple-app-site-association` / `assetlinks.json`:
```powershell
cd web
npx vercel --prod
# Or: npx netlify deploy --prod --dir=.
```

---

## 1. Prerequisites
Ensure you have the EAS CLI installed and you are logged into your Expo account:
```powershell
npm install -g eas-cli
npx eas login
npx eas whoami
```

Verify your project linkage:
```powershell
npx eas project:init
```

---

## 2. Environment Variables & EAS Secrets
Ensure these environment variables are set in your local `.env` and uploaded to EAS Secrets for remote cloud builds:

```powershell
npx eas secret:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://aiqcxtixbbrmboowrxyg.supabase.co" --type string
npx eas secret:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "<your_anon_key>" --type string
npx eas secret:create --name EXPO_PUBLIC_SENTRY_DSN --value "<your_sentry_dsn>" --type string
npx eas secret:create --name EXPO_PUBLIC_POSTHOG_KEY --value "<your_posthog_key>" --type string
```

---

## 3. Build Profiles (`eas.json`)

| Profile | Channel | Target | Artifact | Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **`development`** | — | Android / iOS | Dev Client APK / .app | Debugging native code with hot reload |
| **`preview`** | `preview` | Android / iOS | Standalone **APK** / Ad-hoc IPA | Direct install on Android phones for internal closed beta testers |
| **`production`** | `production` | Android / iOS | **AAB** / App Store IPA | Google Play Console & Apple App Store / TestFlight |

---

## 4. Building Binaries (`eas build`)

### A. Android Internal Testing APK (`preview`)
Build an installable `.apk` file for direct phone side-loading without Google Play:
```powershell
npx eas build --platform android --profile preview
```
*When complete, scan the terminal QR code or open the download link directly on your phone.*

### B. Google Play Store Release (`production`)
Build an Android App Bundle (`.aab`) signed for Google Play:
```powershell
npx eas build --platform android --profile production
```

### C. Apple App Store / TestFlight Release (`production`)
Build an iOS IPA signed with Apple Distribution Certificates:
```powershell
npx eas build --platform ios --profile production
```

---

## 5. Submitting to App Stores (`eas submit`)

### A. Google Play Console Submission
Submit the latest production `.aab` to Google Play Console:
```powershell
npx eas submit --platform android --profile production
```
*(Optionally provide `--track closed` or `--track internal` to direct the upload to a specific test track).*

### B. Apple App Store Submission
Submit the latest iOS build to TestFlight & App Store Connect:
```powershell
npx eas submit --platform ios --profile production
```

### Combined Single-Command Build & Submit:
```powershell
# Android production build + submit
npx eas build --platform android --profile production --auto-submit

# iOS production build + submit
npx eas build --platform ios --profile production --auto-submit
```

---

## 6. Over-The-Air (OTA) Updates (`expo-updates` / EAS Update)

`shft` is configured with `runtimeVersion: { "policy": "appVersion" }`. When you push an OTA update, devices running that binary version receive the update silently in the background on next launch without needing store review.

### A. Push Update to Production
```powershell
npx eas update --branch production --message "Fix: Smooth thumbnail upload fallback"
```

### B. Push Update to Preview Testers
```powershell
npx eas update --branch preview --message "Feature: UI polish on review day"
```

### C. Viewing Active Deployments
```powershell
npx eas update:list
```

---

## 7. Decision Matrix: OTA Update vs. New Store Binary Build

Use this guide to determine whether your changes can be deployed immediately via OTA or require a new `eas build` and store review submission:

| Change Type | Can Use OTA? (`eas update`) | Requires Full Binary Build? (`eas build`) |
| :--- | :---: | :---: |
| **JavaScript / TypeScript logic changes** | ✅ Yes | ❌ No |
| **React components & UI layout updates** | ✅ Yes | ❌ No |
| **Zustand stores, cache rules, hooks** | ✅ Yes | ❌ No |
| **Styles, colors, typography, margins** | ✅ Yes | ❌ No |
| **Bundled static assets (PNGs, icons in src)** | ✅ Yes | ❌ No |
| **Bug fixes in Supabase API calls / queries** | ✅ Yes | ❌ No |
| **Adding or upgrading a native module** (e.g. `npx expo install ...`) | ❌ No | ✅ **Yes** |
| **Updating Expo SDK** (e.g. SDK 58 → 59) | ❌ No | ✅ **Yes** |
| **Modifying permissions or plugins in `app.json`** | ❌ No | ✅ **Yes** |
| **Modifying App Icon, Splash, or Adaptive Icons** | ❌ No | ✅ **Yes** |
| **Bumping `versionCode` or `buildNumber`** | ❌ No | ✅ **Yes** |

> [!IMPORTANT]
> If you publish an OTA update containing native API calls that do not exist in the installed native binary, the app will throw a fatal error. Always create a new binary build when adding or changing native dependencies.

---

## 8. Store Release Verification Checklist
Before rolling out 1.0.0 to 100% of users:
1. [ ] **9:00 AM Reveal Screen**: Banner appears for picked user; camera unlocks.
2. [ ] **Multi-clip Limit**: Exact 10-moment cap enforced; no 11th clip can be recorded.
3. [ ] **Video Bitrate**: Viewfinder records 720p @ 2 Mbps (~2.5 MB per 10s clip).
4. [ ] **Live Upload Progress**: Overlay shows granular byte progress from `10%` to `100%`.
5. [ ] **Resilient Thumbnails**: `.jpg` uploads reliably through documentDirectory copy and base64 fallback.
6. [ ] **Gestures & Player**: Hold to pause, tap right/left, swipe down to dismiss, swipe up for comments.
7. [ ] **Safety & Moderation**: "…" menu allows Reporting (24-hr guarantee) and Blocking (instant hide).
8. [ ] **Account Deletion**: User can type `DELETE` in Settings to wipe all data.
9. [ ] **Offline Bar**: Offline banner surfaces in airplane mode.
