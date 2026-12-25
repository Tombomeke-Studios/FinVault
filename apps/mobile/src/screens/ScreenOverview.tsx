import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Icon } from '../components/Icon';
import { CategoryIcon, EmptyState, catColor, money, walletColor, walletIcon } from '../components/UI';
import { BalanceChart, Ring } from '../components/Charts';
import { TxRow } from '../components/TxRow';
import { AnimatedProgressBar, BalanceDisplay, FadeSlideIn, PressableScale, ScaleIn, Shimmer, Tappable, useReducedMotion } from '../components/Motion';
import { ArriveRow, SlidingPill, useArrivals } from '../components/Moments';
import { haptic } from '../haptics';
import { THEME, themedSheet, tint } from '../theme';
import type { AppData, Agenda } from '../../App';
import { attentionItems } from '../lib/attention';
import { dailyBalances } from '../lib/chart';
import { goalPct } from '../lib/goals';
import { walletLabel } from '../lib/wallets';

interface OverviewProps {
  navigate: (r: string) => void;
  data: AppData;
  agenda: Agenda;
  onTopup: (walletId?: string) => void;
  onRefresh?: () => Promise<void>;
  /** First load still running: show skeletons instead of zero balances (#125). */
  loading?: boolean;
  /** Privacy mode (#129). */
  amountsHidden?: boolean;
  onToggleAmounts?: () => void;
}

// The round buttons pop in once per launch, not each time the screen is redrawn.
let actionsShown = false;

const RANGES = [{ label: '1W', days: 7 }, { label: '1M', days: 30 }, { label: '3M', days: 90 }, { label: '1Y', days: 365 }];

// Placeholder shapes in the layout of the real screen, so content settles in
// place instead of popping in.
function OverviewSkeleton() {
  return (
    <View style={[styles.container, { padding: 16, gap: 28 }]} accessibilityLabel="Loading your accounts" accessibilityState={{ busy: true }}>
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 24 }}>
        <Shimmer width={110} height={14} />
        <Shimmer width={210} height={46} borderRadius={12} />
        <Shimmer width={150} height={14} />
      </View>
      <View style={styles.actions}>
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={{ alignItems: 'center', gap: 8 }}>
            <Shimmer width={56} height={56} borderRadius={28} />
            <Shimmer width={44} height={10} />
          </View>
        ))}
      </View>
      <Shimmer width="100%" height={120} borderRadius={THEME.radius.xl} />
      <Shimmer width="100%" height={200} borderRadius={THEME.radius.xl} />
    </View>
  );
}

const Pop = ({ on, delay, children }: { on: boolean; delay: number; children: React.ReactNode }) => (on ? <ScaleIn delay={delay}>{children}</ScaleIn> : <>{children}</>);

/** A soft wash of the account's colour behind the balance. */
function Glow({ color, width }: { color: string; width: number }) {
  return (
    <Svg width={width} height={380} style={{ position: 'absolute', top: 0, left: 0 }} pointerEvents="none">
      <Defs>
        <RadialGradient id="fvGlow" cx="50%" cy="42%" rx="70%" ry="42%" fx="50%" fy="42%">
          <Stop offset="0" stopColor={color} stopOpacity={0.26} />
          <Stop offset="0.5" stopColor={color} stopOpacity={0.09} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={width} height={380} fill="url(#fvGlow)" />
    </Svg>
  );
}

