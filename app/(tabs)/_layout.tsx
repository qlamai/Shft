import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from '@/lib/i18n';
import { Colors, ZIndex } from '@/theme';

// ─── Precision thin-line geometric icons (pure Steve Jobs aesthetic) ─────────

function TodayIcon({ focused }: { focused: boolean }) {
  const stroke = focused ? Colors.textPrimary : Colors.textSecondary;
  return (
    <View style={iconStyles.container}>
      <View style={[iconStyles.todayBox, { borderColor: stroke }]}>
        <View style={[iconStyles.todayHeader, { backgroundColor: stroke }]} />
      </View>
    </View>
  );
}

function CameraIcon({ focused }: { focused: boolean }) {
  const stroke = focused ? Colors.textPrimary : Colors.textSecondary;
  return (
    <View style={iconStyles.container}>
      <View style={[iconStyles.cameraBody, { borderColor: stroke }]}>
        <View style={[iconStyles.cameraLens, { borderColor: stroke }]} />
      </View>
      <View style={[iconStyles.cameraBump, { backgroundColor: stroke }]} />
    </View>
  );
}

function ProfileIcon({ focused }: { focused: boolean }) {
  const stroke = focused ? Colors.textPrimary : Colors.textSecondary;
  return (
    <View style={iconStyles.container}>
      <View style={[iconStyles.profileHead, { borderColor: stroke }]} />
      <View style={[iconStyles.profileShoulders, { borderColor: stroke }]} />
    </View>
  );
}

const iconStyles = StyleSheet.create({
  container: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    overflow: 'hidden',
    justifyContent: 'flex-start',
  },
  todayHeader: {
    width: '100%',
    height: 3,
  },
  cameraBody: {
    width: 20,
    height: 15,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraLens: {
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  cameraBump: {
    position: 'absolute',
    top: 2,
    right: 5,
    width: 3,
    height: 2,
    borderRadius: 1,
  },
  profileHead: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    marginBottom: 1,
  },
  profileShoulders: {
    width: 16,
    height: 7,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 0,
  },
});

export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: [
          styles.tabBar,
          {
            height: 58 + Math.max(insets.bottom, 10),
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ],
        tabBarBackground: () => (
          <BlurView
            intensity={90}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        ),
        tabBarActiveTintColor: Colors.textPrimary,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tab_today'),
          tabBarIcon: ({ focused }) => <TodayIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="camera"
        options={{
          title: t('tab_camera'),
          tabBarIcon: ({ focused }) => <CameraIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tab_you'),
          tabBarIcon: ({ focused }) => <ProfileIcon focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    backgroundColor: Platform.OS === 'ios' ? 'transparent' : '#000000',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.hairline,
    elevation: 0,
    zIndex: ZIndex.tabBar,
    paddingTop: 6,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
});
