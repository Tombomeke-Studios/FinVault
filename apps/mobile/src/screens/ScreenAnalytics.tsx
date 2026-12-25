import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components/Icon';
import { AnimatedProgressBar, FadeSlideIn, Tappable } from '../components/Motion';
import { CategoryIcon, EmptyState, ScreenHeader, catColor, money } from '../components/UI';
import { CashflowBars, Donut } from '../components/Charts';
import { THEME, themedSheet } from '../theme';
import type { Agenda, AppData } from '../../App';
import { categorize } from '../lib/categories';
import { monthKey, txFlow } from '../lib/flow';
import { detectRecurring, monthlyCost, type Cadence } from '../lib/recurring';

interface AnalyticsProps {
  data: AppData;
  /** This month's budgets with what the server counts against each (#140, #156). */
  budgets: Agenda['budgets'];
  navigate: (route: string) => void;
  onBack: () => void;
}

const PER: Record<Cadence, string> = { weekly: 'week', monthly: 'month', yearly: 'year' };

export function ScreenAnalytics({ data, budgets, navigate, onBack }: AnalyticsProps) {
  // Everything here is this calendar month (spendByCat is built per month in App.tsx, #140).
  const cats = data.spendByCat.filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const total = cats.reduce((s, c) => s + c.amount, 0);
  const now = new Date();
  const month = now.toLocaleDateString('en-GB', { month: 'long' });
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const lastMonth = data.monthly[data.monthly.length - 2]?.out ?? 0;
  const mine = useMemo(() => new Set(data.wallets.map(w => w.id)), [data.wallets]);

  const merchants = useMemo(() => {
    const sums = new Map<string, { name: string; cat: string; amount: number; count: number }>();
    for (const t of data.transactions) {
      // Spending only: money out, not moves between my own wallets (#142).
      if (txFlow(t, mine) !== 'out' || monthKey(new Date(t.createdAt)) !== monthKey(new Date())) continue;
      const { merchant, cat } = categorize(t.description);
      const m = sums.get(merchant) ?? { name: merchant, cat, amount: 0, count: 0 };
      m.amount += Number(t.amount) || 0;
      m.count += 1;
      sums.set(merchant, m);
    }
    return [...sums.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [data.transactions, mine]);

  const recurring = useMemo(() => detectRecurring(data.transactions, mine, new Date()), [data.transactions, mine]);

  // Only what is spent in budgeted categories counts against the budgets: comparing
  // all spending with a groceries limit used to read "406% of budget" (#156).
  const limit = budgets.reduce((s, b) => s + b.monthlyLimit, 0);
  const used = budgets.reduce((s, b) => s + b.currentSpend, 0);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <ScreenHeader title="Insights" onBack={onBack} flush />

      <FadeSlideIn style={styles.card}>
        <Text style={styles.label}>Spent in {month}</Text>
        <Text style={styles.big}>{money(total)}</Text>
        <Text style={styles.note}>
          {money(total / now.getDate())} a day{lastMonth > 0 ? ` · ${money(lastMonth, 'EUR', { whole: true })} in all of last month` : ''}
        </Text>
        {cats.length > 0 ? (
          <View style={styles.donutRow}>
            <Donut size={136} thickness={16} segments={cats.map(c => ({ value: c.amount, color: catColor(c.hue) }))}>
              <CategoryIcon cat={cats[0].cat} size={40} />
              <Text style={styles.donutSub}>{Math.round((cats[0].amount / total) * 100)}%</Text>
            </Donut>
            <View style={styles.legend}>
              {cats.slice(0, 6).map(c => (
                <View key={c.cat} style={styles.legendRow}>
                  <View style={[styles.dot, { backgroundColor: catColor(c.hue) }]} />
                  <Text style={styles.legendLabel} numberOfLines={1}>{c.label}</Text>
                  <Text style={styles.legendAmt}>{money(c.amount, 'EUR', { whole: true })}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <EmptyState icon="chart" title="Nothing spent yet" body={`Your spending in ${month} will be sorted by category here.`} framed={false} />
        )}
      </FadeSlideIn>

      <FadeSlideIn delay={60} style={styles.card}>
        <Text style={[styles.title, { marginBottom: 14 }]} accessibilityRole="header">Cash flow</Text>
        <CashflowBars data={data.monthly} />
      </FadeSlideIn>

      <FadeSlideIn delay={100} style={styles.card}>
        <Head title="Subscriptions and regular payments" />
        {recurring.length === 0 ? (
          <Text style={styles.note}>Payments that come back every week, month or year will be listed here.</Text>
        ) : (
          <>
            <Text style={styles.note}>About {money(monthlyCost(recurring))} a month</Text>
            {recurring.slice(0, 6).map((r, i) => (
              <View key={r.key} style={[styles.row, i > 0 && styles.line]} accessible accessibilityLabel={`${r.merchant}, ${money(r.amount, r.currency)} per ${PER[r.cadence]}`}>
                <CategoryIcon cat={r.cat} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name} numberOfLines={1}>{r.merchant}</Text>
                  <Text style={styles.sub}>
                    {r.likely ? 'Probably again' : r.nextAt < now.getTime() ? 'Expected' : 'Next'} {new Date(r.nextAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.amount}>{money(r.amount, r.currency)}</Text>
                  <Text style={styles.sub}>per {PER[r.cadence]}</Text>
                </View>
              </View>
            ))}
          </>
        )}
      </FadeSlideIn>

      <FadeSlideIn delay={140} style={styles.card}>
        <Head title="Budgets" action={limit > 0 ? 'Edit' : 'Set a budget'} onPress={() => navigate('budgets')} />
        {limit > 0 ? (
          <>
            <Text style={styles.note}>
              {used > limit ? `${money(used - limit)} over budget` : `${money(limit - used)} left`} · {daysLeft === 0 ? 'last day' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to go`}
            </Text>
            <View style={{ gap: 14, marginTop: 14 }}>
              {budgets.map(b => (
                <View key={b.id} style={{ gap: 7 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={styles.legendLabel}>{b.category}</Text>
                    <Text style={styles.legendAmt}>{money(b.currentSpend, 'EUR', { whole: true })} of {money(b.monthlyLimit, 'EUR', { whole: true })}</Text>
                  </View>
                  <AnimatedProgressBar
                    pct={b.monthlyLimit > 0 ? (b.currentSpend / b.monthlyLimit) * 100 : 0} height={8}
                    color={b.currentSpend > b.monthlyLimit ? THEME.colors.neg : b.currentSpend >= b.monthlyLimit * (b.alertThreshold ?? 0.8) ? THEME.colors.warn : THEME.colors.accent}
                  />
                </View>
              ))}
            </View>
          </>
        ) : (
          <Text style={styles.note}>Give a category a monthly limit and get a warning before you reach it.</Text>
        )}
      </FadeSlideIn>

      {merchants.length > 0 && (
        <FadeSlideIn delay={180} style={styles.card}>
          <Head title="Top merchants" />
          {merchants.map((m, i) => (
            <View key={m.name} style={[styles.row, i > 0 && styles.line]}>
              <CategoryIcon cat={m.cat} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{m.name}</Text>
                <Text style={styles.sub}>{m.count === 1 ? '1 payment' : `${m.count} payments`}</Text>
              </View>
              <Text style={styles.amount}>{money(m.amount)}</Text>
            </View>
          ))}
        </FadeSlideIn>
      )}
    </ScrollView>
  );
}

function Head({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.head}>
      <Text style={[styles.title, { flex: 1 }]} accessibilityRole="header">{title}</Text>
      {action && (
        <Tappable onPress={onPress} hitSlop={14} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }} accessibilityRole="button" accessibilityLabel={`${title}: ${action}`}>
          <Text style={styles.link}>{action}</Text>
          <Icon name="chevRight" size={14} color={THEME.colors.accent} />
        </Tappable>
      )}
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: { padding: 16, gap: 16, paddingBottom: 88 },
  card: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.xl, borderWidth: 1, borderColor: THEME.colors.line, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  title: { ...THEME.type.section, color: THEME.colors.text },
  link: { fontSize: 14, fontWeight: '700', color: THEME.colors.accent },
  label: { fontSize: 13, color: THEME.colors.text2 },
  big: { fontSize: 34, fontWeight: '800', letterSpacing: -1, color: THEME.colors.text, marginTop: 2, fontVariant: ['tabular-nums'] },
  note: { fontSize: 13, lineHeight: 19, color: THEME.colors.text2 },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 18 },
  donutSub: { fontSize: 13, fontWeight: '700', color: THEME.colors.text, marginTop: 4 },
  legend: { flex: 1, gap: 10 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { flex: 1, fontSize: 13.5, fontWeight: '600', color: THEME.colors.text },
  legendAmt: { fontSize: 13, color: THEME.colors.text2, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: THEME.colors.line },
  name: { fontSize: 15, fontWeight: '600', color: THEME.colors.text },
  sub: { fontSize: 12, color: THEME.colors.text3, marginTop: 2 },
  amount: { fontSize: 15, fontWeight: '700', color: THEME.colors.text, fontVariant: ['tabular-nums'] },
}));
