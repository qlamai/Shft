// app/plus.tsx
// Screen 10 — shft+ Paywall screen.
// Steve Jobs standard: pure black canvas, calm typography, two plan cards, white primary button.

import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AppText } from '@/components/AppText';
import { PrimaryButton } from '@/components/PrimaryButton';
import { TextButton } from '@/components/TextButton';
import { Toast } from '@/components/Toast';
import { Haptics } from '@/lib/haptics';
import {
  purchaseSubscriptionPackage,
  restoreSubscriptionPurchases,
} from '@/lib/purchases';
import { useSubscription } from '@/hooks/useSubscription';
import { useTranslation } from '@/lib/i18n';
import { Colors, Radii, Spacing, Typography } from '@/theme';

const BENEFITS = [
  'Unlimited groups',
  'Full-year archive & yearly recap',
  '1080p HD video',
  'AI auto-edit on every vlog',
  'Boost one group for all members',
];

export default function PlusPaywallScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isPlus, refetch } = useSubscription();

  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [isProcessing, setIsProcessing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleSelectPlan = (plan: 'monthly' | 'yearly') => {
    void Haptics.selectionAsync().catch(() => {});
    setSelectedPlan(plan);
  };

  const handleContinue = async () => {
    if (isProcessing) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    setIsProcessing(true);
    try {
      const result = await purchaseSubscriptionPackage(selectedPlan);
      if (result.success && result.isPlus) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        await refetch();
        setToastMessage('Welcome to shft+');
        setTimeout(() => {
          router.back();
        }, 800);
      } else if (result.message) {
        setToastMessage(result.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Purchase failed. Try again.';
      setToastMessage(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRestore = async () => {
    if (isProcessing) return;
    void Haptics.selectionAsync().catch(() => {});

    setIsProcessing(true);
    try {
      const result = await restoreSubscriptionPurchases();
      await refetch();
      setToastMessage(result.message || (result.isPlus ? 'shft+ restored' : 'No subscription found'));
      if (result.isPlus) {
        setTimeout(() => {
          router.back();
        }, 800);
      }
    } catch {
      setToastMessage('Could not restore purchases.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Top Bar with Close Button */}
      <View style={styles.topBar}>
        <TextButton
          label="✕"
          onPress={() => {
            void Haptics.selectionAsync().catch(() => {});
            router.back();
          }}
          style={styles.closeButton}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Header Block */}
        <View style={styles.headerBlock}>
          <AppText style={styles.title}>shft+</AppText>
          <AppText variant="subhead" color="secondary" style={styles.subtitle}>
            For your closest groups.
          </AppText>
        </View>

        {/* Benefits Card — Inset Grouped Surface #1C1C1E */}
        <View style={styles.benefitsCard}>
          {BENEFITS.map((benefit, index) => (
            <View
              key={benefit}
              style={[
                styles.benefitRow,
                index < BENEFITS.length - 1 && styles.benefitRowBorder,
              ]}
            >
              <AppText variant="body" style={styles.benefitText}>
                {benefit}
              </AppText>
            </View>
          ))}
        </View>

        {/* Plan Cards Side-by-Side */}
        <View style={styles.plansRow}>
          {/* Monthly Card */}
          <Pressable
            onPress={() => handleSelectPlan('monthly')}
            accessibilityRole="button"
            accessibilityLabel="Monthly plan, ₹99 per month"
            style={[
              styles.planCard,
              selectedPlan === 'monthly' && styles.planCardSelected,
            ]}
          >
            <AppText variant="headline" style={styles.planTitle}>
              Monthly
            </AppText>
            <View style={styles.priceRow}>
              <AppText style={styles.planPrice}>₹99</AppText>
              <AppText variant="caption" color="secondary">
                / mo
              </AppText>
            </View>
          </Pressable>

          {/* Yearly Card */}
          <Pressable
            onPress={() => handleSelectPlan('yearly')}
            accessibilityRole="button"
            accessibilityLabel="Yearly plan, ₹799 per year, 2 months free"
            style={[
              styles.planCard,
              selectedPlan === 'yearly' && styles.planCardSelected,
            ]}
          >
            <AppText variant="headline" style={styles.planTitle}>
              Yearly
            </AppText>
            <View style={styles.priceRow}>
              <AppText style={styles.planPrice}>₹799</AppText>
              <AppText variant="caption" color="secondary">
                / yr
              </AppText>
            </View>
            <AppText variant="caption" style={styles.savingsText}>
              2 months free
            </AppText>
          </Pressable>
        </View>

        {/* Status notice if already subscribed */}
        {isPlus && (
          <View style={styles.activeBanner}>
            <AppText variant="footnote" color="secondary">
              You are currently on shft+.
            </AppText>
          </View>
        )}
      </ScrollView>

      {/* Footer Action & Disclosures */}
      <View style={styles.footer}>
        <PrimaryButton
          label={isProcessing ? 'Processing…' : isPlus ? 'Current Plan' : t('plus_continue')}
          accessibilityRole="button"
          accessibilityLabel={isPlus ? 'Current Plan' : t('plus_continue')}
          onPress={handleContinue}
          disabled={isProcessing || isPlus}
          loading={isProcessing}
        />

        {/* Links */}
        <View style={styles.linksRow}>
          <Pressable
            onPress={handleRestore}
            accessibilityRole="button"
            accessibilityLabel={t('plus_restore')}
          >
            <AppText variant="footnote" color="secondary" style={styles.linkText}>
              {t('plus_restore')}
            </AppText>
          </Pressable>
          <AppText variant="footnote" color="secondary">
            {' · '}
          </AppText>
          <Pressable onPress={() => router.push('/legal/terms' as never)}>
            <AppText variant="footnote" color="secondary" style={styles.linkText}>
              Terms
            </AppText>
          </Pressable>
          <AppText variant="footnote" color="secondary">
            {' · '}
          </AppText>
          <Pressable onPress={() => router.push('/legal/privacy' as never)}>
            <AppText variant="footnote" color="secondary" style={styles.linkText}>
              Privacy
            </AppText>
          </Pressable>
        </View>

        {/* Store auto-renewal disclosure */}
        <AppText variant="caption" color="secondary" style={styles.disclosureText}>
          Payment will be charged to your Apple ID / Google Play account at confirmation of purchase.
          Subscription automatically renews unless cancelled at least 24 hours before the end of the current period.
          Manage or cancel in account settings anytime.
        </AppText>
      </View>

      {toastMessage && (
        <Toast
          visible={Boolean(toastMessage)}
          message={toastMessage}
          onHide={() => setToastMessage(null)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  topBar: {
    height: 44,
    paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  closeButton: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.s,
  },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.s,
    paddingBottom: Spacing.xxl,
  },
  headerBlock: {
    marginBottom: Spacing.xxl,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },
  subtitle: {
    marginTop: Spacing.xs,
  },
  benefitsCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.s,
    marginBottom: Spacing.xxl,
  },
  benefitRow: {
    paddingVertical: Spacing.l,
  },
  benefitRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
  },
  benefitText: {
    color: Colors.textPrimary,
    fontSize: 17,
  },
  plansRow: {
    flexDirection: 'row',
    gap: Spacing.m,
    marginBottom: Spacing.l,
  },
  planCard: {
    flex: 1,
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    padding: Spacing.l,
    borderWidth: 1,
    borderColor: Colors.hairline,
    minHeight: 110,
    justifyContent: 'space-between',
  },
  planCardSelected: {
    borderColor: Colors.amber,
    borderWidth: 1.5,
  },
  planTitle: {
    color: Colors.textPrimary,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginTop: Spacing.s,
  },
  planPrice: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.textPrimary,
    ...Typography.tabular,
  },
  savingsText: {
    color: Colors.amber,
    fontWeight: '600',
    marginTop: 4,
  },
  activeBanner: {
    alignItems: 'center',
    marginTop: Spacing.m,
  },
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.m,
  },
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.m,
  },
  linkText: {
    textDecorationLine: 'underline',
  },
  disclosureText: {
    marginTop: Spacing.m,
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 15,
    color: Colors.textTertiary,
  },
});
