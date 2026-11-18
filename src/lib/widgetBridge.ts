// src/lib/widgetBridge.ts
// Data bridge for native iOS WidgetKit and Android AppWidget home-screen widgets.
// Serializes today's pick status to AsyncStorage and shared document directory for widget extensions.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LegacyFileSystem from 'expo-file-system/legacy';

export interface WidgetTodayData {
  groupId: string;
  groupName: string;
  status: 'filming' | 'filmed' | 'waiting' | 'missed' | 'none';
  statusText: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  coverUri?: string | null;
  deadline?: string | null;
  updatedAt: string;
}

const WIDGET_STORAGE_KEY = 'shft_widget_today_data';
const WIDGET_FILE_PATH = `${LegacyFileSystem.documentDirectory}widget_today.json`;

/**
 * Updates widget payload in AsyncStorage and writes JSON file for native extensions.
 */
export async function updateWidgetData(data: WidgetTodayData): Promise<void> {
  try {
    const json = JSON.stringify(data);
    await AsyncStorage.setItem(WIDGET_STORAGE_KEY, json);

    // Also persist to shared document file for iOS App Group or Android extension reader
    await LegacyFileSystem.writeAsStringAsync(WIDGET_FILE_PATH, json, {
      encoding: LegacyFileSystem.EncodingType.UTF8,
    });
  } catch (err) {
    console.warn('[WidgetBridge] updateWidgetData error:', err);
  }
}

/**
 * Reads currently saved widget payload.
 */
export async function getWidgetData(): Promise<WidgetTodayData | null> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as WidgetTodayData;
    }

    const fileInfo = await LegacyFileSystem.getInfoAsync(WIDGET_FILE_PATH);
    if (fileInfo.exists) {
      const fileContent = await LegacyFileSystem.readAsStringAsync(WIDGET_FILE_PATH);
      return JSON.parse(fileContent) as WidgetTodayData;
    }
  } catch (err) {
    console.warn('[WidgetBridge] getWidgetData error:', err);
  }
  return null;
}

/**
 * Clears widget payload from storage on logout.
 */
export async function clearWidgetData(): Promise<void> {
  try {
    await AsyncStorage.removeItem(WIDGET_STORAGE_KEY);
    const fileInfo = await LegacyFileSystem.getInfoAsync(WIDGET_FILE_PATH);
    if (fileInfo.exists) {
      await LegacyFileSystem.deleteAsync(WIDGET_FILE_PATH, { idempotent: true });
    }
  } catch (err) {
    console.warn('[WidgetBridge] clearWidgetData error:', err);
  }
}
