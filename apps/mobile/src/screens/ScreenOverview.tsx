import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Animated } from 'react-native';
import { Icon } from '../components/Icon';
import { money, Sparkline, relTime, CategoryIcon, Ring, catColor, Delta, walletColor, EmptyState } from '../components/UI';
import { BankCard } from '../components/BankCard';
import { PressableScale, FadeSlideIn, AnimatedProgressBar, ScaleIn, AnimatedCard, BalanceDisplay, useParallax, Shimmer, Tappable } from '../components/Motion';
import { THEME, themedSheet, tint } from '../theme';
import type { AppData } from '../../App';
import { signedAmount, txFlow } from '../lib/flow';
import { walletLabel } from '../lib/wallets';

interface OverviewProps {
  navigate: (r: string) => void;
  data: AppData;
  onTopup: () => void;
  onRefresh?: () => Promise<void>;
  /** First load still running: show skeletons instead of zero balances (#125). */
  loading?: boolean;
  /** Privacy mode (#129). */
  amountsHidden?: boolean;
  onToggleAmounts?: () => void;
}

// Placeholder shapes in the layout of the real screen, so content settles in
// place instead of popping in.
function OverviewSkeleton() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} scrollEnabled={false}
      accessibilityLabel="Loading your accounts" accessibilityState={{ busy: true }}>
      <View style={{ gap: 8 }}>
        <Shimmer width={110} height={13} />
        <Shimmer width={160} height={24} />
      </View>
      <View style={skel.hero}>
        <Shimmer width={90} height={12} />
        <Shimmer width={200} height={38} borderRadius={10} />
        <Shimmer width={130} height={12} />
      </View>
      <View style={skel.actions}>
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={{ alignItems: 'center', gap: 8 }}>
            <Shimmer width={52} height={52} borderRadius={26} />
            <Shimmer width={44} height={10} />
          </View>
        ))}
      </View>
      <View style={skel.list}>
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={skel.row}>
            <Shimmer width={40} height={40} borderRadius={20} />
            <View style={{ flex: 1, gap: 7 }}>
              <Shimmer width="62%" height={13} />
              <Shimmer width="38%" height={11} />
            </View>
            <Shimmer width={64} height={14} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const QUICK_ACTIONS = [
  { icon: 'send',  label: 'Send',    primary: true,  route: 'transfer' },
  { icon: 'qr',   label: 'Request', primary: false, route: 'transfer:request' },
  { icon: 'plus', label: 'Top up',  primary: false, route: '' },
  { icon: 'calendar', label: 'Bills', primary: false, route: 'scheduled-payments' },
];

// Account-card width + gap; keeps the horizontal carousel snapping exactly
// one card per swipe.
const ACCOUNT_CARD_W = 222;
const ACCOUNT_CARD_GAP = 12;

