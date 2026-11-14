# shft — App Review Instructions & Demo Credentials

**For Apple App Review & Google Play Policy Review Teams**

---

## 1. Overview & Core Concept
`shft` is a private, calm daily vlog app built exclusively for close friend groups (max 10 members per group). There is **no public discovery, no follower system, and no algorithm**. Every morning at 9:00 AM, the server selects one member of the group to film up to 10 short clips (max 10 seconds each) before 11:59 PM. When posted, only members of that private group can watch, react, and comment.

---

## 2. Demo Reviewer Account Credentials

To allow instant testing without receiving an SMS on physical hardware, we have configured a permanent test phone account in Supabase Auth:

- **Country / Region**: India (`+91`)
- **Phone Number**: `+91 99999 99999`
- **Verification Code (OTP)**: `123456`

*(Alternatively, reviewers can enter any valid mobile number and enter the 6-digit OTP delivered via SMS).*

---

## 3. Pre-Seeded Test Environment

Upon logging in with the demo credentials above, the reviewer will automatically see:
1. **Pre-configured Group**: *"Lost from height"* (a demo group of 4 close friends).
2. **Filmed Vlogs**: Several historical days are already posted in the group feed. Tap on any tile in the **Days** grid or the **Today** card to test the full-screen video player, reactions, threaded replies, and subtitles.
3. **Today's Pick**: The demo user or a friend is ready to film. Tap **"Start Filming"** to test the camera recorder.

---

## 4. Permission Justifications

| Permission | Technical Name | Reviewer Justification |
| :--- | :--- | :--- |
| **Camera** | `NSCameraUsageDescription` / `CAMERA` | Required solely for recording user video clips when selected as the daily filmmaker. |
| **Microphone** | `NSMicrophoneUsageDescription` / `RECORD_AUDIO` | Required to capture audio accompanying camera clips and optional audio voiceovers. |
| **Photo Library** | `NSPhotoLibraryUsageDescription` / `READ_MEDIA_VIDEO` | Used only when the user voluntarily selects a profile picture or imports a clip from their gallery. |
| **Contacts** | `NSContactsUsageDescription` / `READ_CONTACTS` | Completely optional. Phone numbers are hashed **locally on device using SHA-256**. Raw contact data is never uploaded to any server. |
| **Notifications** | `UNAuthorizationOptionAlert` / `POST_NOTIFICATIONS` | Used to notify the user at 9:00 AM if they are chosen as today's filmmaker, and when their group's daily vlog is ready to watch. |

---

## 5. In-App Purchases Testing (shft+)

Reviewers can test the **shft+** subscription paywall by navigating to **Profile → shft+** or tapping any 90+ day locked archive tile:
- **Monthly**: ₹99 / month
- **Yearly**: ₹799 / year
- In the Sandbox environment, tapping **"Continue"** completes the sandbox transaction and immediately unlocks full-year archive access and Group Boost.

---

## 6. Contact & Direct Support
If you have any questions or require additional test accounts or data resets during review, please contact:
- **Lead Developer**: AuraOfDread / tapinggamer6@gmail.com
- **Urgent Review Line**: tapinggamer6@gmail.com
