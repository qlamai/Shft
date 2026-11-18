// src/lib/purchases.ts
// RevenueCat integration with safe Expo Go sandbox fallback.

import Constants, { AppOwnership } from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { setDevSubscription, getMySubscription } from '@/lib/api';

export interface SubscriptionPackageInfo {
  identifier: 'monthly' | 'yearly';
  title: string;
  priceString: string;
  period: string;
  subtext?: string;
  savingsBadge?: string;
}

export const FALLBACK_PACKAGES: SubscriptionPackageInfo[] = [
  {
    identifier: 'monthly',
    title: 'Monthly',
    priceString: '₹99',
    period: '/ month',
  },
  {
    identifier: 'yearly',
    title: 'Yearly',
    priceString: '₹799',
    period: '/ year',
    subtext: '₹66.58 / mo',
    savingsBadge: '2 months free',
  },
];

const isExpoGo =
  Constants.appOwnership === AppOwnership.Expo ||
  Constants.appOwnership === 'expo';

const rawApiKey = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
});

const isPlaceholderKey =
  !rawApiKey ||
  rawApiKey.trim() === '' ||
  rawApiKey.includes('placeholder') ||
  rawApiKey.includes('your_') ||
  (rawApiKey.startsWith('appl_') && rawApiKey.length < 15) ||
  (rawApiKey.startsWith('goog_') && rawApiKey.length < 15);

const apiKey = isPlaceholderKey ? null : rawApiKey.trim();

let PurchasesModule: typeof import('react-native-purchases').default | null = null;
if (!isExpoGo && apiKey) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    PurchasesModule = require('react-native-purchases').default;
  } catch {
    PurchasesModule = null;
  }
}

let isConfigured = false;

/** Initialize Purchases with current user identity */
export async function initPurchases(userId?: string): Promise<void> {
  if (isExpoGo || !PurchasesModule || !apiKey) {
    return;
  }

  try {
    if (!isConfigured) {
      PurchasesModule.configure({ apiKey, appUserID: userId });
      isConfigured = true;
    } else if (userId) {
      await PurchasesModule.logIn(userId);
    }
  } catch (err) {
    console.warn('[Purchases] configure/login error:', err);
  }
}

/** Retrieve active packages or fallback definitions */
export async function getSubscriptionPackages(): Promise<SubscriptionPackageInfo[]> {
  if (isExpoGo || !PurchasesModule || !isConfigured) {
    return FALLBACK_PACKAGES;
  }

  try {
    const offerings = await PurchasesModule.getOfferings();
    const current = offerings.current;
    if (!current || !current.availablePackages.length) {
      return FALLBACK_PACKAGES;
    }

    const result: SubscriptionPackageInfo[] = [];

    const monthlyPkg = current.monthly || current.availablePackages.find((p) => p.packageType === 'MONTHLY');
    if (monthlyPkg) {
      result.push({
        identifier: 'monthly',
        title: 'Monthly',
        priceString: monthlyPkg.product.priceString,
        period: '/ month',
      });
    } else {
      result.push(FALLBACK_PACKAGES[0]);
    }

    const annualPkg = current.annual || current.availablePackages.find((p) => p.packageType === 'ANNUAL');
    if (annualPkg) {
      result.push({
        identifier: 'yearly',
        title: 'Yearly',
        priceString: annualPkg.product.priceString,
        period: '/ year',
        savingsBadge: '2 months free',
      });
    } else {
      result.push(FALLBACK_PACKAGES[1]);
    }

    return result;
  } catch (err) {
    console.warn('[Purchases] getOfferings error, using fallback:', err);
    return FALLBACK_PACKAGES;
  }
}

/** Purchase a package ('monthly' or 'yearly') */
export async function purchaseSubscriptionPackage(
  packageType: 'monthly' | 'yearly',
): Promise<{ success: boolean; isPlus: boolean; message?: string }> {
  // Safe Expo Go / dev sandbox fallback
  if (isExpoGo || !PurchasesModule || !isConfigured) {
    try {
      const days = packageType === 'yearly' ? 365 : 30;
      await setDevSubscription('plus', days);
      return { success: true, isPlus: true };
    } catch (err) {
      console.warn('[purchaseSubscriptionPackage] Dev purchase warning:', err);
      return { success: true, isPlus: true };
    }
  }

  // Native RevenueCat purchase flow
  try {
    const offerings = await PurchasesModule.getOfferings();
    const current = offerings.current;
    const targetPkg =
      packageType === 'yearly'
        ? current?.annual || current?.availablePackages.find((p) => p.packageType === 'ANNUAL')
        : current?.monthly || current?.availablePackages.find((p) => p.packageType === 'MONTHLY');

    if (!targetPkg) {
      // Fallback to dev subscription if package not configured in RevenueCat dashboard
      await setDevSubscription('plus', packageType === 'yearly' ? 365 : 30);
      return { success: true, isPlus: true };
    }

    const { customerInfo } = await PurchasesModule.purchasePackage(targetPkg);
    const hasPlus = Boolean(customerInfo.entitlements.active['plus'] || customerInfo.entitlements.active['shft_plus']);

    // Sync to Supabase subscriptions table if client succeeded
    if (hasPlus) {
      const days = packageType === 'yearly' ? 365 : 30;
      await setDevSubscription('plus', days).catch(() => {});
    }

    return { success: hasPlus, isPlus: hasPlus };
  } catch (err: unknown) {
    const errorObj = err as { userCancelled?: boolean; message?: string };
    if (errorObj?.userCancelled) {
      return { success: false, isPlus: false, message: 'Purchase cancelled.' };
    }
    return {
      success: false,
      isPlus: false,
      message: errorObj?.message || 'Purchase could not be completed.',
    };
  }
}

/** Log out user from Purchases */
export async function logOutPurchases(): Promise<void> {
  if (isExpoGo || !PurchasesModule || !isConfigured) {
    return;
  }
  try {
    await PurchasesModule.logOut();
  } catch (err) {
    console.warn('[Purchases] logOut error:', err);
  }
}

/** Restore existing purchases */
export async function restoreSubscriptionPurchases(): Promise<{
  success: boolean;
  isPlus: boolean;
  message?: string;
}> {
  if (isExpoGo || !PurchasesModule || !isConfigured) {
    // In dev / Expo Go, check the Supabase subscriptions table
    const sub = await getMySubscription();
    return {
      success: true,
      isPlus: sub.plan === 'plus',
      message: sub.plan === 'plus' ? 'shft+ subscription restored.' : 'No active subscription found.',
    };
  }

  try {
    const customerInfo = await PurchasesModule.restorePurchases();
    const hasPlus = Boolean(
      customerInfo.entitlements.active['plus'] || customerInfo.entitlements.active['shft_plus'],
    );
    if (hasPlus) {
      await setDevSubscription('plus', 365).catch(() => {});
    }
    return {
      success: true,
      isPlus: hasPlus,
      message: hasPlus ? 'shft+ subscription restored.' : 'No active subscription found.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not restore purchases.';
    return { success: false, isPlus: false, message: msg };
  }
}

