# Google Play Data Safety Questionnaire Guide — shft

This document outlines the exact responses and checkboxes required for the **Data Safety** form in the **Google Play Console** for `shft` (Package: `com.shft.app`).

---

## 1. Overview & Data Practices Summary

- **Does your app collect or share any user data?**  
  👉 **Yes**
- **Is all of the user data collected by your app encrypted in transit?**  
  👉 **Yes** (All communications between the mobile app, Supabase, Sentry, and PostHog are encrypted over HTTPS / TLS 1.3).
- **Do you provide a way for users to request that their data be deleted?**  
  👉 **Yes** (Users can permanently delete their account and all associated media directly inside the app under `Settings → Delete Account`, or submit a deletion request via our web endpoint).

---

## 2. Collected Data Types & Exact Question Answers

### A. Personal Info

#### 1. Email Address
- **Collected?** Yes
- **Shared?** No (Never sold or shared with third parties)
- **Processed ephemerally?** No (Stored securely in Supabase Auth Postgres database)
- **Required or Optional?** Required (Used for login / authentication)
- **Purposes:**
  - ☑ **App functionality** (Account management, passwordless OTP sign-in)
  - ☑ **Fraud prevention, security, and compliance**

#### 2. Name / Username
- **Collected?** Yes
- **Shared?** No (Only visible to members of private groups you join)
- **Processed ephemerally?** No
- **Required or Optional?** Required
- **Purposes:**
  - ☑ **App functionality** (Personalizes your group profile, shows who filmed today's vlog)

#### 3. User IDs (Supabase Auth UID)
- **Collected?** Yes
- **Shared?** No
- **Processed ephemerally?** No
- **Required or Optional?** Required
- **Purposes:**
  - ☑ **App functionality** (Links vlogs, comments, group memberships, and reports to your account)

---

### B. Photos and Videos

#### 1. Videos (Clips / Vlogs)
- **Collected?** Yes
- **Shared?** No (Only viewable by members of the specific private group, max 10 friends)
- **Processed ephemerally?** No (Stored in encrypted private cloud storage)
- **Required or Optional?** Optional (Only recorded when the user is picked and chooses to film their day)
- **Purposes:**
  - ☑ **App functionality** (The core feature of the app — sharing daily 10-moment vlogs with friend groups)

#### 2. Photos (Profile Photos & Video Thumbnails)
- **Collected?** Yes
- **Shared?** No (Only visible within your private friend group)
- **Processed ephemerally?** No
- **Required or Optional?** Optional (Profile photo is optional; thumbnails generated from user's clips)
- **Purposes:**
  - ☑ **App functionality** (Avatar display, video previews)

---

### C. Messages

#### 1. In-App Messages (Comments & Reactions)
- **Collected?** Yes
- **Shared?** No (Stored privately within the group's vlog thread)
- **Processed ephemerally?** No
- **Required or Optional?** Optional (Users can choose to comment or react)
- **Purposes:**
  - ☑ **App functionality** (Group communication and reactions)

---

### D. App Info and Performance

#### 1. Crash Logs
- **Collected?** Yes (Managed via Sentry)
- **Shared?** No
- **Processed ephemerally?** No
- **Required or Optional?** Optional (Can be toggled or collected anonymously without PII)
- **Purposes:**
  - ☑ **Analytics** (Crash identification and resolution)
  - ☑ **App functionality** (Diagnosing fatal worklet or memory errors)

#### 2. Diagnostics / Other App Performance Data
- **Collected?** Yes (Managed via PostHog HTTP REST API)
- **Shared?** No
- **Processed ephemerally?** No
- **Required or Optional?** Optional (Users can turn off Analytics in Settings)
- **Purposes:**
  - ☑ **Analytics** (Tracking funnel drop-offs, e.g. upload completion rates, with zero PII or media URLs)

---

### E. Device or Other Identifiers

#### 1. Device or Other IDs (Expo Push Token)
- **Collected?** Yes
- **Shared?** No
- **Processed ephemerally?** No
- **Required or Optional?** Optional
- **Purposes:**
  - ☑ **App functionality** (Sending 9:00 AM daily pick notifications and vlog alerts)

---

## 3. Data Deletion Mechanism

- **In-App Deletion:**
  Users can navigate to `Profile → Settings → Delete Account`. Entering `"DELETE"` triggers Supabase RPC `delete_user_account()`, which cascades and permanently deletes:
  - The user's auth profile and metadata
  - All videos and thumbnails from Supabase Storage
  - All comments, reactions, and daily pick history
  - All group memberships
- **Web Account Deletion URL:**  
  `https://shft.app/account-deletion` (or your support contact mailto `support@shft.app`).