export function ScreenOverview({ navigate, data, agenda, onTopup, onRefresh, loading, amountsHidden, onToggleAmounts }: OverviewProps) {
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await onRefresh?.(); } finally { setRefreshing(false); }
  }, [onRefresh]);

  const { wallets, transactions, goals, spendByCat, cards } = data;
  const mine = useMemo(() => new Set(wallets.map(w => w.id)), [wallets]);
  const euro = useMemo(() => wallets.filter(w => w.currency === 'EUR'), [wallets]);

  // The pager: everything in euro first, then each account.
  const pages = useMemo(() => [
    { id: 'all', label: 'Total balance', value: euro.reduce((s, w) => s + w.balance, 0), currency: 'EUR', color: THEME.colors.accent, ids: euro.map(w => w.id) },
    ...wallets.map(w => ({ id: w.id, label: walletLabel(w), value: w.balance, currency: w.currency, color: walletColor(w.type), ids: [w.id] })),
  ], [wallets, euro]);
  const [page, setPage] = useState(0);
  const cur = pages[Math.min(page, pages.length - 1)];
  const scrollX = useRef(new Animated.Value(0)).current;
  const pagerRef = useRef<any>(null);
  // Scrolling away, the balance sinks back and fades; pulled down, it swells.
  const scrollY = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  const hero = reduced ? undefined : {
    opacity: scrollY.interpolate({ inputRange: [0, 150], outputRange: [1, 0.1], extrapolate: 'clamp' as const }),
    transform: [
      { translateY: scrollY.interpolate({ inputRange: [0, 200], outputRange: [0, 60], extrapolate: 'clamp' as const }) },
      { scale: scrollY.interpolate({ inputRange: [-120, 0, 200], outputRange: [1.12, 1, 0.84], extrapolate: 'clamp' as const }) },
    ],
  };

  const [range, setRange] = useState(30);
  const points = useMemo(
    () => dailyBalances(cur.value, transactions, new Set(cur.ids), new Date(), range, cur.currency),
    [cur, transactions, range],
  );
  const change = points.length ? points[points.length - 1].value - points[0].value : 0;

  const attention = useMemo(() => attentionItems(agenda, new Date(), (v, c) => money(v, c)), [agenda, amountsHidden]);
  const recent = transactions.slice(0, 4);
  const topCats = [...spendByCat].filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3);
  const isNew = useArrivals(transactions.map(t => t.id));
  const [popActions] = useState(!actionsShown);
  useEffect(() => { if (!loading) actionsShown = true; }, [loading]);
  const totalSpend = spendByCat.reduce((s, c) => s + c.amount, 0);

  if (loading) return <OverviewSkeleton />;

  const account = cur.id === 'all' ? null : wallets.find(w => w.id === cur.id);
  const actions = [
    account?.type === 'pocket'
      ? { icon: 'repeat', label: 'Exchange', onPress: () => navigate(`fx-exchange:${account.id}`) }
      : { icon: 'plus', label: 'Top up', onPress: () => onTopup(account?.id) },
    { icon: 'send', label: 'Send', onPress: () => navigate(account && account.type !== 'pocket' ? `transfer:from=${account.id}` : 'transfer') },
    { icon: 'qr', label: 'Request', onPress: () => navigate('transfer:request') },
    { icon: 'scan', label: 'Scan', onPress: () => navigate('transfer:scan') },
  ];

  return (
    <Animated.ScrollView
      style={styles.container}
      scrollEventThrottle={16}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={THEME.colors.accent} colors={[THEME.colors.accent]} />}
    >
      <Glow color={cur.color} width={width} />

      {/* ── Balance pager ── */}
      <FadeSlideIn distance={10}>
        <Animated.View style={hero}>
        <Animated.ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
            useNativeDriver: true,
            listener: (e: any) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / width);
              if (i !== page && i >= 0 && i < pages.length) { haptic.select(); setPage(i); }
            },
          })}
        >
          {pages.map((p, i) => {
            // Neighbours shrink and fade as they leave, like a carousel.
            const input = [(i - 1) * width, i * width, (i + 1) * width];
            return (
              <Animated.View key={p.id} style={{ width, opacity: scrollX.interpolate({ inputRange: input, outputRange: [0.2, 1, 0.2], extrapolate: 'clamp' }), transform: [{ scale: scrollX.interpolate({ inputRange: input, outputRange: [0.86, 1, 0.86], extrapolate: 'clamp' }) }] }}>
                <Tappable
                  style={styles.balancePage}
                  onPress={p.id === 'all' ? undefined : () => navigate(`account:${p.id}`)}
                  disabled={p.id === 'all'}
                  accessibilityRole={p.id === 'all' ? 'text' : 'button'}
                  accessibilityLabel={`${p.label}, ${amountsHidden ? 'amount hidden' : money(p.value, p.currency)}`}
                >
                  <View style={styles.balanceLabelRow}>
                    <Text style={styles.balanceLabel}>{p.label}</Text>
                    {p.id !== 'all' && <Icon name="chevRight" size={14} color={THEME.colors.text2} />}
                  </View>
                  <BalanceDisplay value={p.value} formatter={v => money(v, p.currency)} size={width < 360 || Math.abs(p.value) >= 1e6 ? 36 : 46} />
                </Tappable>
              </Animated.View>
            );
          })}
        </Animated.ScrollView>
        </Animated.View>

        <View style={styles.pagerFoot}>
          <View style={styles.footSide} />
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {pages.length > 1 && pages.map((p, i) => (
              <Animated.View key={p.id} style={[styles.dot, {
                opacity: scrollX.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [0.3, 1, 0.3], extrapolate: 'clamp' }),
                transform: [{ scale: scrollX.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [1, 1.35, 1], extrapolate: 'clamp' }) }],
              }]} />
            ))}
          </View>
          <View style={[styles.footSide, { alignItems: 'flex-end' }]}>
            {onToggleAmounts && (
              <Tappable onPress={onToggleAmounts} haptics={false} style={styles.eye} accessibilityRole="button" accessibilityLabel={amountsHidden ? 'Show amounts' : 'Hide amounts'} accessibilityState={{ selected: !!amountsHidden }}>
                <Icon name={amountsHidden ? 'eyeOff' : 'eye'} size={18} color={THEME.colors.text2} />
              </Tappable>
            )}
          </View>
        </View>
      </FadeSlideIn>

      {/* ── Round actions ── */}
      <FadeSlideIn delay={50} style={styles.actions}>
        {actions.map((a, i) => (
          <PressableScale key={a.label} onPress={a.onPress} scaleTo={0.9} innerStyle={styles.action} accessibilityLabel={a.label}>
            <Pop on={popActions} delay={80 + i * 55}>
              <View style={[styles.actionIcon, i === 0 && { backgroundColor: THEME.colors.accent, borderColor: THEME.colors.accent }]}>
                <Icon name={a.icon} size={22} color={i === 0 ? THEME.colors.onAccent : THEME.colors.text} />
              </View>
            </Pop>
            <Text style={styles.actionLabel}>{a.label}</Text>
          </PressableScale>
        ))}
      </FadeSlideIn>

      {/* ── Balance over time ── */}
      <FadeSlideIn delay={90} style={styles.chart}>
        <View style={styles.chartHead}>
          <Text style={styles.changeText}>
            <Text style={{ color: change > 0 ? THEME.colors.pos : THEME.colors.text, fontWeight: '700' }}>{money(change, cur.currency, { signed: true })}</Text>
            {`  past ${range === 7 ? 'week' : range === 30 ? 'month' : range === 90 ? '3 months' : 'year'}`}
          </Text>
        </View>
        <BalanceChart points={points} color={cur.color} currency={cur.currency} />
        <View style={styles.ranges} accessibilityRole="tablist">
          <SlidingPill index={RANGES.findIndex(r => r.days === range)} count={RANGES.length} style={styles.rangeOn} />
          {RANGES.map(r => (
            <Tappable key={r.label} haptics={false} onPress={() => { haptic.select(); setRange(r.days); }} style={styles.range} hitSlop={6} accessibilityRole="tab" accessibilityState={{ selected: range === r.days }} accessibilityLabel={`Last ${r.days} days`}>
              <Text style={[styles.rangeText, range === r.days && { color: THEME.colors.text }]}>{r.label}</Text>
            </Tappable>
          ))}
        </View>
      </FadeSlideIn>

      {/* ── Needs you ── */}
      {attention.length > 0 && (
        <FadeSlideIn style={{ gap: 12 }}>
          <Text style={[styles.sectionTitle, { paddingHorizontal: 16 }]} accessibilityRole="header">Needs your attention</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            {attention.map(a => {
              const color = THEME.colors[a.tone];
              return (
                <PressableScale key={a.id} onPress={() => navigate(a.route)} scaleTo={0.96} haptics={false} innerStyle={[styles.notice, attention.length === 1 && { width: width - 32 }]} accessibilityLabel={`${a.title}. ${a.body}`}>
                  <View style={[styles.noticeIcon, { backgroundColor: tint(color, 0.14) }]}><Icon name={a.icon} size={18} color={color} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.noticeTitle} numberOfLines={1}>{a.title}</Text>
                    <Text style={styles.noticeBody} numberOfLines={1}>{a.body}</Text>
                  </View>
                  <Icon name="chevRight" size={16} color={THEME.colors.text3} />
                </PressableScale>
              );
            })}
          </ScrollView>
        </FadeSlideIn>
      )}

      {/* ── Recent activity ── */}
      <FadeSlideIn delay={130} style={styles.card}>
        <CardHead title="Recent activity" action="See all" onPress={() => navigate('transactions')} />
        {recent.map((t, i) => (
          <ArriveRow key={t.id} arriving={isNew(t.id)}>
            <TxRow tx={t} mine={mine} first={i === 0} onPress={() => navigate(`tx:${t.id}`)} />
          </ArriveRow>
        ))}
        {recent.length === 0 && (
          <EmptyState icon="list" title="No activity yet" body="Add money to your account and your payments will show up here." actionLabel="Top up" onAction={() => onTopup()} framed={false} />
        )}
      </FadeSlideIn>

      {/* ── Accounts ── */}
      <FadeSlideIn delay={160} style={styles.card}>
        <CardHead title="Accounts" action="Exchange" onPress={() => navigate('fx-exchange')} />
        {wallets.map((w, i) => {
          const color = walletColor(w.type);
          return (
            <Tappable key={w.id} style={[styles.row, i === 0 && { borderTopWidth: 0 }]} onPress={() => navigate(`account:${w.id}`)} accessibilityRole="button" accessibilityLabel={`${walletLabel(w)}, balance ${amountsHidden ? 'hidden' : money(w.balance, w.currency)}`}>
              <View style={[styles.rowIcon, { backgroundColor: tint(color, 0.14) }]}><Icon name={walletIcon(w.type)} size={19} color={color} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{walletLabel(w)}</Text>
                <Text style={styles.rowSub}>{(w.interestRate || 0) > 0 ? `${((w.interestRate || 0) * 100).toFixed(1)}% interest a year` : w.currency}</Text>
              </View>
              <Text style={styles.rowAmount}>{money(w.balance, w.currency)}</Text>
            </Tappable>
          );
        })}
        {cards.length > 0 && (
          <Tappable style={styles.row} onPress={() => navigate('cards')} accessibilityRole="button" accessibilityLabel={`Cards, ${cards.length}`}>
            <View style={[styles.rowIcon, { backgroundColor: THEME.colors.surface2 }]}><Icon name="card" size={19} color={THEME.colors.text2} /></View>
            <Text style={[styles.rowTitle, { flex: 1 }]}>{cards.length === 1 ? '1 card' : `${cards.length} cards`}</Text>
            <Icon name="chevRight" size={16} color={THEME.colors.text3} />
          </Tappable>
        )}
      </FadeSlideIn>

      {/* ── Spending this month ── */}
      {topCats.length > 0 && (
        <FadeSlideIn delay={190} style={styles.card}>
          <CardHead title="Spent this month" action="Insights" onPress={() => navigate('analytics')} />
          <Text style={styles.bigNumber}>{money(totalSpend)}</Text>
          <View style={{ gap: 14, marginTop: 14, marginBottom: 10 }}>
            {topCats.map(c => (
              <View key={c.cat} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <CategoryIcon cat={c.cat} size={36} />
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={styles.catName}>{c.label}</Text>
                    <Text style={styles.catAmt}>{money(c.amount, 'EUR', { whole: true })}</Text>
                  </View>
                  <AnimatedProgressBar pct={(c.amount / totalSpend) * 100} color={catColor(c.hue)} height={6} />
                </View>
              </View>
            ))}
          </View>
        </FadeSlideIn>
      )}

      {/* ── Goals ── */}
      <FadeSlideIn delay={220} style={styles.card}>
        <CardHead title="Goals" action={goals.length ? 'See all' : undefined} onPress={() => navigate('savings')} />
        {goals.slice(0, 2).map((g, i) => {
          const pct = goalPct(g.saved, g.target);
          return (
            <Tappable key={g.id} style={[styles.row, i === 0 && { borderTopWidth: 0 }]} onPress={() => navigate('savings')} accessibilityRole="button" accessibilityLabel={`${g.name}, ${Math.round(pct)} percent`}>
              <Ring pct={pct} size={46} thickness={5} color={catColor(g.hue)}><Icon name={g.icon} size={16} color={catColor(g.hue)} /></Ring>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{g.name}</Text>
                <Text style={styles.rowSub}>{money(g.saved, 'EUR', { whole: true })} of {money(g.target, 'EUR', { whole: true })}</Text>
              </View>
              <Text style={styles.rowAmount}>{Math.round(pct)}%</Text>
            </Tappable>
          );
        })}
        {goals.length === 0 && (
          <Tappable style={[styles.row, { borderTopWidth: 0 }]} onPress={() => navigate('savings')} accessibilityRole="button">
            <View style={[styles.rowIcon, { backgroundColor: tint(THEME.colors.violet, 0.14) }]}><Icon name="targetRing" size={19} color={THEME.colors.violet} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Start a goal</Text>
              <Text style={styles.rowSub}>Set money aside for something you want</Text>
            </View>
            <Icon name="chevRight" size={16} color={THEME.colors.text3} />
          </Tappable>
        )}
      </FadeSlideIn>
    </Animated.ScrollView>
  );
}

