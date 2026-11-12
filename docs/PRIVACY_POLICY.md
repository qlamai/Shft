# Privacy Policy for shft

**Last Updated: November 8, 2026**

Welcome to **shft** ("we", "our", or "us"). We built shft as an intimate, private daily vlog app designed exclusively for close friend groups (maximum 10 members per group). There are no public profiles, no followers, no algorithmic feeds, and no strangers. 

This Privacy Policy explains how we collect, use, store, and protect your information when you use the shft mobile application.

---

### 1. Age Requirement (13 and Older)
shft is strictly intended for individuals who are at least **13 years of age**. We do not knowingly collect personal information from children under 13. If you believe a child under 13 has provided personal data to shft, please contact us immediately at **tapinggamer6@gmail.com**, and we will delete the account and associated data promptly.

---

### 2. Information We Collect
We collect only the minimum information necessary to provide the service:
- **Account & Profile Information**: Your email address, full name, username, and profile picture (avatar).
- **User-Generated Content**: Short daily video clips (up to 10 seconds each, maximum 10 clips per day), captions, reactions, and comments you share within your private groups.
- **Push Notification Tokens**: Device push tokens used solely to notify you when you are picked, when a group member posts, or when members react to your vlog.
- **Technical & Diagnostics Data**: Basic crash reports, device model, and operating system version to troubleshoot issues and maintain app stability.

---

### 3. How We Use Your Information
We use your information exclusively to:
- Authenticate your account and verify group memberships.
- Select the daily vlog creator at 9:00 AM India Standard Time via automated server cron.
- Securely store and stream daily video clips to members of your private group.
- Send critical notifications (daily pick reveal, reminders before midnight, and friend interactions).
- Enforce community guidelines and protect users against harassment and abusive behavior.

We do **not** sell, rent, or monetize your personal data. We do **not** run third-party advertising or tracker SDKs.

---

### 3A. Optional AI Features
Each group owner can enable or disable **AI features** at any time in **Group Settings → Rules → AI features**. When enabled:
- **Magic Cut**: Analyzes clip audio energy and scene timing to suggest tighter highlight trim points (3–6 seconds).
- **Subtitles**: Transcribes spoken audio into Hindi, English, or Hinglish captions stored solely in your group's private bucket.
- **Weekly Recap & Yearly Wrapped**: Compiles your group's stats and highlight reel exclusively for your private group members.
- **Personalised Daily Prompts**: Uses only your group's past vlog captions and prompt history (never video frames or audio) to suggest fresh daily prompts.

External AI providers configured on our server process media ephemerally via paid API tiers with zero data retention and **never train external models** on your clips, audio, captions, or photos.

---

### 4. Storage and Security
All data is stored and processed using **Supabase** (hosted on secure cloud infrastructure).
- **Database**: PostgreSQL protected by strict Row Level Security (RLS) policies. Only authenticated members of a specific group can access that group's vlogs, clips, reactions, and comments.
- **Media Storage**: Daily video clips are stored in encrypted, private cloud storage buckets accessible only via short-lived, time-limited signed URLs generated for verified group members.
- **Avatars**: Stored in protected cloud storage associated with your user ID.

---

### 5. Who Can See Your Content
Your content is visible **only to verified members of the private groups you belong to**. 
- There are no public profiles.
- There is no public search or global discovery.
- Blocked members cannot view your vlogs, comments, or clips.

---

### 6. Data Retention and Account Deletion
You maintain full ownership and control over your data:
- **In-App Account Deletion**: You can permanently delete your account at any time by going to **Profile → Settings → Delete Account** and confirming by typing `DELETE`.
- **Immediate Purge**: Deleting your account permanently deletes your profile, filmed clips, uploaded vlogs, storage assets, comments, reactions, push tokens, and group memberships via automated database cascade (`ON DELETE CASCADE`). This action is irreversible.

---

### 7. Changes to This Policy
We may update this Privacy Policy from time to time. Any material changes will be reflected in the app under Settings → Legal → Privacy Policy.

---

### 8. Contact Us
If you have questions, concerns, or requests regarding this Privacy Policy or your personal data, please contact us at:
**Email:** tapinggamer6@gmail.com

