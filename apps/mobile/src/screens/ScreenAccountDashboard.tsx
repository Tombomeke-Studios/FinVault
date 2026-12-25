import React, { useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TextInput, ActivityIndicator,
} from 'react-native';
import { Icon } from '../components/Icon';
import { money, walletColor, walletIcon, EmptyState, ScreenHeader } from '../components/UI';
import * as Clipboard from 'expo-clipboard';
import { TxRow } from '../components/TxRow';
import { BalanceChart } from '../components/Charts';
import { dailyBalances, receivedAmount } from '../lib/chart';
import { MobileSheet } from '../components/MobileExtras';
import { BalanceDisplay, PressableScale, Tappable } from '../components/Motion';
import { sanitizeAmountInput } from '../lib/validate';
import { THEME, themedSheet, tint } from '../theme';
import type { AppData } from '../../App';
import { walletLabel } from '../lib/wallets';

interface AccountDashboardProps {
  walletId: string;
  data: AppData;
  navigate: (r: string) => void;
  onOwnTransfer: (fromWalletId: string, toWalletId: string, amount: number, description: string) => Promise<boolean>;
  onBack: () => void;
  onTopup: () => void;
  fire: (title: string, body?: string, type?: 'success' | 'info' | 'warn' | 'error') => void;
}

/* ── per-type accent colours ── */
function walletAccent(type: string): { main: string; soft: string; line: string } {
  const main = walletColor(type);
  return { main, soft: tint(main, 0.1), line: tint(main, 0.27) };
}

