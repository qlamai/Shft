# shft — App Store & Google Play Store Listing Copy

---

## 1. Store Identity & Metadata

### Apple App Store
- **App Name**: `shft: private daily vlog` (24 / 30 chars)
- **Subtitle**: `One friend films every day` (26 / 30 chars)
- **Primary Category**: Social Networking
- **Secondary Category**: Photo & Video
- **Age Rating**: 12+ (Infrequent/Mild Profanity or Crude Humor in private chat)
- **Copyright**: © 2026 shft Inc.

### Google Play Console
- **App Name**: `shft: private daily vlog` (24 / 30 chars)
- **Short Description**: `A private daily vlog for friend groups. One person is picked daily to record.` (79 / 80 chars)
- **Category**: Social / Communication
- **Content Rating**: Everyone (IARC)

---

## 2. Full Description (Apple App Store & Google Play)

```text
shft is a private daily vlog app made exclusively for close friend groups (up to 10 people).

No public profiles. No algorithms. No followers. No strangers. Just you and your closest circle, capturing real life one day at a time.

HOW IT WORKS:
• The Daily Pick: Every morning at 9:00 AM, the server selects one member of your group.
• Up to 10 Clips: That person records up to 10 short clips (max 10 seconds each) throughout their day before 11:59 PM.
• The Group Watches: When posted, the group watches the day back-to-back like stories, leaves comments, and sends reactions.
• Keeps the Streak Alive: Film before midnight to build your group streak and earn milestone badges.

DESIGNED WITH CALM RESTRAINT:
• Pure Black Canvas: Designed like an Apple-grade utility — calm, premium, and zero visual clutter.
• Creative Tools: Magic Cut auto-editing, automated subtitles in English and Hindi, ambient background music, and voiceovers.
• Weekly Recap & Yearly Wrapped: Look back on the week every Sunday at 8:00 PM with automated highlights.
• Privacy by Design: Your videos are strictly isolated with Postgres Row Level Security. Contact discovery uses SHA-256 local device hashing—your raw phone number is never uploaded.

shft+:
Upgrade to shft+ for a full 365-day archive, 1080p video exports, and Group Boost (unlocks shft+ features for all 10 friends in your group).

Subscriptions renew automatically unless canceled at least 24 hours before the end of the current period in your App Store / Google Play account settings.

Privacy Policy: https://shft.app/privacy
Terms of Service: https://shft.app/terms
Community Guidelines: https://shft.app/guidelines
Support: https://shft.app/support
```

---

## 3. Keywords (Apple App Store — 100 Characters Max)

```text
private,vlog,friends,daily,camera,group,video,stories,streak,diary,memory,journal,quiet,social
```
*(93 / 100 characters)*

---

## 4. App Store URLs
- **Support URL**: `https://shft.app/support`
- **Marketing URL**: `https://shft.app`
- **Privacy Policy URL**: `https://shft.app/privacy`
- **Terms of Use URL**: `https://shft.app/terms`

---

## 5. Google Play Data Safety Answers

| Question | Answer | Details |
| :--- | :--- | :--- |
| **Does your app collect or share user data?** | Yes | Data is collected for core app functionality and encrypted in transit. |
| **Is data shared with third parties?** | **No** | shft never sells or shares user data with advertisers or third parties. |
| **Can users request data deletion?** | **Yes** | Instant in-app "Delete Account" button deletes all profile, clip, and group data permanently. |
| **Data Types Collected**: | | |
| • *Personal info* | Name, Phone number | Phone numbers are hashed locally via SHA-256 for optional friend discovery. |
| • *Photos and videos* | Videos, Photos | User-recorded clips and thumbnails, protected by Row Level Security. |
| • *Audio* | Voice recordings | Optional voiceover audio attached to clips. |
| • *App activity* | User interactions | Group streaks and view timestamps. |
| • *App info & performance* | Diagnostics | Optional anonymous crash logs via Sentry. |
| • *Device or other IDs* | Device identifiers | Expo Push Notification push tokens. |
| **Security Practices**: | | Data encrypted in transit using HTTPS/TLS 1.3 and at rest in Supabase Storage. |

---

## 6. iOS App Privacy Nutrition Label Answers

- **Data Used to Track You**: None (shft does not track users across other apps or websites).
- **Data Linked to You**:
  - Contact Info (Phone number, Name)
  - User Content (Photos or Videos, Audio Data)
  - Identifiers (User ID, Device ID)
- **Data Not Linked to You**:
  - Diagnostics (Crash data, Performance data)
