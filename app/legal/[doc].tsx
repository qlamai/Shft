import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AppText } from '@/components/AppText';
import { TextButton } from '@/components/TextButton';
import { Colors, Spacing } from '@/theme';

const LEGAL_DOCS: Record<
  string,
  { title: string; lastUpdated: string; sections: Array<{ heading?: string; body: string }> }
> = {
  privacy: {
    title: 'Privacy Policy',
    lastUpdated: 'November 8, 2026',
    sections: [
      {
        body: 'Welcome to shft. We built shft as an intimate, private daily vlog app designed exclusively for close friend groups (maximum 10 members per group). There are no public profiles, no followers, no algorithmic feeds, and no strangers.',
      },
      {
        heading: '1. Age Requirement (13 and Older)',
        body: 'shft is strictly intended for individuals who are at least 13 years of age. We do not knowingly collect personal information from children under 13. If you believe a child under 13 has provided personal data, contact us at tapinggamer6@gmail.com and we will delete the account promptly.',
      },
      {
        heading: '2. Information We Collect',
        body: '• Account Information: Email address, full name, username, and profile photo.\n• User Content: Daily video clips (up to 10 seconds each, max 10 per day), captions, reactions, and comments.\n• Push Tokens: Device push tokens used solely for vlog reveals and friend activity alerts.\n• Diagnostics: Basic crash reports and device model for app stability.',
      },
      {
        heading: '3. How We Use Information',
        body: 'We use your data exclusively to authenticate your account, run the daily 9:00 AM server pick, securely stream clips to verified group members, and enforce safety policies. We never sell your personal data or run third-party advertising SDKs.',
      },
      {
        heading: '3A. Optional AI Features',
        body: 'Group owners can disable AI features anytime in Group Settings. When enabled, Magic Cut, subtitles (Hindi/English/Hinglish), Weekly Recaps, and personalised prompts (using captions and prompt history only, never video frames) process data ephemerally and are never used to train external AI models.',
      },
      {
        heading: '4. Storage and Security',
        body: 'All data is stored in Supabase with strict Row Level Security (RLS). Daily video clips are stored in private cloud storage accessible only via time-limited signed URLs generated for verified members of your group.',
      },
      {
        heading: '5. Who Can See Your Content',
        body: 'Your content is visible strictly to verified members of your private groups. There are no public profiles, no search discovery, and blocked users cannot access your content.',
      },
      {
        heading: '6. Data Deletion',
        body: 'You can permanently delete your account at any time via Profile → Settings → Delete Account (typing DELETE to confirm). This permanently purges your profile, clips, vlogs, comments, reactions, and memberships.',
      },
      {
        heading: '7. Contact Us',
        body: 'If you have questions regarding this Privacy Policy, contact us at tapinggamer6@gmail.com.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    lastUpdated: 'November 8, 2026',
    sections: [
      {
        body: 'These Terms of Service govern your access to and use of shft. By using the app, you agree to these Terms.',
      },
      {
        heading: '1. Eligibility',
        body: 'You must be at least 13 years old to use shft. By registering, you confirm that you meet this minimum age requirement.',
      },
      {
        heading: '2. Purpose',
        body: 'shft is designed as a calm, intimate daily vlog experience for small, private friend groups (max 10 people). One member is picked daily at 9:00 AM IST to film up to 10 moments before 11:59 PM IST.',
      },
      {
        heading: '3. Content Ownership',
        body: 'You retain full ownership of all videos, photos, and comments you post on shft. You grant us a limited license solely to host and stream your content to verified members of your private groups.',
      },
      {
        heading: '4. Zero Tolerance for Abusive Content',
        body: 'shft maintains strict zero tolerance for objectionable or abusive behavior. You may not post nudity, sexually explicit material, harassment, bullying, violence, self-harm, hate speech, spam, or unlawful content.',
      },
      {
        heading: '5. Moderation & 24-Hour Review',
        body: 'Users can report content or block abusive members at any time using the "…" menu. Our moderation team reviews every report within 24 hours. Violating content will be permanently removed and accounts banned.',
      },
      {
        heading: '6. Account Termination',
        body: 'You may delete your account at any time in Settings. We reserve the right to suspend or terminate accounts that violate these Terms.',
      },
      {
        heading: '7. Contact',
        body: 'For questions or legal notices, contact tapinggamer6@gmail.com.',
      },
    ],
  },
  guidelines: {
    title: 'Community Guidelines',
    lastUpdated: 'November 8, 2026',
    sections: [
      {
        body: 'shft was created to replace endless social media feeds with real, unfiltered glimpses into the days of your closest friends. Treat your friends with respect, be genuine, and keep the space safe.',
      },
      {
        heading: '1. Be Authentic',
        body: 'Capture your real day as it happens — work routines, walks, meals, thoughts, and small triumphs. No filters, no algorithms, no pressure.',
      },
      {
        heading: '2. Respect Your Friends',
        body: 'Never bully, shame, or film others without consent. What is shared in your private group stays in your group.',
      },
      {
        heading: '3. Zero Tolerance for Abuse',
        body: 'No nudity or sexual content, no violence or self-harm, no hate speech, and no spam. Violations result in immediate removal and permanent bans.',
      },
      {
        heading: '4. Taking Action',
        body: 'Tap the "…" icon on any vlog, comment, or member to report content or block someone. All reports are reviewed within 24 hours.',
      },
    ],
  },
};

export default function LegalDocScreen() {
  const router = useRouter();
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const docKey = doc && doc in LEGAL_DOCS ? doc : 'privacy';
  const currentDoc = LEGAL_DOCS[docKey];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.backButtonRow}>
          <TextButton label="‹ Settings" onPress={() => router.back()} />
        </View>
        <AppText variant="largeTitle" style={styles.title}>
          {currentDoc.title}
        </AppText>
        <AppText variant="caption" color="secondary" style={styles.lastUpdated}>
          Last updated: {currentDoc.lastUpdated}
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {currentDoc.sections.map((sec, idx) => (
          <View key={idx} style={styles.sectionBlock}>
            {sec.heading ? (
              <AppText variant="headline" style={styles.heading}>
                {sec.heading}
              </AppText>
            ) : null}
            <AppText variant="body" color="secondary" style={styles.body}>
              {sec.body}
            </AppText>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  header: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.s,
    paddingBottom: Spacing.m,
  },
  backButtonRow: {
    alignItems: 'flex-start',
    marginLeft: -Spacing.m,
    marginBottom: Spacing.s,
  },
  title: {
    marginTop: Spacing.xs,
  },
  lastUpdated: {
    marginTop: Spacing.xs,
  },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: 60,
    gap: Spacing.l,
  },
  sectionBlock: {
    gap: Spacing.xs,
  },
  heading: {
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  body: {
    lineHeight: 24,
  },
});