export function ScreenOverview({ navigate, data, onTopup, onRefresh, loading, amountsHidden, onToggleAmounts }: OverviewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await onRefresh?.();
    setRefreshing(false);
  }, [onRefresh]);

  const { onScroll, heroStyle } = useParallax(0.35);

  const { wallets, transactions, cards, goals, spendByCat, balanceTrend, monthly } = data;
  const mine = new Set<string>(wallets.map((w: any) => w.id));

  const totalEUR = wallets.filter((w: any) => w.currency === 'EUR').reduce((s: number, w: any) => s + w.balance, 0);
  const recent = transactions.slice(0, 5);
  const card = cards[0];
  const goalsPreview = goals.slice(0, 2);
  const topCats = [...spendByCat].sort((a, b) => b.amount - a.amount).slice(0, 4);
  const totalSpend = topCats.reduce((s, c) => s + c.amount, 0);

  const currentMonthFlow = monthly[monthly.length - 1] || { in: 0, out: 0 };
  const prevBal = balanceTrend.length >= 2 ? balanceTrend[balanceTrend.length - 2] : balanceTrend[0] ?? 0;
  const currBal = balanceTrend[balanceTrend.length - 1] ?? totalEUR;
  const deltaBalance = prevBal > 0 ? parseFloat(((currBal - prevBal) / prevBal * 100).toFixed(1)) : 0;

  if (loading) return <OverviewSkeleton />;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <Animated.ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
      onScroll={onScroll} scrollEventThrottle={16}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={THEME.colors.accent} colors={[THEME.colors.accent]} />}
    >

      {/* ── Greeting ── */}
      <FadeSlideIn style={styles.greeting} distance={10}>
        <View>
          <Text style={styles.greetingLabel}>{greeting}</Text>
          <Text style={styles.greetingName}>{data.user.firstName}</Text>
        </View>
        <ScaleIn delay={200}>
          <View style={styles.planBadge}>
            <Icon name="sparkle" size={11} color={THEME.colors.accent} />
            <Text style={styles.planText}>{data.user.plan.replace('FinVault ', '')}</Text>
          </View>
        </ScaleIn>
      </FadeSlideIn>

      {/* ── Hero balance card — parallax ── */}
      <Animated.View style={heroStyle}>
      <FadeSlideIn delay={40} style={styles.heroCard}>
        {/* Glow overlay at top-right */}
        <View style={styles.heroGlow} />

        <View style={styles.heroTop}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.heroLabel}>Total balance</Text>
              {onToggleAmounts && (
                <PressableScale
                  onPress={onToggleAmounts}
                  haptics={false}
                  hitSlop={14}
                  accessibilityLabel={amountsHidden ? 'Show amounts' : 'Hide amounts'}
                  accessibilityState={{ selected: !!amountsHidden }}
                >
                  <Icon name={amountsHidden ? 'eyeOff' : 'eye'} size={15} color={THEME.colors.text2} />
                </PressableScale>
              )}
            </View>
            <BalanceDisplay value={totalEUR} formatter={(v) => money(v)} size={40} />
            <View style={{ marginTop: 8 }}>
              <Delta value={deltaBalance} />
            </View>
          </View>
          <View style={styles.heroFlowCol}>
            <View style={styles.heroFlowItem}>
              <View style={[styles.heroFlowIcon, { backgroundColor: tint(THEME.colors.pos, 0.18) }]}>
                <Icon name="arrowDownLeft" size={14} color={THEME.colors.pos} />
              </View>
              <View>
                <Text style={styles.heroFlowLabel}>In</Text>
                <Text style={[styles.heroFlowValue, { color: THEME.colors.pos }]}>
                  {money(currentMonthFlow.in, 'EUR', { signed: true })}
                </Text>
              </View>
            </View>
            <View style={styles.heroFlowItem}>
              <View style={[styles.heroFlowIcon, { backgroundColor: tint(THEME.colors.neg, 0.18) }]}>
                <Icon name="arrowUpRight" size={14} color={THEME.colors.neg} />
              </View>
              <View>
                <Text style={styles.heroFlowLabel}>Out</Text>
                <Text style={styles.heroFlowValue}>
                  {money(currentMonthFlow.out, 'EUR')}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Sparkline */}
        <View style={styles.sparkWrap}>
          <Sparkline data={balanceTrend} h={72} />
        </View>
      </FadeSlideIn>
      </Animated.View>

      {/* ── Quick actions ── */}
      <FadeSlideIn delay={80} style={styles.quickRow}>
        {QUICK_ACTIONS.map(a => (
          <PressableScale
            key={a.label}
            onPress={a.route ? () => navigate(a.route) : onTopup}
            style={styles.qaction}
            innerStyle={styles.qactionInner}
            scaleTo={0.91}
            accessibilityLabel={a.label}
          >
            <View style={[styles.qactionIcon, a.primary ? styles.qactionIconPrimary : styles.qactionIconGhost]}>
              <Icon name={a.icon} size={21} color={a.primary ? THEME.colors.onAccent : THEME.colors.text} />
            </View>
            <Text style={styles.qactionLabel}>{a.label}</Text>
          </PressableScale>
        ))}
      </FadeSlideIn>

      {/* ── Services grid ── */}
      <FadeSlideIn delay={100}>
        <View style={styles.servicesGrid}>
          {[
            { icon: 'calendar', label: 'Payments', route: 'scheduled-payments', color: THEME.colors.info },
            { icon: 'chart',    label: 'Budgets',  route: 'budgets',            color: THEME.colors.violet },
            { icon: 'globe',    label: 'Exchange',  route: 'fx-exchange',        color: THEME.colors.sky },
            { icon: 'file',     label: 'Invoices',  route: 'invoices',           color: THEME.colors.warn },
          ].map(s => (
            <PressableScale key={s.route} onPress={() => navigate(s.route)} style={styles.serviceItem} innerStyle={styles.serviceInner} scaleTo={0.93} accessibilityRole="button" accessibilityLabel={s.label}>
              <View style={[styles.serviceIcon, { backgroundColor: tint(s.color, 0.12) }]}>
                <Icon name={s.icon} size={18} color={s.color} />
              </View>
              <Text style={styles.serviceLabel}>{s.label}</Text>
            </PressableScale>
          ))}
        </View>
      </FadeSlideIn>

      {/* ── Accounts horizontal scroll ── */}
      <FadeSlideIn delay={120} style={styles.section}>
        <Text style={styles.sectionTitle}>Accounts</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hScroll} snapToInterval={ACCOUNT_CARD_W + ACCOUNT_CARD_GAP} decelerationRate="fast">
          {wallets.map((wl: any) => {
            const accentCol = walletColor(wl.type);
            return (
              <Tappable key={wl.id} activeOpacity={0.82} onPress={() => navigate(`account:${wl.id}`)}
                style={[styles.accountCard, { borderTopColor: accentCol }]}
                accessibilityRole="button"
                accessibilityLabel={`${walletLabel(wl)}, balance ${money(wl.balance, wl.currency)}`}
              >
                <View style={styles.accTop}>
                  <View style={styles.accNameRow}>
                    <Icon name={wl.type === 'savings' ? 'targetRing' : wl.type === 'travel' ? 'plane' : 'card'} size={14} color={accentCol} />
                    <Text style={styles.accName} numberOfLines={1}>{walletLabel(wl)}</Text>
                  </View>
                  <Text style={styles.accCurrency}>{wl.currency}</Text>
                </View>
                <Text style={[styles.accBalance, { color: accentCol }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{money(wl.balance, wl.currency)}</Text>
                <View style={styles.accBottom}>
                  <Text style={styles.accIban} numberOfLines={1}>{wl.iban}</Text>
                  {(wl.interestRate || 0) > 0 ? (
                    <View style={styles.apyBadge}>
                      <Text style={styles.apyText}>{((wl.interestRate || 0) * 100).toFixed(1)}% APY</Text>
                    </View>
                  ) : (
                    <Text style={styles.viewLabel}>View →</Text>
                  )}
                </View>
              </Tappable>
            );
          })}
        </ScrollView>
      </FadeSlideIn>

      {/* ── Recent activity ── */}
      <FadeSlideIn delay={160} style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>Recent activity</Text>
          <Tappable onPress={() => navigate('transactions')} accessibilityRole="button" accessibilityLabel="See all transactions" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.seeAll}>See all</Text>
          </Tappable>
        </View>
        <View>
          {recent.map((t: any, idx: number) => {
            const internal = txFlow(t, mine) === 'internal';
            const cat = internal ? 'internal' : t.type === 'deposit' ? 'deposit' : 'transfer';
            const displayAmt = signedAmount(t, mine);
            return (
              <Tappable
                key={t.id}
                style={[styles.txRow, idx === 0 && { borderTopWidth: 0 }]}
                onPress={() => navigate(`tx:${t.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${t.description}, ${internal ? 'between your accounts, ' + money(t.amount, t.currency || 'EUR') : money(displayAmt, t.currency || 'EUR', { signed: true })}`}
              >
                <CategoryIcon cat={cat} size={42} />
                <View style={styles.txMeta}>
                  <Text style={styles.txDesc} numberOfLines={1}>{t.description}</Text>
                  <Text style={styles.txTime}>{relTime(new Date(t.createdAt).getTime())}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.txAmt, { color: displayAmt > 0 ? THEME.colors.pos : internal ? THEME.colors.text2 : THEME.colors.text }]}>
                    {internal ? money(t.amount, t.currency || 'EUR') : money(displayAmt, t.currency || 'EUR', { signed: true })}
                  </Text>
                  <Text style={styles.txCur}>{t.currency || 'EUR'}</Text>
                </View>
              </Tappable>
            );
          })}
          {recent.length === 0 && (
            <EmptyState icon="list" title="No activity yet" body="Add money to your account and your payments will show up here." actionLabel="Top up" onAction={onTopup} framed={false} />
          )}
        </View>
      </FadeSlideIn>

      {/* ── Spending breakdown ── */}
      {topCats.length > 0 && (
        <FadeSlideIn delay={200} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Spending</Text>
            <Tappable onPress={() => navigate('analytics')} accessibilityRole="button" accessibilityLabel="Open analytics" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.seeAll}>Analytics</Text>
            </Tappable>
          </View>
          <View style={{ gap: 10 }}>
            {topCats.map(c => {
              const pct = totalSpend > 0 ? Math.round((c.amount / totalSpend) * 100) : 0;
              return (
                <View key={c.cat}>
                  <View style={styles.catRow}>
                    <View style={styles.catDot}>
                      <CategoryIcon cat={c.cat} size={32} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                        <Text style={styles.catName}>{c.label}</Text>
                        <Text style={styles.catAmt}>{money(c.amount, 'EUR', { whole: true })}</Text>
                      </View>
                      <AnimatedProgressBar pct={pct} color={catColor(c.hue)} />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </FadeSlideIn>
      )}

      {/* ── Bank card preview ── */}
      {card && (
        <FadeSlideIn delay={240} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>My card</Text>
            <Tappable onPress={() => navigate('cards')} accessibilityRole="button" accessibilityLabel="Manage cards" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.seeAll}>Manage</Text>
            </Tappable>
          </View>
          <BankCard card={card} />
        </FadeSlideIn>
      )}

      {/* ── Savings goals ── */}
      {goalsPreview.length > 0 && (
        <FadeSlideIn delay={280} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.sectionTitle}>Goals</Text>
            <Tappable onPress={() => navigate('savings')} accessibilityRole="button" accessibilityLabel="See all goals" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.seeAll}>See all</Text>
            </Tappable>
          </View>
          <View style={{ gap: 14 }}>
            {goalsPreview.map((g: any) => {
              const pct = Math.round((g.saved / g.target) * 100);
              return (
                <View key={g.id} style={styles.goalRow}>
                  <Ring pct={pct} size={50} thickness={5} color={catColor(g.hue)}>
                    <Icon name={g.icon} size={16} color={catColor(g.hue)} />
                  </Ring>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={[styles.goalName, { flex: 1, marginRight: 8 }]} numberOfLines={1}>{g.name}</Text>
                      <Text style={[styles.goalPct, { color: catColor(g.hue) }]}>{pct}%</Text>
                    </View>
                    <AnimatedProgressBar pct={pct} color={catColor(g.hue)} style={{ marginTop: 6 }} />
                    <Text style={styles.goalSub}>{money(g.saved, 'EUR', { whole: true })} of {money(g.target, 'EUR', { whole: true })}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </FadeSlideIn>
      )}
    </Animated.ScrollView>
  );
}

const S = THEME.spacing;
const R = THEME.radius;

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: { padding: S.gap, gap: S.gap, paddingBottom: 96 },

  /* ── greeting ── */
  greeting: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: S.sm },
  greetingLabel: { fontSize: 13, color: THEME.colors.text3, fontWeight: '500', letterSpacing: 0.2 },
  greetingName: { fontSize: 32, fontWeight: '800', color: THEME.colors.text, marginTop: 2, letterSpacing: -1 },
  planBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: THEME.colors.accentSoft, borderColor: THEME.colors.accentLine, borderWidth: 1, borderRadius: R.pill, paddingVertical: 5, paddingHorizontal: 12 },
  planText: { color: THEME.colors.accent, fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },

  /* ── hero balance card ── glass morphism + accent glow */
  heroCard: { backgroundColor: THEME.colors.glassBg, borderRadius: R['2xl'], borderWidth: 1, borderColor: THEME.colors.line2, padding: 24, gap: S.gap, overflow: 'hidden', position: 'relative', ...THEME.shadow.cardLg },
  heroGlow: { position: 'absolute', top: -80, right: -80, width: 240, height: 240, borderRadius: 120, backgroundColor: THEME.colors.accentSoft, opacity: 0.6 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  heroLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', color: THEME.colors.text3, letterSpacing: 1.4 },
  heroBalance: { fontSize: 40, fontWeight: '800', color: THEME.colors.text, letterSpacing: -1.5, marginTop: 4 },
  heroFlowCol: { gap: S.md, alignItems: 'flex-end' },
  heroFlowItem: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
  heroFlowIcon: { width: 32, height: 32, borderRadius: R.sm, justifyContent: 'center', alignItems: 'center' },
  heroFlowLabel: { fontSize: 10, color: THEME.colors.text3, fontWeight: '600', letterSpacing: 0.3 },
  heroFlowValue: { fontSize: 14, fontWeight: '700', color: THEME.colors.text, marginTop: 1 },
  sparkWrap: { marginHorizontal: -4, marginTop: S.xs },

  /* ── quick actions ── */
  quickRow: { flexDirection: 'row', backgroundColor: THEME.colors.surface, borderRadius: R.xl, borderWidth: 1, borderColor: THEME.colors.line, padding: S.sm },
  qaction: { flex: 1, paddingVertical: S.md },
  qactionInner: { alignItems: 'center', gap: S.sm },
  qactionIcon: { width: 56, height: 56, borderRadius: R.lg, justifyContent: 'center', alignItems: 'center' },
  qactionIconPrimary: { backgroundColor: THEME.colors.accent, ...THEME.shadow.glow(THEME.colors.accent) },
  qactionIconGhost: { backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line },
  qactionLabel: { fontSize: 12, fontWeight: '600', color: THEME.colors.text2, letterSpacing: 0.1 },

  /* ── services grid ── */
  servicesGrid: { flexDirection: 'row', gap: S.md },
  serviceItem: { flex: 1 },
  serviceInner: { backgroundColor: THEME.colors.surface, borderRadius: R.xl, borderWidth: 1, borderColor: THEME.colors.line, paddingVertical: S.gap, paddingHorizontal: S.sm, alignItems: 'center', gap: S.sm, ...THEME.shadow.card },
  serviceIcon: { width: 44, height: 44, borderRadius: R.regular, alignItems: 'center', justifyContent: 'center' },
  serviceLabel: { fontSize: 11, fontWeight: '700', color: THEME.colors.text2, letterSpacing: 0.2 },

  /* ── accounts ── */
  section: { gap: S.md },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: THEME.colors.text, letterSpacing: -0.4 },
  hScroll: { gap: S.md, paddingRight: S.gap },
  accountCard: { width: ACCOUNT_CARD_W, backgroundColor: THEME.colors.surface, borderWidth: 1, borderColor: THEME.colors.line, borderRadius: R.xl, padding: S.gap, gap: S.md, borderTopWidth: 3, ...THEME.shadow.card },
  accTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  accNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, marginRight: 8 },
  accName: { fontSize: 13, fontWeight: '600', color: THEME.colors.text, flexShrink: 1 },
  accCurrency: { fontSize: 11, fontWeight: '700', color: THEME.colors.text3, letterSpacing: 0.5 },
  accBalance: { fontSize: 24, fontWeight: '800', color: THEME.colors.text, letterSpacing: -0.8 },
  accBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  accIban: { fontSize: 10, color: THEME.colors.text3, flex: 1, fontVariant: ['tabular-nums'] as any },
  viewLabel: { fontSize: 10, color: THEME.colors.accent, fontWeight: '700', letterSpacing: 0.3 },
  apyBadge: { backgroundColor: THEME.colors.accentSoft, borderColor: THEME.colors.accentLine, borderWidth: 1, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 },
  apyText: { fontSize: 10, color: THEME.colors.accent, fontWeight: '700' },

  /* ── card section ── */
  card: { backgroundColor: THEME.colors.surface, borderRadius: R.xl, borderWidth: 1, borderColor: THEME.colors.line, padding: S.gap, gap: S.md, ...THEME.shadow.card },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seeAll: { fontSize: 13, color: THEME.colors.accent, fontWeight: '700' },

  /* ── transactions ── */
  txRow: { flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: S.md, borderTopWidth: 1, borderTopColor: THEME.colors.line },
  txMeta: { flex: 1 },
  txDesc: { fontSize: 14, fontWeight: '600', color: THEME.colors.text, letterSpacing: -0.2 },
  txTime: { fontSize: 11, color: THEME.colors.text3, marginTop: 3 },
  txAmt: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] as any },
  txCur: { fontSize: 10, color: THEME.colors.text3, marginTop: 1 },

  /* ── spending ── */
  catRow: { flexDirection: 'row', alignItems: 'center', gap: S.md },
  catDot: { flexShrink: 0 },
  catName: { fontSize: 13, fontWeight: '600', color: THEME.colors.text2 },
  catAmt: { fontSize: 13, fontWeight: '700', color: THEME.colors.text, fontVariant: ['tabular-nums'] as any },

  /* ── goals ── */
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: S.md },
  goalName: { fontSize: 14, fontWeight: '600', color: THEME.colors.text, letterSpacing: -0.2 },
  goalPct: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] as any },
  goalSub: { fontSize: 11, color: THEME.colors.text3, marginTop: 4, fontVariant: ['tabular-nums'] as any },
}));

const skel = themedSheet(() => StyleSheet.create({
  hero: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 20,
    gap: 12,
  },
  actions: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 4 },
  list: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    padding: 16,
    gap: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
}));