function CardHead({ title, action, onPress }: { title: string; action?: string; onPress: () => void }) {
  return (
    <View style={styles.cardHead}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {action && (
        <Tappable onPress={onPress} hitSlop={14} accessibilityRole="button" accessibilityLabel={`${title}: ${action}`}>
          <Text style={styles.link}>{action}</Text>
        </Tappable>
      )}
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: { paddingBottom: 88, gap: 22 },

  balancePage: { alignItems: 'center', gap: 6, paddingTop: 26, paddingBottom: 12, paddingHorizontal: 16 },
  balanceLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  balanceLabel: { fontSize: 14, fontWeight: '600', color: THEME.colors.text2 },
  pagerFoot: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  footSide: { width: 48 },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: THEME.colors.text },
  eye: { width: 48, height: 44, alignItems: 'center', justifyContent: 'center' },

  actions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 12 },
  action: { alignItems: 'center', gap: 8, minWidth: 68 },
  actionIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line },
  actionLabel: { fontSize: 12.5, fontWeight: '600', color: THEME.colors.text },

  chart: { paddingHorizontal: 16, gap: 10 },
  chartHead: { alignItems: 'center' },
  changeText: { fontSize: 13, color: THEME.colors.text2, fontVariant: ['tabular-nums'] },
  ranges: { flexDirection: 'row', alignSelf: 'center', width: 232 },
  range: { flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  rangeOn: { borderRadius: 17, backgroundColor: THEME.colors.surface2 },
  rangeText: { fontSize: 12.5, fontWeight: '700', color: THEME.colors.text3 },

  notice: { width: 284, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: THEME.radius.xl, backgroundColor: THEME.colors.surface, borderWidth: 1, borderColor: THEME.colors.line },
  noticeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  noticeTitle: { ...THEME.type.cardTitle, color: THEME.colors.text },
  noticeBody: { fontSize: 12.5, color: THEME.colors.text2, marginTop: 2 },

  card: { marginHorizontal: 16, backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.xl, borderWidth: 1, borderColor: THEME.colors.line, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sectionTitle: { ...THEME.type.section, color: THEME.colors.text },
  link: { fontSize: 14, fontWeight: '700', color: THEME.colors.accent },
  bigNumber: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8, color: THEME.colors.text, fontVariant: ['tabular-nums'] },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: THEME.colors.line },
  rowIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '600', color: THEME.colors.text, letterSpacing: -0.2 },
  rowSub: { fontSize: 12, color: THEME.colors.text3, marginTop: 3 },
  rowAmount: { fontSize: 15, fontWeight: '700', color: THEME.colors.text, fontVariant: ['tabular-nums'] },
  catName: { fontSize: 13.5, fontWeight: '600', color: THEME.colors.text },
  catAmt: { fontSize: 13.5, fontWeight: '700', color: THEME.colors.text, fontVariant: ['tabular-nums'] },
}));
