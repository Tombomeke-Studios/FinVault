import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Tappable, Shimmer } from './Motion';
import Svg, { Circle, Path } from 'react-native-svg';
import { Icon } from './Icon';
import { THEME, themedSheet, tint, hueColor } from '../theme';
import { amountsHidden } from '../privacy';
import { maskAmount } from '../lib/privacy';

// ---- Formatters ----
// `whole` drops cents via Intl options — never strip ".00" from the formatted
// string: nl-NL uses "." as the thousands separator, so "€ 4.000,00" would
// get mangled into "€ 40,00".
export function money(val: number, currency = 'EUR', opts?: { signed?: boolean; whole?: boolean }) {
  const formatted = val.toLocaleString('nl-NL', {
    style: 'currency',
    currency,
    ...(opts?.whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  });
  const out = opts?.signed && val > 0 ? '+' + formatted : formatted;
  // Privacy mode (#129): every amount in the app hides at once.
  return amountsHidden() ? maskAmount(out) : out;
}

export function relTime(ts: number) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'Just now';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Goal colour for a stored hue; deep ink in light mode so it stays legible. */
export function catColor(hue: number) {
  return hueColor(hue);
}

/** Wallet-type colour (both apps): checking = accent, savings = violet,
 *  travel = sky. Read at render time so it follows the theme. */
export function walletColor(type: string | undefined) {
  if (type === 'savings') return THEME.colors.violet;
  if (type === 'travel') return THEME.colors.sky;
  return THEME.colors.accent;
}

// ---- CategoryIcon ----
export function CategoryIcon({ cat, size = 36 }: { cat: string; size?: number }) {
  const c = THEME.colors;
  const cats: Record<string, { color: string; icon: string }> = {
    deposit:   { color: c.pos,    icon: 'arrowDownLeft' },
    transfer:  { color: c.violet, icon: 'send' },
    internal:  { color: c.text2,  icon: 'repeat' },
    groceries: { color: c.green,  icon: 'cart' },
    dining:    { color: c.orange, icon: 'coffee' },
    transport: { color: c.info,   icon: 'car' },
    shopping:  { color: c.pink,   icon: 'bag' },
    bills:     { color: c.sky,    icon: 'bolt' },
    subs:      { color: c.pink,   icon: 'repeat' },
    health:    { color: c.neg,    icon: 'heart' },
    travel:    { color: c.cyan,   icon: 'plane' },
  };

  const m = cats[cat] || cats.transfer;

  return (
    <View style={[styles.catCircle, { width: size, height: size, borderRadius: size / 2, backgroundColor: tint(m.color) }]}>
      <Icon name={m.icon} size={size * 0.5} color={m.color} />
    </View>
  );
}

// ---- Delta ----
export function Delta({ value }: { value: number }) {
  const isPos = value >= 0;
  return (
    <View style={[styles.delta, { backgroundColor: tint(isPos ? THEME.colors.pos : THEME.colors.neg, 0.13) }]}>
      <Icon name={isPos ? 'arrowUpRight' : 'arrowDownLeft'} size={12} color={isPos ? THEME.colors.pos : THEME.colors.neg} />
      <Text style={[styles.deltaText, { color: isPos ? THEME.colors.pos : THEME.colors.neg }]}>
        {Math.abs(value).toFixed(1)}%
      </Text>
    </View>
  );
}

// ---- Progress Ring ----
export function Ring({ pct, size = 52, thickness = 6, color = THEME.colors.accent, children }: {
  pct: number;
  size?: number;
  thickness?: number;
  color?: string;
  children?: React.ReactNode;
}) {
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const strokeDashoffset = circ - (Math.min(100, Math.max(0, pct)) / 100) * circ;

  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={THEME.colors.line} strokeWidth={thickness} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={thickness}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

// ---- Donut Chart ----
export function Donut({ size = 100, thickness = 14, segments, children }: {
  size?: number;
  thickness?: number;
  segments: Array<{ value: number; color: string }>;
  children?: React.ReactNode;
}) {
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  let accumulatedPercent = 0;

  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={THEME.colors.line} strokeWidth={thickness} fill="none" />
        {segments.map((seg, i) => {
          const valPct = total > 0 ? (seg.value / total) * 100 : 0;
          const strokeDashoffset = circ - (valPct / 100) * circ;
          const rotation = (accumulatedPercent / 100) * 360 - 90;
          accumulatedPercent += valPct;

          return (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={seg.color}
              strokeWidth={thickness}
              strokeDasharray={`${circ} ${circ}`}
              strokeDashoffset={strokeDashoffset}
              fill="none"
              transform={`rotate(${rotation} ${size / 2} ${size / 2})`}
            />
          );
        })}
      </Svg>
      <View style={{ alignItems: 'center' }}>
        {children}
      </View>
    </View>
  );
}

// ---- Sparkline Trend Chart ----
export function Sparkline({ data, h = 60 }: { data: number[]; h?: number }) {
  const [width, setWidth] = React.useState(0);
  if (!data || data.length < 2) return null;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const dx = width > 0 ? width / (data.length - 1) : 0;

  const points = data.map((val, idx) => {
    const x = idx * dx;
    const y = h - ((val - min) / range) * (h - 8) - 4;
    return `${x},${y}`;
  });

  const path = `M ${points.map(p => p.replace(',', ' ')).join(' L ')}`;

  return (
    <View
      style={{ height: h, width: '100%', overflow: 'hidden' }}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Svg height={h} width={width}>
          <Path d={path} fill="none" stroke={THEME.colors.accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      )}
    </View>
  );
}

