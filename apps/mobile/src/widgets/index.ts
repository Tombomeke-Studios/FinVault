// Getting the snapshot (lib/widget.ts) to the home-screen widgets (#160, #161).
// Android draws its widgets from JS; on iPhone the SwiftUI widget in
// targets/widget reads the snapshot from the shared App Group.
//
// Expo Go and the web have neither native module, and react-native-android-widget
// throws as soon as it is imported without one: always go through androidLib().

import React from 'react';
import { Platform, TurboModuleRegistry } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { parseSnapshot, signedOutSnapshot, type WidgetColors, type WidgetSnapshot } from '../lib/widget';
import { THEME } from '../theme';
import { ActionsWidget, BalanceWidget, BudgetsWidget, GoalsWidget, ReceiveWidget, SpendingWidget, TrendWidget, UpcomingWidget } from './AndroidWidgets';

const KEY = 'finvault.widget';
// Same names as in app.json and targets/widget.
const APP_GROUP = 'group.com.tombomekestudio.finvault';
const ANDROID_WIDGETS = {
  Balance: BalanceWidget, Actions: ActionsWidget, Trend: TrendWidget, Spending: SpendingWidget,
  Goals: GoalsWidget, Budgets: BudgetsWidget, Upcoming: UpcomingWidget, Receive: ReceiveWidget,
};
export type WidgetKind = keyof typeof ANDROID_WIDGETS;

function androidLib(): typeof import('react-native-android-widget') | null {
  if (Platform.OS !== 'android' || !TurboModuleRegistry.get('AndroidWidget')) return null;
  return require('react-native-android-widget');
}

export function widgetColors(): WidgetColors {
  const c = THEME.colors;
  return { bg: c.surface, surface: c.surfaceHi, text: c.text, text2: c.text2, pos: c.pos, neg: c.neg, warn: c.warn, accent: c.accent, onAccent: c.onAccent };
}

async function readSnapshot(): Promise<WidgetSnapshot> {
  try {
    const saved = await SecureStore.getItemAsync(KEY);
    if (saved) return parseSnapshot(saved, widgetColors());
  } catch { /* fall through: show the signed-out widget */ }
  return signedOutSnapshot(widgetColors());
}

const iosBridge = () => Platform.OS === 'ios' && !!(globalThis as any).expo?.modules?.ExtensionStorage;

/** False in Expo Go and on the web. */
export const widgetsAvailable = () => iosBridge() || !!androidLib();

// One update at a time: a slow one must never land after the clear at sign-out.
let queue: Promise<void> = Promise.resolve();

/** Saves the snapshot and redraws the widgets. Never throws: a widget may not break the app. */
export function updateWidgets(snapshot: WidgetSnapshot): Promise<void> {
  queue = queue.then(() => write(snapshot));
  return queue;
}

async function write(snapshot: WidgetSnapshot): Promise<void> {
  try {
    const lib = androidLib();
    if (lib) {
      await SecureStore.setItemAsync(KEY, JSON.stringify(snapshot));
      await Promise.all(Object.entries(ANDROID_WIDGETS).map(([widgetName, Widget]) => lib.requestWidgetUpdate({
        widgetName,
        renderWidget: ({ width, height }) => React.createElement(Widget, { lib, snapshot, width, height }),
      })));
    } else if (iosBridge()) {
      const { ExtensionStorage } = require('@bacons/apple-targets');
      new ExtensionStorage(APP_GROUP).set('snapshot', JSON.stringify(snapshot));
      ExtensionStorage.reloadWidget();
    }
  } catch (e) {
    console.warn('[widgets] Could not update:', e);
  }
}

/** Called wherever the session ends, so the home screen keeps nothing about the customer. */
export const clearWidgets = () => updateWidgets(signedOutSnapshot(widgetColors()));

/** Draws a widget when it is added or resized while the app is closed. Called once, from index.ts. */
export function registerWidgets(): void {
  const lib = androidLib();
  lib?.registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
    const Widget = ANDROID_WIDGETS[widgetInfo.widgetName as WidgetKind];
    if (!Widget || widgetAction === 'WIDGET_DELETED') return;
    renderWidget(React.createElement(Widget, { lib, snapshot: await readSnapshot(), width: widgetInfo.width, height: widgetInfo.height }));
  });
}

/** Android's own "add to home screen" dialog. False when the launcher has none. */
export async function pinWidget(widgetName: WidgetKind): Promise<boolean> {
  try { return (await androidLib()?.requestPinWidget({ widgetName })) ?? false; } catch { return false; }
}
