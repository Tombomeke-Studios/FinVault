import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Tappable, Shimmer } from './Motion';
import { Icon } from './Icon';
import { THEME, themedSheet, tint, hueColor } from '../theme';
import { amountsHidden } from '../privacy';
import { maskAmount } from '../lib/privacy';

// ---- Formatters ----
// `whole` drops cents via Intl options — never strip ".00" from the formatted
// string: nl-NL uses "." as the thousands separator, so "€ 4.000,00" would
// get mangled into "€ 40,00".
export function money(val: number, currency = 'EUR', opts?: { signed?: boolean; whole?: boolean }) {
  const formatted = Math.abs(val).toLocaleString('nl-NL', {
    style: 'currency',
    currency,
    ...(opts?.whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  });
  // The sign goes in front of the currency, so −€ 5 lines up with +€ 5 (nl-NL
  // itself writes "€ -5"). An amount that rounds to zero has no sign.
  const zero = !/[1-9]/.test(formatted);
  const out = zero ? formatted : val < 0 ? '−' + formatted : opts?.signed ? '+' + formatted : formatted;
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
  if (type === 'travel' || type === 'pocket') return THEME.colors.sky;
  return THEME.colors.accent;
}

export function walletIcon(type: string | undefined) {
  return type === 'savings' ? 'targetRing' : type === 'travel' ? 'plane' : type === 'pocket' ? 'globe' : 'card';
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
    exchange:  { color: c.sky,    icon: 'globe' },
    other:     { color: c.violet, icon: 'tag' },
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

// ---- Screen header ----
// One header for every screen: optional round back button (40 dp, 48 dp
// touch target), title from the type scale, optional subtitle and a slot
// on the right for a HeaderAction or text button.
export function ScreenHeader({ title, subtitle, onBack, right, flush }: {
  /** For a parent that already has side padding and a gap. */
  flush?: boolean;
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={[styles.screenHeader, flush && { paddingHorizontal: 0, marginBottom: 0, paddingTop: 0 }]}>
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
    alignSelf: 'flex-start',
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
