import React, { useRef, useState } from 'react';
import {
  ScrollView,
  View,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BottomSheetModal } from '@gorhom/bottom-sheet';

import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { DestructiveButton } from '@/components/DestructiveButton';
import { IconButton } from '@/components/IconButton';
import { Avatar } from '@/components/Avatar';
import { LiveDot } from '@/components/LiveDot';
import { UnwatchedDot } from '@/components/UnwatchedDot';
import { GroupedList, ListRow } from '@/components/GroupedList';
import { HeroCard } from '@/components/HeroCard';
import { Sheet } from '@/components/Sheet';
import { Skeleton, SkeletonRow } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { Toast } from '@/components/Toast';
import { SegmentedProgress } from '@/components/SegmentedProgress';
import { CountdownText } from '@/components/CountdownText';
import { getMyGroups } from '@/lib/api';
import { Colors, Spacing } from '@/theme';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={galleryStyles.section}>
      <AppText variant="caption" color="secondary" style={galleryStyles.sectionTitle}>
        {title.toUpperCase()}
      </AppText>
      {children}
    </View>
  );
}

export default function GalleryScreen() {
  const router = useRouter();
  const sheetRef = useRef<BottomSheetModal>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [switch1, setSwitch1] = useState(false);
  const [switch2, setSwitch2] = useState(true);
  const [backendLoading, setBackendLoading] = useState(false);
  const [backendResult, setBackendResult] = useState<string | null>(null);
  const [backendIsError, setBackendIsError] = useState(false);

  const handleBackendCheck = async () => {
    setBackendLoading(true);
    setBackendResult(null);
    try {
      const groups = await getMyGroups();
      setBackendIsError(false);
      setBackendResult(
        groups.length === 0
          ? 'Connected. 0 groups found for current user.'
          : `Connected. Found ${groups.length} group(s):\n` +
              groups.map((g) => `• ${g.name} (${g.invite_code})`).join('\n'),
      );
    } catch (err: unknown) {
      setBackendIsError(true);
      const msg = err instanceof Error ? err.message : String(err);
      setBackendResult(`Error: ${msg}`);
    } finally {
      setBackendLoading(false);
    }
  };

  // Target time: midnight tonight
  const midnight = new Date();
  midnight.setHours(23, 59, 59, 999);

  return (
    <SafeAreaView style={galleryStyles.safe}>
      <ScrollView
        contentContainerStyle={galleryStyles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Navigation Bar */}
        <View style={galleryStyles.navBar}>
          <TextButton
            label="‹ Back"
            onPress={() => router.back()}
            style={{ paddingHorizontal: 0 }}
          />
          <AppText variant="footnote" color="secondary">
            dev/gallery
          </AppText>
        </View>

        {/* Page Header */}
        <View style={galleryStyles.pageHeader}>
          <AppText variant="largeTitle">Design gallery</AppText>
          <AppText variant="subhead" color="secondary">
            Every component in every state. Pure Apple dark theme.
          </AppText>
        </View>

        {/* ── 1. Typography ── */}
        <Section title="Typography (SF Pro on iOS, Inter on Android)">
          <AppText variant="largeTitle">Large title 34 bold</AppText>
          <AppText variant="title">Title 28 bold</AppText>
          <AppText variant="title2">Title 2 — 22 semibold</AppText>
          <AppText variant="headline">Headline 17 semibold</AppText>
          <AppText variant="body">Body 17 regular — shft is a private daily vlog app.</AppText>
          <AppText variant="subhead">Subhead 15 regular</AppText>
          <AppText variant="footnote">Footnote 13 regular</AppText>
          <AppText variant="caption">Caption 12 regular</AppText>
          <AppText variant="body" color="secondary">
            Secondary text colour (#8E8E93)
          </AppText>
          <AppText variant="headline" tabular>
            Tabular numbers: 01:23:45
          </AppText>
        </Section>

        {/* ── 2. PrimaryButton ── */}
        <Section title="PrimaryButton (white pill, black text)">
          <PrimaryButton label="Default state" onPress={() => {}} />
          <PrimaryButton label="Loading state" onPress={() => {}} loading />
          <PrimaryButton label="Disabled state" onPress={() => {}} disabled />
        </Section>

        {/* ── 3. TextButton & DestructiveButton ── */}
        <Section title="TextButton & DestructiveButton">
          <View style={galleryStyles.row}>
            <TextButton label="Text button" onPress={() => {}} />
            <TextButton label="Disabled text" onPress={() => {}} disabled />
          </View>
          <View style={galleryStyles.row}>
            <DestructiveButton label="Destructive button" onPress={() => {}} />
            <DestructiveButton label="Disabled destructive" onPress={() => {}} disabled />
          </View>
        </Section>

        {/* ── 4. IconButton ── */}
        <Section title="IconButton (thin line, 44x44 target)">
          <View style={galleryStyles.row}>
            <IconButton onPress={() => {}}>
              <AppText variant="title2">✕</AppText>
            </IconButton>
            <IconButton onPress={() => {}}>
              <AppText variant="title2">⚙</AppText>
            </IconButton>
            <View style={galleryStyles.videoSim}>
              <IconButton onPress={() => {}} onVideo>
                <AppText variant="footnote">✕</AppText>
              </IconButton>
              <AppText variant="caption" color="secondary">
                On video (36-pt circle, 35% black)
              </AppText>
            </View>
          </View>
        </Section>

        {/* ── 5. Avatar ── */}
        <Section title="Avatar (photo or initial in white on #2C2C2E)">
          <View style={galleryStyles.row}>
            <Avatar name="Arjun" size={36} />
            <Avatar name="Priya" size={44} />
            <Avatar name="Kunal" size={56} />
            <Avatar
              name="Sim"
              uri="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200"
              size={44}
            />
          </View>
        </Section>

        {/* ── 6. LiveDot & UnwatchedDot ── */}
        <Section title="Dots (amber breathes, unwatched white)">
          <View style={galleryStyles.row}>
            <LiveDot size={10} />
            <AppText variant="body">LiveDot — amber #FF9F0A, slowly breathes</AppText>
          </View>
          <View style={galleryStyles.row}>
            <UnwatchedDot size={8} />
            <AppText variant="body">UnwatchedDot — white #FFFFFF</AppText>
          </View>
        </Section>

        {/* ── 7. GroupedList & ListRow ── */}
        <Section title="GroupedList & ListRow (iOS inset grouped)">
          <GroupedList
            header="Account & Preferences"
            footer="Hairline separators, switch on turns green (#30D158)."
          >
            <ListRow
              title="Username"
              value="@arjun"
              showChevron
              onPress={() => {}}
            />
            <ListRow
              title="Phone number"
              subtitle="Verified via SMS"
              value="+91 98765 43210"
              showChevron
              onPress={() => {}}
            />
            <ListRow
              title="Daily reminder"
              subtitle="Get notified at 9:00 AM"
              switchValue={switch1}
              onSwitchChange={setSwitch1}
            />
            <ListRow
              title="Cellular uploads"
              switchValue={switch2}
              onSwitchChange={setSwitch2}
              isLast
            />
          </GroupedList>
        </Section>

        {/* ── 8. HeroCard ── */}
        <Section title="HeroCard (full bleed, dark scrim, corners 20)">
          <HeroCard
            imageUri="https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800"
            overline="Today's pick"
            title="A morning in Bandra"
            footnote="Arjun · 6 clips · 48 seconds"
            onPress={() => {}}
          />
        </Section>

        {/* ── 9. Sheet (Frosted Bottom Sheet) ── */}
        <Section title="Sheet (frosted bottom sheet, corners 28)">
          <PrimaryButton
            label="Open frosted bottom sheet"
            onPress={() => sheetRef.current?.present()}
          />
        </Section>

        {/* ── 10. Skeleton ── */}
        <Section title="Skeleton (quiet shimmer, surface1 to surface2)">
          <Skeleton width="90%" height={20} />
          <Skeleton width="60%" height={14} style={{ marginTop: Spacing.s }} />
          <View style={{ marginTop: Spacing.m, backgroundColor: Colors.surface1, borderRadius: 12 }}>
            <SkeletonRow />
            <SkeletonRow />
          </View>
        </Section>

        {/* ── 11. EmptyState ── */}
        <Section title="EmptyState (one line + optional TextButton)">
          <View style={galleryStyles.cardBox}>
            <EmptyState
              message="No vlogs today yet."
              actionLabel="Check back later"
              onAction={() => {}}
            />
          </View>
        </Section>

        {/* ── 12. Toast ── */}
        <Section title="Toast (short, calm pill notification)">
          <PrimaryButton
            label="Trigger toast"
            onPress={() => setToastVisible(true)}
          />
        </Section>

        {/* ── 13. SegmentedProgress ── */}
        <Section title="SegmentedProgress (thin 2-pt line, filled count)">
          <AppText variant="footnote" color="secondary">
            Empty (0 of 5):
          </AppText>
          <SegmentedProgress total={5} filled={0} />

          <AppText variant="footnote" color="secondary" style={{ marginTop: Spacing.m }}>
            3 of 5 filled, active segment at 60%:
          </AppText>
          <SegmentedProgress total={5} filled={3} activeProgress={0.6} />

          <AppText variant="footnote" color="secondary" style={{ marginTop: Spacing.m }}>
            Complete (10 of 10):
          </AppText>
          <SegmentedProgress total={10} filled={10} />
        </Section>

        {/* ── 14. CountdownText ── */}
        <Section title="CountdownText (hh:mm:ss, tabular numbers)">
          <View style={galleryStyles.cardBox}>
            <AppText variant="caption" color="secondary" style={{ marginBottom: Spacing.xs }}>
              TIME REMAINING TODAY
            </AppText>
            <CountdownText
              targetDate={midnight}
              style={{ fontSize: 32, lineHeight: 38 }}
            />
          </View>
        </Section>

        {/* ── 15. Backend Check ── */}
        <Section title="Backend check (Supabase getMyGroups)">
          <View style={galleryStyles.backendContainer}>
            <PrimaryButton
              label="Backend check"
              loading={backendLoading}
              onPress={handleBackendCheck}
            />
            {backendResult !== null && (
              <View
                style={[
                  galleryStyles.backendResultBox,
                  backendIsError && galleryStyles.backendResultBoxError,
                ]}
              >
                <AppText
                  variant="footnote"
                  color={backendIsError ? 'secondary' : 'primary'}
                  style={backendIsError ? { color: Colors.red } : undefined}
                >
                  {backendResult}
                </AppText>
              </View>
            )}
          </View>
        </Section>

        <View style={{ height: 80 }} />
      </ScrollView>

      {/* Toast Notification Component */}
      <Toast
        message="Vlog published to your group."
        visible={toastVisible}
        onHide={() => setToastVisible(false)}
      />

      {/* Frosted Bottom Sheet */}
      <Sheet ref={sheetRef} snapPoints={['45%']}>
        <AppText variant="headline" style={{ marginBottom: Spacing.s }}>
          Group settings
        </AppText>
        <AppText variant="body" color="secondary" style={{ marginBottom: Spacing.xl }}>
          Frosted black background with 28-pt corners, blurred backdrop, and native gesture dismiss.
        </AppText>
        <PrimaryButton
          label="Done"
          onPress={() => sheetRef.current?.dismiss()}
        />
      </Sheet>
    </SafeAreaView>
  );
}

const galleryStyles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.m,
    gap: Spacing.xl,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageHeader: {
    gap: Spacing.xs,
    marginBottom: Spacing.s,
  },
  section: {
    gap: Spacing.m,
  },
  sectionTitle: {
    letterSpacing: 0.8,
    marginLeft: Spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.m,
    flexWrap: 'wrap',
  },
  videoSim: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.s,
    backgroundColor: Colors.surface2,
    padding: Spacing.s,
    borderRadius: 8,
  },
  cardBox: {
    backgroundColor: Colors.surface1,
    borderRadius: 12,
    padding: Spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backendContainer: {
    gap: Spacing.m,
  },
  backendResultBox: {
    backgroundColor: Colors.surface1,
    borderRadius: 12,
    padding: Spacing.l,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
  },
  backendResultBoxError: {
    borderColor: Colors.red,
  },
});
