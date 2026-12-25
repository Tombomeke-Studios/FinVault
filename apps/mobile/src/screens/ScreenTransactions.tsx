import React, { useState, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView, Share, SectionList, RefreshControl } from 'react-native';
import { Icon } from '../components/Icon';
import { money, CategoryIcon, relTime, EmptyState, ScreenHeader } from '../components/UI';
import { buildTransactionsCsv, exportFileName } from '../lib/csv';
import { SwipeRow, Tappable, StaggerIn, useListEntrance } from '../components/Motion';
import { groupByDay } from '../lib/dayGroups';
import { signedAmount, txFlow } from '../lib/flow';
import { THEME, themedSheet } from '../theme';
import type { AppData } from '../../App';
import { matchScore } from '../lib/search';
import { categorize } from '../lib/categories';
import { txAmount, txCategory, txTitle } from '../components/TxRow';
import { walletLabel } from '../lib/wallets';

interface TransactionsProps {
  data: AppData;
  onExport: () => void;
  navigate?: (route: string) => void;
  onRefresh?: () => Promise<void>;
  /** Opened from one account: starts filtered to it (#153). */
  walletId?: string;
  onBack?: () => void;
}

const FLOW_LABEL = { all: 'All', in: 'Money in', out: 'Money out', internal: 'Own accounts' };

