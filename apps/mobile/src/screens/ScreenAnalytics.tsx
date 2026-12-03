import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Platform } from 'react-native';
import { Icon } from '../components/Icon';
import { Tappable } from '../components/Motion';
import { money, catColor, Donut, Bars, CategoryIcon, Delta } from '../components/UI';
import { THEME, themedSheet } from '../theme';
import type { AppData } from '../../App';
import { categorize } from '../lib/categories';
import { monthKey, txFlow } from '../lib/flow';

// iOS has no 'monospace' family; it would silently fall back to the proportional system font.
const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

interface AnalyticsProps {
  data: AppData;
  /** Sum of this month's limits on the Budgets screen; null when none are set (#140). */
  monthlyBudget?: number | null;
  onOpenBudgets?: () => void;
}

export function ScreenAnalytics({ data, monthlyBudget = null, onOpenBudgets }: AnalyticsProps) {
  const budget = monthlyBudget ?? 0;
  const hasBudget = budget > 0;

  // Everything here is this calendar month (spendByCat is built per month in App.tsx, #140).
  const cats = [...data.spendByCat].sort((a, b) => b.amount - a.amount);
  const total = cats.reduce((s, c) => s + c.amount, 0);
  const totalSaved = data.goals.reduce((s, g) => s + g.saved, 0);

  const prevMonth = data.monthly[data.monthly.length - 2] || { in: 0, out: 0 };
  const spentDelta = prevMonth.out > 0
    ? parseFloat(((total - prevMonth.out) / prevMonth.out * 100).toFixed(1))
    : 0;
  const daysElapsed = new Date().getDate();
  const avgDay = daysElapsed > 0 ? total / daysElapsed : 0;
  const prevAvgDay = prevMonth.out > 0 ? prevMonth.out / 30 : 0;
  const avgDayDelta = prevAvgDay > 0
    ? parseFloat(((avgDay - prevAvgDay) / prevAvgDay * 100).toFixed(1))
    : 0;
  const totalTarget = data.goals.reduce((s, g) => s + g.target, 0);
  const savedPct = totalTarget > 0
    ? parseFloat(((totalSaved / totalTarget) * 100).toFixed(1))
    : 0;

  const topMerchants = useMemo(() => {
    const myWalletIds = new Set(data.wallets.map((w: any) => w.id));
    const thisMonth = monthKey(new Date());
    const sums: Record<string, { name: string; cat: string; amount: number }> = {};
    data.transactions.forEach((t: any) => {
      // Spending only: money out, not moves between my own wallets (#142).
      if (txFlow(t, myWalletIds) !== 'out' || monthKey(new Date(t.createdAt)) !== thisMonth) return;
      const { merchant, cat } = categorize(t.description);
      const amt = typeof t.amount === 'number' ? t.amount : parseFloat(String(t.amount)) || 0;
      if (!sums[merchant]) sums[merchant] = { name: merchant, cat, amount: 0 };
      sums[merchant].amount += amt;
    });
    const sorted = Object.values(sums).sort((a, b) => b.amount - a.amount).slice(0, 3);
    // No invented merchants when there is no spending (#140): the card shows an empty state.
    return sorted;
  }, [data.transactions, data.wallets]);

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate();

  const STATS = [
    { label: 'Total spent',  value: money(total),                       delta: spentDelta,   icon: 'trend'  },
    { label: 'vs budget',    value: hasBudget ? `${Math.round((total / budget) * 100)}%` : '—', sub: hasBudget ? `of ${money(budget, 'EUR', { whole: true })}` : 'No budgets set', icon: 'target' },
    { label: 'Avg / day',    value: money(avgDay),                       delta: avgDayDelta,  icon: 'clock'  },
    { label: 'Saved',        value: money(totalSaved),                   sub: `${savedPct}% of goals`,       icon: 'flame'  },
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Insights</Text>
        <Text style={styles.subtitle}>Where your money goes.</Text>
      </View>

      {/* Stat cards 2x2 */}
      <View style={styles.statsGrid}>
        {STATS.map(s => (
          <View key={s.label} style={[styles.card, styles.statCard]}>
            <View style={styles.statHeader}>
              <Text style={styles.statLabel}>{s.label}</Text>
              <Icon name={s.icon} size={14} color={THEME.colors.text3} />
            </View>
            <Text style={styles.statValue}>{s.value}</Text>
            <View style={{ marginTop: 4 }}>
              {s.delta !== undefined
                ? <Delta value={s.delta} />
                : <Text style={styles.statSub}>{s.sub}</Text>}
            </View>
          </View>
        ))}
      </View>

      {/* Spending by category donut */}
      {cats.length > 0 && (
        <View style={[styles.card, styles.section]}>
          <Text style={styles.sectionTitle}>By category</Text>
          <View style={styles.donutRow}>
            <Donut size={148} thickness={20} segments={cats.map(c => ({ value: c.amount, color: catColor(c.hue) }))}>
              <Text style={styles.donutTotal}>{money(total, 'EUR', { whole: true })}</Text>
              <Text style={styles.donutSub}>spent</Text>
            </Donut>
            <View style={styles.legend}>
              {cats.map(c => {
                const pct = total > 0 ? Math.round((c.amount / total) * 100) : 0;
                return (
                  <View key={c.cat} style={styles.legendRow}>
                    <View style={[styles.dot, { backgroundColor: catColor(c.hue) }]} />
                    <Text style={styles.legendLabel} numberOfLines={1}>{c.label}</Text>
                    <Text style={styles.legendAmt}>{pct}%</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      )}

      {/* Cash flow bars */}
      <View style={[styles.card, styles.section]}>
        <View style={styles.cashFlowHeader}>
          <Text style={styles.sectionTitle}>Cash flow</Text>
          <View style={styles.cashFlowLegend}>
            <View style={[styles.legendDot, { backgroundColor: THEME.colors.accent }]} />
            <Text style={styles.cashFlowLegendText}>In</Text>
            <View style={[styles.legendDot, { backgroundColor: THEME.colors.text3 }]} />
            <Text style={styles.cashFlowLegendText}>Out</Text>
          </View>
        </View>
        <Bars data={data.monthly} h={120} />
      </View>

      {/* Monthly budget: the sum of the Budgets screen's limits (#140) */}
      <View style={[styles.card, styles.section]}>
        <View style={styles.budgetHeader}>
          <Text style={styles.sectionTitle}>Monthly budget</Text>
          <Tappable onPress={onOpenBudgets} style={styles.budgetDisplay} accessibilityRole="button" accessibilityLabel={hasBudget ? 'Edit budgets' : 'Set a budget'}>
            <Text style={styles.budgetText}>
              {hasBudget ? `${money(total, 'EUR', { whole: true })} / ${money(budget, 'EUR', { whole: true })}` : 'Set a budget'}
            </Text>
            <Icon name="chevRight" size={12} color={THEME.colors.text3} />
          </Tappable>
        </View>
        {hasBudget ? (
          <>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, {
                width: `${Math.min(100, (total / budget) * 100)}%` as any,
                backgroundColor: total > budget ? THEME.colors.neg : THEME.colors.accent,
              }]} />
            </View>
            <Text style={styles.budgetNote}>
              {total > budget
                ? `${money(total - budget, 'EUR', { whole: true })} over budget this month`
                : `${money(budget - total, 'EUR', { whole: true })} under budget · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}
            </Text>
          </>
        ) : (
          <Text style={styles.budgetNote}>Set monthly limits per category on the Budgets screen to see how this month is going.</Text>
        )}
      </View>

      {/* Top merchants */}
      <View style={[styles.card, styles.section]}>
        <Text style={styles.sectionTitle}>Top merchants</Text>
        {topMerchants.length === 0 && (
          <Text style={styles.budgetNote}>No spending this month yet.</Text>
        )}
        {topMerchants.map(m => (
          <View key={m.name} style={styles.merchantRow}>
            <CategoryIcon cat={m.cat} size={38} />
            <Text style={styles.merchantName}>{m.name}</Text>
            <Text style={styles.merchantAmt}>{money(m.amount)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: { padding: 16, gap: 16, paddingBottom: 88 },
  header: { paddingBottom: 4 },
  title: { ...THEME.type.title, color: THEME.colors.text },
  subtitle: { ...THEME.type.caption, color: THEME.colors.text3, marginTop: 2 },
  card: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flex: 1, flexBasis: '47%', padding: 16 },
  statHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statLabel: { fontSize: 11, fontWeight: 'bold', color: THEME.colors.text3, textTransform: 'uppercase', letterSpacing: 0.8 },
  statValue: { fontSize: 20, fontWeight: 'bold', color: THEME.colors.text, marginTop: 8, fontFamily: MONO },
  statSub: { fontSize: 11, color: THEME.colors.text3 },
  section: { padding: 16 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: THEME.colors.text, marginBottom: 14, letterSpacing: -0.2 },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  donutTotal: { fontSize: 16, fontWeight: 'bold', color: THEME.colors.text, textAlign: 'center' },
  donutSub: { fontSize: 10, color: THEME.colors.text3, textAlign: 'center' },
  legend: { flex: 1, gap: 10 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { flex: 1, fontSize: 13, color: THEME.colors.text2, fontWeight: '600' },
  legendAmt: { fontSize: 12, color: THEME.colors.text3, fontFamily: MONO },
  cashFlowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cashFlowLegend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cashFlowLegendText: { fontSize: 11, color: THEME.colors.text3 },
  legendDot: { width: 8, height: 8, borderRadius: 3 },
  budgetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  budgetDisplay: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  budgetText: { fontSize: 13, color: THEME.colors.text2, fontFamily: MONO },
  progressTrack: { height: 10, borderRadius: 99, backgroundColor: THEME.colors.surface2, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 99 },
  budgetNote: { marginTop: 10, fontSize: 13, color: THEME.colors.text2 },
  merchantRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: THEME.colors.line },
  merchantName: { flex: 1, fontSize: 14, fontWeight: '600', color: THEME.colors.text },
  merchantAmt: { fontSize: 14, fontWeight: 'bold', color: THEME.colors.text, fontFamily: MONO },
}));
