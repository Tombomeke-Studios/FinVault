import React, { useEffect, useRef, useState } from 'react';
import { Animated, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Icon } from './Icon';
import { Avatar } from './UI';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from '../haptics';
import { ScaleIn, Tappable, useReducedMotion } from './Motion';
import { RingBell } from './Moments';
import { ScreenStack } from './ScreenStack';
import { TAB_ORDER } from '../lib/routes';
import { THEME, themedSheet } from '../theme';

interface ShellProps {
  history: readonly string[];
  setRoute: (r: string) => void;
  onBack: () => void;
  onSearch: () => void;
  user: { firstName: string; lastName: string; initials: string; plan: string } | null;
  render: (route: string) => React.ReactNode;
  unreadNotifications?: number;
}

const NAV_HEIGHT = 64;

const BOTTOM_NAV: { id: (typeof TAB_ORDER)[number]; label: string; icon: string }[] = [
  { id: 'overview',     label: 'Home',     icon: 'home' },
  { id: 'cards',        label: 'Cards',    icon: 'card' },
  { id: 'transfer',     label: 'Send',     icon: 'send' },
  { id: 'transactions', label: 'Activity', icon: 'list' },
  { id: 'hub',          label: 'Hub',      icon: 'grid' },
];

// Tab icon that springs up when its tab becomes active (#125).
function TabIcon({ name, active, color, size = 21 }: { name: string; active: boolean; color: string; size?: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();
  const was = useRef(active);
  useEffect(() => {
    if (active && !was.current && !reduced) {
      scale.setValue(0.78);
      Animated.spring(scale, { toValue: 1, tension: 240, friction: 7, useNativeDriver: true }).start();
    }
    was.current = active;
  }, [active]);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Icon name={name} size={size} color={color} />
    </Animated.View>
  );
}

const PILL_W = 48;

/** Avatar, search and notifications: on every tab, always one tap away (#153). */
function TopBar({ user, unread, setRoute, onSearch }: { user: ShellProps['user']; unread: number; setRoute: (r: string) => void; onSearch: () => void }) {
  return (
    <View style={styles.topBar}>
      <Tappable
        style={styles.topBtn}
        onPress={() => setRoute('settings')}
        accessibilityLabel="Profile and settings"
        accessibilityRole="button"
      >
        <Avatar initials={user?.initials || 'FV'} size={36} />
      </Tappable>
      <Tappable style={styles.search} onPress={onSearch} accessibilityRole="search" accessibilityLabel="Search payments, people and screens">
        <Icon name="search" size={16} color={THEME.colors.text3} />
        <Text style={styles.searchText}>Search</Text>
      </Tappable>
      <Tappable
        style={styles.topBtn}
        onPress={() => setRoute('notifications')}
        accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        accessibilityRole="button"
      >
        <RingBell count={unread}><Icon name="bell" size={21} color={THEME.colors.text2} /></RingBell>
        {unread > 0 && (
          <ScaleIn key={unread} style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
          </ScaleIn>
        )}
      </Tappable>
    </View>
  );
}

export function Shell({ history, setRoute, onBack, onSearch, user, render, unreadNotifications = 0 }: ShellProps) {
  // Android draws edge-to-edge: without the bottom inset the tabs sit under the
  // system navigation bar (gesture pill or 3-button bar).
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();

  // One highlight pill that glides between tabs. It stays on the tab a page was
  // opened from, so it always tells which tab Back leads to.
  const [barW, setBarW] = useState(0);
  const [pillTop, setPillTop] = useState(8);
  const tabIdx = Math.max(0, TAB_ORDER.indexOf(history[0] as any));
  const pillX = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!barW) return;
    const itemW = barW / TAB_ORDER.length;
    const x = tabIdx * itemW + (itemW - PILL_W) / 2;
    if (!placed.current || reduced) { pillX.setValue(x); placed.current = true; }
    else Animated.spring(pillX, { toValue: x, tension: 170, friction: 20, useNativeDriver: true }).start();
  }, [tabIdx, barW]);

  return (
    <View style={styles.container}>
      <ScreenStack
        history={history}
        onBack={onBack}
        render={render}
        header={<TopBar user={user} unread={unreadNotifications} setRoute={setRoute} onSearch={onSearch} />}
      />

      {/* Bottom sticky navigation row */}
      <View
        style={[styles.navBar, { paddingBottom: insets.bottom, height: NAV_HEIGHT + insets.bottom }]}
        accessibilityRole="tablist"
        onLayout={e => setBarW(e.nativeEvent.layout.width)}
      >
        <Animated.View pointerEvents="none" style={[styles.pill, { top: pillTop, transform: [{ translateX: pillX }] }]} />
        {BOTTOM_NAV.map((nav, i) => {
          const active = i === tabIdx;
          const send = nav.id === 'transfer';
          return (
            <TouchableOpacity
              key={nav.id}
              onPress={() => { if (!active || history.length > 1) haptic.select(); setRoute(nav.id); }}
              style={styles.navItem}
              activeOpacity={0.75}
              accessibilityLabel={send ? 'Send money' : nav.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <View style={send ? styles.sendBtn : styles.navIconWrap} onLayout={i === 0 ? e => setPillTop(e.nativeEvent.layout.y) : undefined}>
                <TabIcon name={nav.icon} size={send ? 20 : 21} active={active} color={send ? THEME.colors.onAccent : active ? THEME.colors.accent : THEME.colors.text2} />
              </View>
              <Text style={[styles.navText, { color: active ? THEME.colors.accent : THEME.colors.text2 }]} numberOfLines={1}>{nav.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
  topBar: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  topBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 16,
    borderRadius: THEME.radius.pill,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  searchText: { fontSize: 14, fontWeight: '500', color: THEME.colors.text3 },
  badge: {
    position: 'absolute',
    top: 5,
    right: 3,
    backgroundColor: THEME.colors.neg,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: THEME.colors.bg,
  },
  badgeText: { color: THEME.colors.onNeg, fontSize: 10, fontWeight: '800', letterSpacing: -0.3 },
  navBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'stretch',
    borderTopWidth: 1,
    borderTopColor: THEME.colors.line,
    backgroundColor: THEME.colors.surface,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    flex: 1,
    gap: 4,
    minHeight: 48,
  },
  navIconWrap: {
    width: PILL_W,
    height: 30,
    borderRadius: THEME.radius.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pill: {
    position: 'absolute',
    left: 0,
    width: PILL_W,
    height: 30,
    borderRadius: THEME.radius.xl,
    backgroundColor: THEME.colors.accentSoft,
  },
  navText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  // Send stays the visual primary action, but inside the bar (no overlap
  // with the content above) and with a label like the other tabs.
  sendBtn: {
    width: PILL_W,
    height: 30,
    borderRadius: THEME.radius.xl,
    backgroundColor: THEME.colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