export function ScreenTransactions({ data, onExport, navigate, onRefresh, walletId, onBack }: TransactionsProps) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try { await onRefresh(); } finally { setRefreshing(false); }
  }, [onRefresh]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | 'in' | 'out' | 'internal'>('all');
  const [filterWalletId, setFilterWalletId] = useState<string | null>(walletId ?? null);
  // One swiped-open row at a time (#127).
  const [openId, setOpenId] = useState<string | null>(null);

  const walletName = (w: any) => walletLabel(w);

  // Signed from the customer's side; a move between their own wallets is 0
  // here and shown neutral, unless Activity is filtered to one wallet (#142).
  const mine = useMemo(() => new Set(data.wallets.map((w: any) => w.id)), [data.wallets]);
  const filterWallet = useMemo(() => data.wallets.find(w => w.id === filterWalletId) ?? null, [data.wallets, filterWalletId]);
  const flowOf = (t: any) => txFlow(t, mine, filterWalletId);
  const getDisplayAmt = (t: any) => signedAmount(t, mine, filterWalletId);

  const filtered = useMemo(() => {
    return data.transactions.filter(t => {
      const matchesCat = cat === 'all' || flowOf(t) === cat;
      const matchesSearch = q.trim() === '' || matchScore(q, t.description, `${t.reference ?? ''} ${categorize(t.description).cat}`) > 0;
      const matchesWallet = !filterWalletId || t.senderWalletId === filterWalletId || t.receiverWalletId === filterWalletId;
      return matchesCat && matchesSearch && matchesWallet;
    });
  }, [q, cat, filterWalletId, data.transactions, mine]);

  // Activity grouped by day with each day's net total (#129).
  const sections = useMemo(
    () => groupByDay(filtered, t => t.createdAt, t => getDisplayAmt(t)),
    [filtered, mine, filterWalletId],
  );

  const monthIn = useMemo(() => filtered.filter(t => getDisplayAmt(t) > 0).reduce((s, t) => s + getDisplayAmt(t), 0), [filtered]);
  const monthOut = useMemo(() => filtered.filter(t => getDisplayAmt(t) < 0).reduce((s, t) => s + getDisplayAmt(t), 0), [filtered]);

  // Shares exactly what the current filters show via the native share sheet (#24).
  const exportCsv = async () => {
    const csv = buildTransactionsCsv(filtered.map(t => ({
      date: new Date(t.createdAt).toISOString(),
      description: t.description || 'Transaction',
      category: flowOf(t) === 'internal' ? 'internal' : t.type === 'deposit' ? 'deposit' : 'transfer',
      status: t.status,
      amount: flowOf(t) === 'internal' ? Number(t.amount) : getDisplayAmt(t),
      currency: t.currency || 'EUR',
    })));
    try {
      const result = await Share.share({ title: exportFileName(), message: csv });
      if (result.action !== Share.dismissedAction) onExport();
    } catch { /* share sheet unavailable — stay silent */ }
  };

  // Rows rise in once, when the activity first shows; later rows (scrolling,
  // filters) appear at rest. Position across all day sections drives the stagger.
  const openedAt = useListEntrance(sections.length > 0);
  const orderOf = useMemo(() => {
    const m = new Map<string, number>();
    sections.forEach(sec => sec.data.forEach((t: any) => m.set(t.id, m.size)));
    return m;
  }, [sections]);

  const renderTx = useCallback(({ item: t }: { item: typeof filtered[0] }) => {
    const { internal, amt, text: amtText } = txAmount(t, mine, filterWallet);
    return (
      <StaggerIn index={orderOf.get(t.id) ?? 0} openedAt={openedAt}>
      <SwipeRow
        style={styles.swipeRow}
        open={openId === t.id}
        onOpenChange={o => setOpenId(o ? t.id : null)}
        actions={[
          { key: 'details', label: 'Details', icon: 'file', color: THEME.colors.accent, onPress: () => navigate?.(`tx:${t.id}`) },
          { key: 'report', label: 'Report', icon: 'alertTriangle', color: THEME.colors.neg, onPress: () => navigate?.(`disputes:${t.id}`) },
        ]}
      >
      <Tappable
        style={[styles.card, styles.txCard]}
        activeOpacity={0.7}
        onPress={() => (openId === t.id ? setOpenId(null) : navigate?.(`tx:${t.id}`))}
        accessibilityRole="button"
        accessibilityLabel={`${txTitle(t.description)}, ${internal ? 'between your accounts, ' : ''}${amtText}`}
      >
        <CategoryIcon cat={txCategory(t, mine, filterWalletId)} size={40} />
        <View style={styles.txMeta}>
          <Text style={styles.txDesc} numberOfLines={1}>{txTitle(t.description)}</Text>
          <Text style={styles.txTime}>{relTime(new Date(t.createdAt).getTime())}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.txAmt, { color: amt > 0 ? THEME.colors.pos : internal ? THEME.colors.text2 : THEME.colors.text }]}>
            {amtText}
          </Text>
          <Icon name="chevRight" size={14} color={THEME.colors.text3} style={{ marginTop: 2 }} />
        </View>
      </Tappable>
      </SwipeRow>
      </StaggerIn>
    );
  }, [mine, filterWallet, filterWalletId, navigate, openId, orderOf, openedAt]);

  const listHeader = useMemo(() => (
    <>
      {/* Header */}
      <ScreenHeader
        title="Activity"
        onBack={onBack}
        right={
          <Tappable
            style={styles.exportBtn}
            onPress={exportCsv}
            disabled={filtered.length === 0}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Export transactions"
          >
            <Icon name="download" size={16} color={THEME.colors.text} />
          </Tappable>
        }
      />

      {/* Summary grid */}
      <View style={styles.summaryGrid}>
        <View style={[styles.card, styles.summaryCard]}>
          <Text style={styles.sumLabel}>Money in</Text>
          <Text style={[styles.sumVal, { color: THEME.colors.pos }]}>{money(monthIn)}</Text>
        </View>
        <View style={[styles.card, styles.summaryCard]}>
          <Text style={styles.sumLabel}>Money out</Text>
          <Text style={[styles.sumVal, { color: THEME.colors.neg }]}>{money(Math.abs(monthOut))}</Text>
        </View>
      </View>

      {/* Search & Filter row */}
      <View style={styles.searchRow}>
        <View style={styles.searchWrapper}>
          <Icon name="search" size={16} color={THEME.colors.text3} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder="Search transactions…"
            placeholderTextColor={THEME.colors.text3}
          />
        </View>
      </View>

      {/* Categories */}
      <View style={styles.categories}>
        {(['all', 'in', 'out', 'internal'] as const).map(c => (
          <Tappable
            key={c}
            onPress={() => setCat(c)}
            style={[styles.catBtn, cat === c ? styles.catBtnActive : null]}
            accessibilityRole="tab"
            accessibilityState={{ selected: cat === c }}
          >
            <Text style={[styles.catText, cat === c ? styles.catTextActive : null]}>
              {FLOW_LABEL[c]}
            </Text>
          </Tappable>
        ))}
      </View>

      {/* Wallet filter chips (#5) */}
      {data.wallets.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, marginBottom: 12 }}>
          <Tappable
            onPress={() => setFilterWalletId(null)}
            style={[styles.catBtn, !filterWalletId ? styles.catBtnActive : null]}
            accessibilityRole="tab"
            accessibilityState={{ selected: !filterWalletId }}
          >
            <Text style={[styles.catText, !filterWalletId ? styles.catTextActive : null]}>All wallets</Text>
          </Tappable>
          {data.wallets.map(w => (
            <Tappable
              key={w.id}
              onPress={() => setFilterWalletId(w.id)}
              style={[styles.catBtn, filterWalletId === w.id ? styles.catBtnActive : null]}
              accessibilityRole="tab"
              accessibilityState={{ selected: filterWalletId === w.id }}
            >
              <Text style={[styles.catText, filterWalletId === w.id ? styles.catTextActive : null]}>{walletLabel(w)}</Text>
            </Tappable>
          ))}
        </ScrollView>
      )}

      {/* Active wallet filter banner */}
      {filterWalletId && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginBottom: 12, paddingVertical: 8, paddingHorizontal: 14, borderRadius: THEME.radius.regular, backgroundColor: THEME.colors.accentSoft, borderWidth: 1, borderColor: THEME.colors.accentLine }}>
          <Text style={{ color: THEME.colors.accent, fontSize: 13, fontWeight: '600' }}>
            Showing: {walletLabel(data.wallets.find(w => w.id === filterWalletId) || data.wallets[0])}
          </Text>
          <Tappable onPress={() => setFilterWalletId(null)} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="button" accessibilityLabel="Clear account filter">
            <Icon name="x" size={16} color={THEME.colors.accent} />
          </Tappable>
        </View>
      )}
    </>
  ), [q, cat, filterWalletId, monthIn, monthOut, filtered.length, data.wallets]);

  return (
    <SectionList
      style={styles.container}
      contentContainerStyle={styles.outerContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      sections={sections}
      keyExtractor={t => t.id}
      renderItem={renderTx}
      stickySectionHeadersEnabled
      renderSectionHeader={({ section }) => {
        // A day total only makes sense in one currency (the travel wallet mixes them).
        const cur = section.data[0]?.currency || 'EUR';
        const oneCurrency = section.data.every((t: any) => (t.currency || 'EUR') === cur);
        return (
          <View style={styles.dayHeader} accessibilityRole="header">
            <Text style={styles.dayTitle}>{section.title}</Text>
            {oneCurrency && (
              <Text style={[styles.dayTotal, section.total > 0 && { color: THEME.colors.pos }]}>
                {money(section.total, cur, { signed: true })}
              </Text>
            )}
          </View>
        );
      }}
      refreshControl={onRefresh
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={THEME.colors.accent} colors={[THEME.colors.accent]} />
        : undefined}
      extraData={openId}
      onScrollBeginDrag={() => openId && setOpenId(null)}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={
        data.transactions.length === 0
          ? <EmptyState icon="list" title="No activity yet" body="Payments, top-ups and transfers will show up here." framed={false} />
          : <EmptyState icon="search" title="No matching transactions" body="Try another search term or filter." framed={false} />
      }
      initialNumToRender={15}
      maxToRenderPerBatch={10}
      windowSize={5}
    />
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
  outerContent: {
    paddingBottom: 88,
  },
  exportBtn: {
    width: 38,
    height: 38,
    borderRadius: THEME.radius.pill,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.regular,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  summaryCard: {
    flex: 1,
    padding: 14,
  },
  sumLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    color: THEME.colors.text3,
    letterSpacing: 1,
  },
  sumVal: {
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 6,
  },
  searchRow: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  searchWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  searchIcon: {
    position: 'absolute',
    left: 14,
    zIndex: 1,
  },
  searchInput: {
    backgroundColor: THEME.colors.surface,
    borderColor: THEME.colors.line,
    borderWidth: 1,
    borderRadius: THEME.radius.regular,
    paddingVertical: 10,
    paddingLeft: 42,
    paddingRight: 16,
    color: THEME.colors.text,
    fontSize: 14,
  },
  categories: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  catBtn: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: THEME.radius.pill,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  catBtnActive: {
    backgroundColor: THEME.colors.accentSoft,
    borderColor: THEME.colors.accentLine,
  },
  catText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.text3,
  },
  catTextActive: {
    color: THEME.colors.accent,
    fontWeight: '700',
  },
  // Rows used to run edge to edge with no gap: the old `list` padding was lost
  // when the list became virtualised.
  swipeRow: { borderRadius: THEME.radius.regular, marginHorizontal: 16, marginBottom: 8 },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: THEME.colors.bg,
  },
  dayTitle: { fontSize: 13, fontWeight: '700', color: THEME.colors.text2, letterSpacing: 0.2 },
  dayTotal: { fontSize: 13, fontWeight: '600', color: THEME.colors.text2, fontVariant: ['tabular-nums'] },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  txMeta: {
    flex: 1,
  },
  txDesc: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.text,
  },
  txTime: {
    fontSize: 12,
    color: THEME.colors.text3,
    marginTop: 2,
  },
  txAmt: {
    fontSize: 15,
    fontWeight: 'bold',
  },
}));
