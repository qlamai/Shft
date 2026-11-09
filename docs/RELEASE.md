# shft — Closed Beta & Release Playbook

**Version: 1.0.0**  
**Bundle Identifier / Package:** `com.shft.app`  

This document describes how to build, test, and release the shft closed beta for Android and iOS using EAS (Expo Application Services).

---

## 1. Prerequisites
Ensure you have the EAS CLI installed and you are logged into your Expo account:
```powershell
npm install -g eas-cli
npx eas login
npx eas whoami
```

Link the project if not already linked:
```powershell
npx eas project:init
```

---

## 2. Environment Variables & Secrets
Ensure these environment variables are set in your local `.env` and configured in EAS Secrets for cloud builds:

```powershell
npx eas secret:create --name EXPO_PUBLIC_SUPABASE_URL --value "https://aiqcxtixbbrmboowrxyg.supabase.co" --type string
npx eas secret:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "<your_anon_key>" --type string
npx eas secret:create --name EXPO_PUBLIC_SENTRY_DSN --value "<your_sentry_dsn>" --type string
npx eas secret:create --name EXPO_PUBLIC_POSTHOG_KEY --value "<your_posthog_key>" --type string
```

---

## 3. Build Profiles (eas.json)

| Profile | Target | Artifact | Use Case |
| :--- | :--- | :--- | :--- |
| **`development`** | Android / iOS | Dev Client APK / .app | Debugging native code with hot reload |
| **`preview`** | Android / iOS | Standalone **APK** / Ad-hoc IPA | Direct install on Android phones for internal closed beta testers |
| **`production`** | Android / iOS | **AAB** / App Store IPA | Google Play Console Closed Testing track & Apple TestFlight |

---

## 4. Building the Closed Beta

### A. Direct Install APK (Fastest for testing on Android phone)
To build an installable Android `.apk` file that testers can install directly without Google Play:
```powershell
npx eas build --platform android --profile preview
```
*When the build finishes, EAS will output a download link and a QR code you can scan on your phone to install.*

### B. Google Play Console Closed Testing Track (.aab)
To build an Android App Bundle (`.aab`) for Google Play Closed Testing:
```powershell
npx eas build --platform android --profile production
```
Once built:
1. Download the `.aab` from your Expo dashboard.
2. Go to **Google Play Console → Select shft → Testing → Closed testing**.
3. Create a new release, upload the `.aab`, write release notes, and roll out to your closed testers email list.

### C. iOS TestFlight (Production Profile)
To build and submit to Apple TestFlight:
```powershell
npx eas build --platform ios --profile production --auto-submit
```

---

## 5. Local Prebuild Verification (Optional)
If you want to verify Android native code generation locally before triggering cloud builds:
```powershell
npx expo prebuild --clean
```

---

## 6. Closed Beta Testing Checklist
Before inviting external testers:
1. [ ] **First-post gate**: New user sees Community Guidelines on first post and can agree.
2. [ ] **Camera 10-clip limit**: Record button dims and prevents an 11th clip.
3. [ ] **Native streaming uploads**: Clips upload reliably without thread freeze.
4. [ ] **Stories player gestures**: Tap left/right to navigate, hold to pause, swipe down to close, swipe up for comments.
5. [ ] **Reporting & Blocking**: "…" menu allows reporting content with 24-hr review guarantee and blocking abusive users.
6. [ ] **Offline Bar**: Airplane mode reveals top graphite offline indicator banner.
7. [ ] **Account Deletion**: User can type `DELETE` in Settings to permanently purge their account and data.

