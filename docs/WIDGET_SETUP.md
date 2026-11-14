# shft Home-Screen & Lock-Screen Widget Setup Guide

This document outlines the architecture, native code targets, and setup steps for the **shft Today Widget** across iOS (WidgetKit) and Android (AppWidget / Glance).

---

## 1. Design & Product Specs

Following the **Steve Jobs standard** for shft:
- **Canvas**: Pure Black (`#000000`).
- **Surface**: Graphite tile (`#1C1C1E`).
- **Typography**: San Francisco / Roboto tabular numerals and clean uppercase overlines.
- **Accent**: Amber (`#FF9F0A`) used **only** for the live "Today / Filming" pulsing indicator.
- **Sizes**:
  - **Small (2x2)**: Group name, author avatar/initials, and status badge ("FILMING" with amber dot, or "WATCH" with timestamp).
  - **Medium (4x2)**: Group name, today's prompt headline, author name, filming status, and deadline countdown.
  - **Lock Screen Circular/Rectangular**: Daily status ring with remaining hours before 11:59 PM.

---

## 2. Architecture & Data Bridge

The React Native application serializes today's active filming status using `src/lib/widgetBridge.ts`:
1. Writes to `AsyncStorage` under key `shft_widget_today_data`.
2. Writes to shared document path `${documentDirectory}widget_today.json`.
3. In production native builds, writes to the iOS **App Group** (`group.com.shft.app`) and Android **SharedPreferences** (`shft_widget_prefs`).

Payload schema (`WidgetTodayData`):
```json
{
  "groupId": "uuid",
  "groupName": "Lost from height",
  "status": "filming",
  "statusText": "Aura is filming today",
  "authorName": "Aura",
  "authorAvatarUrl": "https://...",
  "coverUri": "file:///...",
  "deadline": "2026-11-14T18:29:00.000Z",
  "updatedAt": "2026-11-14T09:00:00.000Z"
}
```

---

## 3. iOS WidgetKit Implementation

### A. App Group Configuration
1. Open `ios/shft.xcworkspace` in Xcode.
2. In Signing & Capabilities for both `shft` and `shftWidgetExtension`, add **App Groups**:
   - Check `group.com.shft.app`.

### B. Widget Target Code (`ios/shftWidget/shftWidget.swift`)
```swift
import WidgetKit
import SwiftUI

struct ShftTodayEntry: TimelineEntry {
    let date: Date
    let groupName: String
    let statusText: String
    let isLive: Bool
    let authorName: String
}

struct ShftTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> ShftTodayEntry {
        ShftTodayEntry(date: Date(), groupName: "shft", statusText: "Someone is filming today", isLive: true, authorName: "Friend")
    }

    func getSnapshot(in context: Context, completion: @escaping (ShftTodayEntry) -> Void) {
        completion(loadData())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ShftTodayEntry>) -> Void) {
        let entry = loadData()
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 30, to: Date())!
        let timeline = Timeline(entries: [entry], policy: .after(nextUpdate))
        completion(timeline)
    }

    private func loadData() -> ShftTodayEntry {
        guard let sharedDefaults = UserDefaults(suiteName: "group.com.shft.app"),
              let rawJson = sharedDefaults.string(forKey: "shft_widget_today_data"),
              let data = rawJson.data(using: .utf8),
              let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return ShftTodayEntry(date: Date(), groupName: "shft", statusText: "No vlogs today", isLive: false, authorName: "")
        }

        let groupName = dict["groupName"] as? String ?? "shft"
        let statusText = dict["statusText"] as? String ?? "Today"
        let status = dict["status"] as? String ?? "waiting"
        let author = dict["authorName"] as? String ?? "Friend"
        let isLive = (status == "filming" || status == "waiting")

        return ShftTodayEntry(date: Date(), groupName: groupName, statusText: statusText, isLive: isLive, authorName: author)
    }
}

struct ShftWidgetEntryView: View {
    var entry: ShftTimelineProvider.Entry

    var body: some View {
        ZStack {
            Color.black.edgesIgnoringSafeArea(.all)
            
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 5) {
                    if entry.isLive {
                        Circle()
                            .fill(Color(red: 1.0, green: 0.62, blue: 0.04)) // #FF9F0A amber
                            .frame(width: 7, height: 7)
                    }
                    Text(entry.groupName.uppercased())
                        .font(.system(size: 11, weight: .bold))
                        .foregroundColor(Color(white: 0.55))
                    Spacer()
                }

                Spacer()

                Text(entry.statusText)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(.white)
                    .lineLimit(2)

                Text("shft")
                    .font(.system(size: 10, weight: .medium))
                    .foregroundColor(Color(white: 0.35))
            }
            .padding(14)
        }
    }
}

@main
struct ShftWidgetBundle: WidgetBundle {
    var body: some Widget {
        StaticConfiguration(kind: "com.shft.todayWidget", provider: ShftTimelineProvider()) { entry in
            ShftWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("shft Daily Filming")
        .description("Track who is filming today in your friend group.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
```

---

## 4. Android AppWidget Implementation

### A. Widget Provider (`android/app/src/main/java/com/shft/ShftWidgetProvider.kt`)
```kotlin
package com.shft

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews
import org.json.JSONObject

class ShftWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val prefs = context.getSharedPreferences("shft_widget_prefs", Context.MODE_PRIVATE)
        val jsonStr = prefs.getString("shft_widget_today_data", null)

        for (appWidgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.shft_widget_layout)

            if (jsonStr != null) {
                try {
                    val obj = JSONObject(jsonStr)
                    views.setTextViewText(R.id.widget_group_name, obj.optString("groupName", "shft").uppercase())
                    views.setTextViewText(R.id.widget_status_text, obj.optString("statusText", "Filming today"))
                } catch (e: Exception) {
                    views.setTextViewText(R.id.widget_status_text, "All caught up")
                }
            } else {
                views.setTextViewText(R.id.widget_group_name, "SHFT")
                views.setTextViewText(R.id.widget_status_text, "Today's vlog")
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
```

### B. Layout XML (`android/app/src/main/res/layout/shft_widget_layout.xml`)
```xml
<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#000000"
    android:orientation="vertical"
    android:padding="16dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <View
            android:layout_width="8dp"
            android:layout_height="8dp"
            android:layout_marginEnd="6dp"
            android:background="@drawable/amber_dot" />

        <TextView
            android:id="@+id/widget_group_name"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="GROUP"
            android:textColor="#8E8E93"
            android:textSize="11sp"
            android:textStyle="bold" />
    </LinearLayout>

    <Space
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1" />

    <TextView
        android:id="@+id/widget_status_text"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Aura is filming today"
        android:textColor="#FFFFFF"
        android:textSize="15sp"
        android:textStyle="bold" />
</LinearLayout>
```

---

## 5. Verification Checklist

1. **Serialization**: Invoking `updateWidgetData(...)` in `src/lib/widgetBridge.ts` writes valid JSON to disk.
2. **Persistence**: `getWidgetData()` recovers the payload on fresh app launch.
3. **Daily Sync**: App triggers `updateWidgetData` whenever the Today feed or Daily Pick query resolves.
