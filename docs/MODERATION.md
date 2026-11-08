# Moderation Playbook & Procedures

**Last Updated: November 8, 2026**

This document establishes standard operating procedures for reviewing user reports, moderating content, enforcing community safety, and complying with App Store safety policies.

---

### 1. The 24-Hour Review Rule
Under App Store Guidelines for User-Generated Content (UGC), **all reports filed by users must be reviewed and actioned within 24 hours of submission**.

A designated moderator checks the database daily at **9:00 AM IST** and **6:00 PM IST**.

---

### 2. Checking the Reports Table in Supabase
All in-app reports are stored in `public.reports`.

Run the following SQL query in the **Supabase SQL Editor** to review unhandled reports:

```sql
select
  r.id as report_id,
  r.created_at,
  r.reason,
  reporter.username as reporter_username,
  reported.username as reported_username,
  r.vlog_id,
  r.comment_id,
  c.body as comment_text,
  v.caption as vlog_caption
from public.reports r
left join public.profiles reporter on r.reporter_id = reporter.id
left join public.profiles reported on r.reported_user_id = reported.id
left join public.vlogs v on r.vlog_id = v.id
left join public.comments c on r.comment_id = c.id
order by r.created_at desc
limit 50;
```

---

### 3. Moderating and Removing Reported Content

#### A. Deleting a Reported Comment
If a comment violates guidelines (harassment, hate, spam):
```sql
delete from public.comments where id = '<comment_id>';
```
*Note: This immediately removes the comment from the database and UI.*

#### B. Deleting a Reported Vlog and Video Storage Assets
If a vlog contains nudity, violence, bullying, or illegal content:

1. **Find the clips belonging to the vlog:**
```sql
select id, pick_id, storage_path from public.clips
where pick_id = (select pick_id from public.vlogs where id = '<vlog_id>');
```

2. **Delete the video files in Supabase Storage:**
   - Go to **Supabase Dashboard → Storage → Buckets → `clips`**.
   - Navigate to the folder `<group_id>/<pick_id>/` and delete the `.mp4` video files and `.jpg` thumbnails.

3. **Delete the vlog database record:**
```sql
delete from public.vlogs where id = '<vlog_id>';
```
*(Deleting the vlog or pick cascades down to remove associated clip records, reactions, comments, and views).*

---

### 4. Banning an Offending User

If a user repeatedly violates guidelines or posts severe abusive content:

1. **Delete / Ban via Supabase Dashboard:**
   - Go to **Supabase Dashboard → Authentication → Users**.
   - Search for the user's email or user ID.
   - Click the **"…"** icon next to the user and select **Delete User** (or disable account).

2. **Cascade Cleanup:**
   - Because `public.profiles.id` references `auth.users(id) on delete cascade`, deleting the user from Authentication automatically purges:
     - Profile record and avatar
     - All filmed clips and posted vlogs
     - All comments and reactions
     - All group memberships and push tokens

---

### 5. Documenting Moderation Actions
After taking action on a report:
1. Log the `report_id`, action taken (e.g., `comment_deleted`, `vlog_removed`, `user_banned`, `dismissed_no_violation`), and timestamp.
2. Remove the processed report from `public.reports` or maintain an archive table for audit tracking:
```sql
delete from public.reports where id = '<report_id>';
```

