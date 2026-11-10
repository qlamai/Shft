# App Store & Google Play Review Notes — shft

**App Name:** `shft`  
**Bundle ID / Package:** `com.shft.app`  
**Target Version:** `1.0.0`

This document provides credentials, test instructions, and verification steps for Apple App Review and Google Play Store review teams.

---

## 1. Demo Credentials & Reviewer Access

| Field | Value |
| :--- | :--- |
| **Demo Email** | `demo@shft.app` |
| **Verification Code (OTP)** | `123456` |
| **Authentication Flow** | **Zero-SMTP Direct Access**: Entering `demo@shft.app` and `123456` automatically authenticates against Supabase Auth without triggering SMTP emails or hitting rate limits. |

---

## 2. Reviewer Pre-Seeded State (SQL Script)

To ensure reviewers immediately experience the core feature (being picked today, recording clips, and watching a vlog) without waiting for the automated 9:00 AM daily cron trigger, execute this SQL script in your Supabase SQL Editor:

```sql
-- 1. Create or ensure demo user exists
INSERT INTO auth.users (
  id,
  instance_id,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  role,
  aud
) VALUES (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'demo@shft.app',
  crypt('shft-demo-reviewer-2026', gen_salt('bf')),
  NOW(),
  '{"provider":"email","providers":["email"]}',
  '{"name":"Reviewer","username":"reviewer"}',
  NOW(),
  NOW(),
  'authenticated',
  'authenticated'
) ON CONFLICT (id) DO UPDATE SET encrypted_password = crypt('shft-demo-reviewer-2026', gen_salt('bf'));

-- 2. Ensure profile exists
INSERT INTO public.profiles (id, username, display_name, created_at)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'reviewer',
  'App Reviewer',
  NOW()
) ON CONFLICT (id) DO NOTHING;

-- 3. Create a Demo Group
INSERT INTO public.groups (id, name, code, created_by, created_at)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  'Review Crew',
  'REV123',
  '00000000-0000-0000-0000-000000000001',
  NOW()
) ON CONFLICT (id) DO NOTHING;

-- 4. Add Reviewer to the Group
INSERT INTO public.group_members (group_id, user_id, joined_at)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  '00000000-0000-0000-0000-000000000001',
  NOW()
) ON CONFLICT (group_id, user_id) DO NOTHING;

-- 5. Set today's pick to the Reviewer (Waiting state so Camera is unlocked)
INSERT INTO public.daily_picks (id, group_id, picked_user, pick_date, status, created_at)
VALUES (
  '22222222-2222-2222-2222-222222222222',
  '11111111-1111-1111-1111-111111111111',
  '00000000-0000-0000-0000-000000000001',
  CURRENT_DATE,
  'waiting',
  NOW()
) ON CONFLICT (group_id, pick_date) 
DO UPDATE SET picked_user = EXCLUDED.picked_user, status = 'waiting';
```

---

## 3. Step-by-Step Review Walkthrough

### Step 1: Login
1. Open the app. The Welcome screen appears on a pure black background.
2. Tap **Continue with Email**, enter `demo@shft.app`, and input OTP `123456`.
3. You will land on the **Today** tab.

### Step 2: The 9:00 AM Daily Pick Experience
1. The **Today** screen displays the active card for **Review Crew**.
2. Notice the live amber banner indicating: *"Today, it's you."* with a countdown timer to midnight.
3. Tap **Open Camera** or tap the **Camera** tab at the bottom.

### Step 3: Multi-Clip Camera Recording
1. The 720p camera viewfinder loads.
2. Press and hold the shutter button (or tap with the 3s timer enabled) to record a short clip.
3. Notice the segmented progress bar at the top advancing (up to 10 clips, max 10s each).
4. Tap **Done** in the top-right corner to open the **Review Day** screen.
5. In the Review screen, observe the live thumbnail upload progress badge smoothly reaching `100%`.
6. Add an optional caption (e.g., *"Campus morning"*) and tap **Post**.

### Step 4: Stories Vlog Player
1. Return to the **Today** tab or open the newly posted vlog.
2. The full-screen vlog player launches and automatically plays recorded clips back-to-back:
   - **Tap right / left**: Skip forward / backward between clips.
   - **Press and hold**: Pauses video and hides UI chrome.
   - **Swipe up**: Opens private comments sheet where you can send messages.
   - **Swipe down**: Closes the player.

---

## 4. Safety & Moderation Features (App Store Guideline 1.2 / Google Play UGC Policy)

`shft` enforces strict community safety for user-generated content:

### A. Reporting Content
1. While watching any vlog or looking at comments, tap the **"…"** (More) button in the top navigation bar or on any member row in the Group's **People** tab.
2. Tap **Report**.
3. A native bottom sheet opens with 6 distinct violation categories:
   - *Nudity or sexual content*
   - *Bullying or harassment*
   - *Violence or dangerous acts*
   - *Hate speech*
   - *Spam*
   - *Something else* (with optional details field).
4. Upon submission, the user receives an immediate confirmation: *"Thanks. We review every report within 24 hours."* All reports are logged to `public.reports` for admin action.

### B. Blocking Users
1. From the same **"…"** menu, select **Block User**.
2. Confirm the block prompt.
3. The blocked user's vlogs, comments, and profile are immediately hidden from your feed across all groups.
4. Users can view and manage blocked accounts under **Profile → Settings → Blocked people**.

### C. Community Guidelines Gate
1. Before any user posts their first vlog, a mandatory **Community Guidelines** sheet appears.
2. The user must explicitly agree to the rules (no hate speech, no harassment, no illegal content) before posting can proceed.

### D. Account & Data Deletion
1. Open the **You** (Profile) tab and tap the **Settings** gear icon.
2. Tap **Delete account** at the bottom.
3. Type `"DELETE"` and confirm. The account and all associated vlogs, clips, and comments are permanently erased.

---

## 5. Contact Information
For questions during review, please contact:
- **Lead Developer:** `support@shft.app`
- **Phone:** +91 98765 43210