// ---- Cash Flow Bar Chart ----
export function Bars({ data, h = 140 }: { data: { m: string; in: number; out: number }[]; h?: number }) {
  if (!data || data.length === 0) return null;
  const maxVal = Math.max(...data.flatMap(d => [d.in, d.out]), 1);
  const barW = 10;
  const gap = 4;
  const groupW = barW * 2 + gap + 14;
  return (
    <View style={{ height: h + 20, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
      {data.map((d, i) => (
        <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: h }}>
            <View style={{ width: barW, height: Math.max(4, (d.in / maxVal) * h), backgroundColor: THEME.colors.accent, borderRadius: 3 }} />
            <View style={{ width: barW, height: Math.max(4, (d.out / maxVal) * h), backgroundColor: THEME.colors.neg, opacity: 0.6, borderRadius: 3 }} />
          </View>
          <Text style={{ fontSize: 9, color: THEME.colors.text3, fontWeight: 'bold' }}>{d.m}</Text>
        </View>
      ))}
    </View>
  );
}

// ---- Screen header ----
// One header for every screen: optional round back button (40 dp, 48 dp
// touch target), title from the type scale, optional subtitle and a slot
// on the right for a HeaderAction or text button.
export function ScreenHeader({ title, subtitle, onBack, right }: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.screenHeader}>
      {onBack && (
        <Tappable onPress={onBack} style={styles.backBtn} hitSlop={4} accessibilityRole="button" accessibilityLabel="Go back">
          <Icon name="arrowLeft" size={20} color={THEME.colors.text} />
        </Tappable>
      )}
      <View style={styles.screenHeaderText}>
        <Text style={styles.screenTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={styles.screenSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** Round accent button for a header's primary action (add, new, …). */
export function HeaderAction({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Tappable style={styles.headerAction} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={18} color={THEME.colors.onAccent} />
    </Tappable>
  );
}

// ---- Empty state ----
// Icon in a soft accent circle, a short title, one friendly line and an
// optional action. `framed` (default) draws it as a card with the screen's
// 16 px side margins; pass framed={false} inside an existing card or list.
export function EmptyState({ icon, title, body, actionLabel, onAction, framed = true }: {
  icon: string;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  framed?: boolean;
}) {
  return (
    <View style={[styles.empty, framed && styles.emptyFramed]}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={24} color={THEME.colors.accent} />
      </View>
      <Text style={styles.emptyTitle} accessibilityRole="header">{title}</Text>
      {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <Tappable style={styles.emptyAction} onPress={onAction} accessibilityRole="button">
          <Text style={styles.emptyActionText}>{actionLabel}</Text>
        </Tappable>
      ) : null}
    </View>
  );
}

// ---- ListStatus (#145) ----
// What a sub-screen shows before its list is known: shimmer rows while it
// loads, and an error with Retry when the request failed. Without it the
// empty state ("No budgets") flashed while loading and stood in for "offline".
export type LoadStatus = 'loading' | 'ready' | 'error';

export function ListStatus({ status, onRetry, rows = 3 }: { status: LoadStatus; onRetry: () => void; rows?: number }) {
  if (status === 'error') {
    return (
      <EmptyState
        icon="wifiOff"
        title="Couldn't load this"
        body="Check your connection, then try again."
        actionLabel="Retry"
        onAction={onRetry}
      />
    );
  }
  if (status !== 'loading') return null;
  return (
    <View style={styles.loadingList} accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.loadingRow}>
          <Shimmer width={40} height={40} borderRadius={20} />
          <View style={{ flex: 1, gap: 8 }}>
            <Shimmer width="60%" height={14} />
            <Shimmer width="35%" height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

// ---- Avatar ----
export function Avatar({ initials, size = 38 }: { initials: string; size?: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.4 }]}>{initials}</Text>
    </View>
  );
}

// ---- Styles ----
const styles = themedSheet(() => StyleSheet.create({
  loadingList: { marginHorizontal: THEME.spacing.gap, gap: 10 },
  loadingRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14,
    backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg,
  },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: THEME.spacing.gap,
    paddingTop: THEME.spacing.md,
    marginBottom: THEME.spacing.gap,
  },
  screenHeaderText: { flex: 1, minWidth: 0 },
  screenTitle: { ...THEME.type.title, color: THEME.colors.text },
  screenSubtitle: { ...THEME.type.caption, color: THEME.colors.text3, marginTop: 2 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAction: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: THEME.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
  },
  emptyFramed: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    marginHorizontal: THEME.spacing.gap,
    paddingVertical: 36,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: THEME.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { ...THEME.type.cardTitle, color: THEME.colors.text, textAlign: 'center' },
  emptyBody: { ...THEME.type.caption, color: THEME.colors.text2, textAlign: 'center', lineHeight: 19, marginTop: 6, maxWidth: 280 },
  emptyAction: {
    marginTop: 18,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: THEME.radius.pill,
    backgroundColor: THEME.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: { color: THEME.colors.onAccent, fontSize: 14, fontWeight: '700' },
  catCircle: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  delta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: THEME.radius.pill,
  },
  deltaText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  avatar: {
    backgroundColor: tint(THEME.colors.violet, 0.22),
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: tint(THEME.colors.violet, 0.4),
  },
  avatarText: {
    color: THEME.colors.violet,
    fontWeight: 'bold',
  },
}));