export function ScreenAccountDashboard({ walletId, data, navigate, onBack, onTopup, onOwnTransfer, fire }: AccountDashboardProps) {
  const { wallets, transactions } = data;
  const wallet = wallets.find(w => w.id === walletId);

  const mine = useMemo(() => new Set(wallets.map(w => w.id)), [wallets]);
  const points = useMemo(
    () => (wallet ? dailyBalances(wallet.balance, transactions, new Set([wallet.id]), new Date(), 30, wallet.currency) : []),
    [wallet, transactions],
  );

  const [transferOpen, setTransferOpen] = useState(false);
  const [fromWalletId, setFromWalletId] = useState(
    wallets.find(w => w.id !== walletId && w.currency === wallet?.currency)?.id || ''
  );
  const [transferAmt, setTransferAmt]   = useState('');
  const [transferDesc, setTransferDesc] = useState('');
  const [transferring, setTransferring] = useState(false);

  if (!wallet) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Account" onBack={onBack} />
        <EmptyState icon="alertTriangle" title="Account not found" body="It may have been closed. Go back to see your accounts." actionLabel="Back to accounts" onAction={onBack} />
      </View>
    );
  }

  const ac = walletAccent(wallet.type);
  const otherWallets = wallets.filter(w => w.id !== walletId);
  // Only the same currency can be moved over directly; the rest goes through Exchange.
  const sources      = otherWallets.filter(w => w.currency === wallet.currency);
  const fromWallet   = sources.find(w => w.id === fromWalletId) || sources[0];
  const pocket       = wallet.type === 'pocket';
  const copyIban = async () => {
    await Clipboard.setStringAsync(wallet.iban.replace(/\s/g, ''));
    fire('IBAN copied', wallet.iban, 'success');
  };

  const walletTxs = transactions.filter(
    t => t.senderWalletId === walletId || t.receiverWalletId === walletId
  );
  const moneyIn  = walletTxs.filter(t => t.receiverWalletId === walletId).reduce((s, t) => s + receivedAmount(t, wallet.currency), 0);
  const moneyOut = walletTxs.filter(t => t.senderWalletId   === walletId).reduce((s, t) => s + t.amount, 0);

  const doTransfer = async () => {
    const val = parseFloat(transferAmt);
    if (!val || val <= 0) { fire('Invalid amount', 'Enter an amount above zero.', 'warn'); return; }
    if (!fromWallet) { fire('No source account', 'You have no other account to move money from.', 'warn'); return; }
    if (fromWallet.balance < val) {
      fire('Not enough money', `${walletLabel(fromWallet)} only has ${money(fromWallet.balance, fromWallet.currency)}.`, 'warn');
      return;
    }
    setTransferring(true);
    try {
      const ok = await onOwnTransfer(fromWallet.id, walletId, val, transferDesc || `Transfer to ${walletLabel(wallet)}`);
      if (!ok) return; // the sheet stays open to correct and retry
      setTransferAmt('');
      setTransferDesc('');
      setTransferOpen(false);
    } finally {
      setTransferring(false);
    }
  };

  return (
    <View style={styles.container}>

      <ScreenHeader title={walletLabel(wallet)} onBack={onBack} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* ── Balance ── */}
        <View style={styles.hero}>
          <BalanceDisplay value={wallet.balance} formatter={v => money(v, wallet.currency)} size={Math.abs(wallet.balance) >= 1e6 ? 36 : 44} />
          {(wallet.interestRate || 0) > 0 && (
            <View style={[styles.apyBadge, { backgroundColor: ac.soft }]}>
              <Text style={[styles.apyText, { color: ac.main }]}>{((wallet.interestRate || 0) * 100).toFixed(1)}% interest a year</Text>
            </View>
          )}
          {wallet.iban ? (
            <Tappable style={styles.iban} onPress={copyIban} accessibilityRole="button" accessibilityLabel={`Copy IBAN ${wallet.iban}`}>
              <Text style={styles.ibanText}>{wallet.iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')}</Text>
              <Icon name="copy" size={14} color={THEME.colors.text2} />
            </Tappable>
          ) : null}
        </View>

        {/* ── Actions ── */}
        <View style={styles.actionsRow}>
          {(pocket ? [
            { icon: 'repeat', label: 'Exchange', onPress: () => navigate(`fx-exchange:${wallet.id}`) },
            { icon: 'list', label: 'Activity', onPress: () => navigate(`transactions:${wallet.id}`) },
          ] : [
            { icon: 'plus', label: 'Top up', onPress: onTopup },
            { icon: 'send', label: 'Send', onPress: () => navigate(`transfer:from=${wallet.id}`) },
            ...(sources.length ? [{ icon: 'repeat', label: 'Move in', onPress: () => { setFromWalletId(sources[0].id); setTransferOpen(true); } }] : []),
            { icon: 'list', label: 'Activity', onPress: () => navigate(`transactions:${wallet.id}`) },
          ]).map((a, i) => (
            <PressableScale key={a.label} onPress={a.onPress} scaleTo={0.9} haptics={false} innerStyle={styles.action} accessibilityLabel={a.label === 'Move in' ? 'Move money in from another account' : a.label}>
              <View style={[styles.actionIcon, i === 0 && { backgroundColor: ac.main, borderColor: ac.main }]}>
                <Icon name={a.icon} size={21} color={i === 0 ? THEME.colors.onAccent : THEME.colors.text} />
              </View>
              <Text style={styles.actionLabel}>{a.label}</Text>
            </PressableScale>
          ))}
        </View>

        {/* ── Last 30 days ── */}
        <View style={styles.card}>
          <BalanceChart points={points} color={ac.main} currency={wallet.currency} height={110} />
          <Text style={styles.chartNote}>Past 30 days</Text>
          <View style={styles.stats}>
            {[
              { label: 'All money in',  value: money(moneyIn,  wallet.currency), color: THEME.colors.pos },
              { label: 'All money out', value: money(moneyOut, wallet.currency), color: THEME.colors.text },
            ].map(x => (
              <View key={x.label} style={{ flex: 1, gap: 3 }}>
                <Text style={styles.statLabel}>{x.label}</Text>
                <Text style={[styles.statValue, { color: x.color }]} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ── Transaction feed ── */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Activity</Text>
            {walletTxs.length > 6 && (
              <Tappable onPress={() => navigate(`transactions:${wallet.id}`)} hitSlop={14} accessibilityRole="button" accessibilityLabel="See all activity in this account">
                <Text style={[styles.seeAll, { color: ac.main }]}>See all</Text>
              </Tappable>
            )}
          </View>

          {walletTxs.length === 0 && (
            <EmptyState icon="list" title="No transactions yet" body="Money in and out of this account will appear here." framed={false} />
          )}

          {walletTxs.slice(0, 6).map((t, idx) => (
            <TxRow key={t.id} tx={t} mine={mine} wallet={wallet} first={idx === 0} onPress={() => navigate(`tx:${t.id}`)} />
          ))}
        </View>

        {/* ── Other accounts ── */}
        {otherWallets.length > 0 && (
          <View style={styles.card}>
            <Text style={[styles.cardTitle, { marginBottom: 12 }]}>Your other accounts</Text>
            {otherWallets.map((w, i) => {
              const a = walletAccent(w.type);
              return (
                <Tappable
                  key={w.id}
                  style={[styles.otherRow, i === 0 && { borderTopWidth: 0, paddingTop: 0 }]}
                  onPress={() => navigate(`account:${w.id}`)}
                  activeOpacity={0.72}
                >
                  <View style={[styles.otherIcon, { backgroundColor: a.soft, borderColor: a.line }]}>
                    <Icon name={walletIcon(w.type)} size={15} color={a.main} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.otherName}>
                      {walletLabel(w)}
                    </Text>
                    <Text style={styles.otherIban} numberOfLines={1}>{w.iban || w.currency}</Text>
                  </View>
                  <Text style={[styles.otherBal, { color: a.main }]}>{money(w.balance, w.currency)}</Text>
                  <View style={styles.chevWrap}>
                    <Icon name="chevRight" size={13} color={THEME.colors.text3} />
                  </View>
                </Tappable>
              );
            })}
          </View>
        )}

      </ScrollView>

      {/* ── Add Money sheet ── */}
      <MobileSheet open={transferOpen} onClose={() => setTransferOpen(false)} title={`Move money to ${walletLabel(wallet)}`}>
        <View style={styles.sheetBody}>
          <Text style={styles.sheetDesc}>
            Instant and free.
          </Text>

          {/* Source picker */}
          <Text style={styles.fieldLabel}>From</Text>
          <View style={styles.sourceList}>
            {sources.map(w => {
              const a = walletAccent(w.type);
              const sel = fromWallet?.id === w.id;
              return (
                <Tappable
                  key={w.id}
                  onPress={() => setFromWalletId(w.id)}
                  style={[styles.sourceCard, sel && { borderColor: a.main, backgroundColor: a.soft }]}
                  activeOpacity={0.78}
                >
                  <View style={[styles.sourceIconWrap, { backgroundColor: a.soft }]}>
                    <Icon name={walletIcon(w.type)} size={14} color={a.main} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sourceName, sel && { color: a.main }]}>
                      {walletLabel(w)}
                    </Text>
                    <Text style={styles.sourceBal}>{money(w.balance, w.currency)} available</Text>
                  </View>
                  {sel && <Icon name="check" size={14} color={a.main} />}
                </Tappable>
              );
            })}
          </View>

          {/* Destination */}
          <View style={[styles.destCard, { borderColor: ac.line, backgroundColor: ac.soft }]}>
            <View style={[styles.sourceIconWrap, { backgroundColor: ac.soft }]}>
              <Icon name={walletIcon(wallet.type)} size={14} color={ac.main} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fieldLabel, { marginBottom: 0, color: ac.main }]}>To</Text>
              <Text style={[styles.sourceName, { color: ac.main }]}>
                {walletLabel(wallet)}
              </Text>
              <Text style={styles.sourceBal}>Balance: {money(wallet.balance, wallet.currency)}</Text>
            </View>
          </View>

          {/* Amount */}
          <Text style={styles.fieldLabel}>Amount</Text>
          <TextInput
            style={styles.amtInput}
            value={transferAmt}
            onChangeText={v => setTransferAmt(sanitizeAmountInput(v))}
            placeholder="0.00"
            placeholderTextColor={THEME.colors.text3}
            keyboardType="decimal-pad"
          />
          <View style={styles.chips}>
            {[50, 100, 250, 500].map(v => (
              <Tappable
                key={v}
                style={[styles.chip, transferAmt === String(v) && { borderColor: ac.main, backgroundColor: ac.soft }]}
                onPress={() => setTransferAmt(String(v))}
                activeOpacity={0.75}
              >
                <Text style={[styles.chipText, transferAmt === String(v) && { color: ac.main }]}>+€{v}</Text>
              </Tappable>
            ))}
          </View>

          {/* Note */}
          <Text style={styles.fieldLabel}>Note (optional)</Text>
          <TextInput
            style={styles.noteInput}
            value={transferDesc}
            onChangeText={setTransferDesc}
            placeholder="e.g. Monthly savings transfer"
            placeholderTextColor={THEME.colors.text3}
          />

          {/* Submit */}
          <Tappable
            style={[styles.submitBtn, { backgroundColor: ac.main, shadowColor: ac.main }, (!transferAmt || transferring) && { opacity: 0.5 }]}
            onPress={doTransfer}
            disabled={transferring || !transferAmt}
            activeOpacity={0.85}
          >
            {transferring
              ? <ActivityIndicator size="small" color={THEME.colors.onAccent} />
              : <>
                  <Icon name="arrowDownLeft" size={16} color={THEME.colors.onAccent} />
                  <Text style={styles.submitText}>
                    {transferAmt ? `Transfer ${money(parseFloat(transferAmt) || 0, wallet.currency)}` : 'Transfer'}
                  </Text>
                </>
            }
          </Tappable>
        </View>
      </MobileSheet>
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 100, gap: 14 },

  hero: { alignItems: 'center', gap: 12, paddingBottom: 6 },
  apyBadge: { borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 },
  apyText: { fontSize: 12.5, fontWeight: '700' },
  iban: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: THEME.colors.surface },
  ibanText: { fontSize: 13, fontWeight: '600', color: THEME.colors.text2, fontVariant: ['tabular-nums'] },
  actionsRow: { flexDirection: 'row', justifyContent: 'space-evenly', marginBottom: 6 },
  action: { alignItems: 'center', gap: 8, minWidth: 68 },
  actionIcon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line },
  actionLabel: { fontSize: 12.5, fontWeight: '600', color: THEME.colors.text },
  chartNote: { fontSize: 12, color: THEME.colors.text3, textAlign: 'center', marginTop: 6 },
  stats: { flexDirection: 'row', gap: 12, marginTop: 14 },
  statLabel: { fontSize: 12, color: THEME.colors.text3 },
  statValue: { fontSize: 18, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },

  /* ── card container ── */
  card: { backgroundColor: THEME.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: THEME.colors.line, paddingHorizontal: 16, paddingVertical: 16 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: THEME.colors.text, letterSpacing: -0.2 },
  seeAll: { fontSize: 13, fontWeight: '700' },

  /* other accounts */
  otherRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: THEME.colors.line },
  otherIcon: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  otherName: { fontSize: 13, fontWeight: '600', color: THEME.colors.text },
  otherIban: { fontSize: 10, color: THEME.colors.text3, marginTop: 2 },
  otherBal: { fontSize: 14, fontWeight: '700', marginRight: 4 },
  chevWrap: { width: 24, height: 24, borderRadius: 12, backgroundColor: THEME.colors.surfaceHi, alignItems: 'center', justifyContent: 'center' },

  /* ── sheet ── */
  sheetBody: { gap: 16, paddingBottom: 16 },
  sheetDesc: { fontSize: 13, color: THEME.colors.text2, lineHeight: 19 },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: THEME.colors.text3, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  sourceList: { gap: 8 },
  sourceCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: THEME.colors.surface2, borderRadius: 14, borderWidth: 1.5, borderColor: THEME.colors.line, padding: 13 },
  sourceIconWrap: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  sourceName: { fontSize: 13, fontWeight: '600', color: THEME.colors.text },
  sourceBal: { fontSize: 12, color: THEME.colors.text3, marginTop: 2 },
  destCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1.5, padding: 13 },
  amtInput: {
    backgroundColor: THEME.colors.surface2, borderWidth: 1.5, borderColor: THEME.colors.line,
    borderRadius: 16, paddingVertical: 16, color: THEME.colors.text,
    fontSize: 32, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5,
  },
  chips: { flexDirection: 'row', gap: 8, marginTop: -4 },
  chip: { flex: 1, backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line, borderRadius: 10, paddingVertical: 10, justifyContent: 'center', alignItems: 'center' },
  chipText: { fontSize: 12, fontWeight: '700', color: THEME.colors.text2 },
  noteInput: { backgroundColor: THEME.colors.surface2, borderWidth: 1.5, borderColor: THEME.colors.line, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, color: THEME.colors.text, fontSize: 14 },
  submitBtn: { borderRadius: 16, paddingVertical: 15, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 14, elevation: 8, marginTop: 4 },
  submitText: { color: THEME.colors.onAccent, fontSize: 15, fontWeight: '800' },
}));
