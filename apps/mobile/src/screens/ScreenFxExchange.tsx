import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../components/Icon';
import { EmptyState, ScreenHeader, money } from '../components/UI';
import { PressableScale, Shimmer, Tappable, useReducedMotion } from '../components/Motion';
import { SuccessOverlay } from '../components/SuccessOverlay';
import { haptic } from '../haptics';
import { sanitizeAmountInput } from '../lib/validate';
import { errorText } from '../lib/apiError';
import { walletLabel } from '../lib/wallets';
import { THEME, themedSheet } from '../theme';
import { authFetch } from '../api';
import { perksFor } from '../lib/plans';

interface Wallet { id: string; type: string; currency: string; balance: number }
interface Quote { rate: number; fee: number; netAmount: number; toAmount: number; freeLeftEur: number | null; plan: string }
interface Props {
  token: string | null;
  apiUrl: string;
  wallets: Wallet[];
  /** Opened from an account: sells that currency. */
  initialWalletId?: string;
  fire: (t: string, b: string, type?: any) => void;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}

const NAMES: Record<string, string> = {
  EUR: 'Euro', USD: 'US dollar', GBP: 'British pound', CHF: 'Swiss franc',
  JPY: 'Japanese yen', SEK: 'Swedish krona', NOK: 'Norwegian krone', DKK: 'Danish krone',
  PLN: 'Polish zloty', CZK: 'Czech koruna', TRY: 'Turkish lira',
};

export function ScreenFxExchange({ token, apiUrl, wallets, initialWalletId, fire, onBack, onRefresh }: Props) {
  const reduced = useReducedMotion();
  const [rates, setRates] = useState<Record<string, Record<string, number>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState(() => wallets.find(w => w.id === initialWalletId)?.currency ?? 'EUR');
  const [to, setTo] = useState(() => (from === 'EUR' ? wallets.find(w => w.currency !== 'EUR')?.currency ?? 'USD' : 'EUR'));
  const [amt, setAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ amount: number; currency: string; detail: string } | null>(null);
  const spin = useRef(new Animated.Value(0)).current;

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const fetchRates = useCallback(async () => {
    setFailed(false);
    try {
      const res = await authFetch(`${apiUrl}/api/fx/rates`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setRates(await res.json()); else setFailed(true);
    } catch { setFailed(true); }
  }, [token, apiUrl]);
  useEffect(() => { fetchRates(); }, [fetchRates]);

  // The Everyday account comes first for euro, not whichever wallet is listed first.
  const walletFor = (c: string) =>
    wallets.find(w => w.id === initialWalletId && w.currency === c)
    ?? wallets.find(w => w.currency === c && w.type === 'checking')
    ?? wallets.find(w => w.currency === c);
  const source = walletFor(from), target = walletFor(to);
  // From the euro table, like the server: the other pairs arrive rounded to six decimals.
  const perEuro = (c: string) => (c === 'EUR' ? 1 : rates?.EUR?.[c] ?? 0);
  const rate = perEuro(from) > 0 ? perEuro(to) / perEuro(from) : 0;
  const val = parseFloat(amt) || 0;
  // Rounded down, as the server does; the quote below replaces it.
  const estimate = Math.floor(rate > 0 ? (val * perEuro(to)) / perEuro(from) * 100 + 1e-6 : 0) / 100;
  const short = !!source && val > source.balance;

  // The server's quote (#168): the plan's fee-free allowance decides the fee,
  // which comes out of the amount. Nothing is exchanged before it's shown.
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  useEffect(() => {
    setQuote(null);
    if (!source || !(val > 0) || short || from === to) return;
    setQuoting(true);
    let live = true;
    const t = setTimeout(async () => {
      try {
        const q = new URLSearchParams({ fromWalletId: source.id, amount: String(val), ...(target ? { toWalletId: target.id } : { toCurrency: to }) });
        const res = await authFetch(`${apiUrl}/api/fx/quote?${q}`, { headers: { Authorization: `Bearer ${token}` } });
        if (live && res.ok) setQuote(await res.json());
      } catch { /* the button stays off without a quote */ }
      finally { if (live) setQuoting(false); }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [source?.id, target?.id, from, to, val, short, token, apiUrl]);
  const gets = quote ? quote.toAmount : estimate;
  const ready = !!source && val > 0 && !!quote && quote.toAmount > 0 && !short && !busy;

  // Buying a currency you hold sells the other; the two are never equal.
  const pick = (c: string) => { haptic.select(); if (c === from) setFrom(to); setTo(c); };
  const flip = () => {
    // Only a currency that is held can be sold.
    if (!target) { fire('Nothing to sell yet', `You don't have any ${NAMES[to] ?? to}.`, 'info'); return; }
    haptic.select();
    setFrom(to); setTo(from); setAmt('');
    if (!reduced) { spin.setValue(0); Animated.spring(spin, { toValue: 1, tension: 120, friction: 12, useNativeDriver: true }).start(); }
  };

  const exchange = async () => {
    if (!source || !ready) return;
    setBusy(true);
    try {
      let into: Wallet | undefined = target;
      if (!into) {
        // First time in this currency: open its pocket, then exchange into it.
        const res = await authFetch(`${apiUrl}/api/wallets`, { method: 'POST', headers, body: JSON.stringify({ currency: to }) });
        if (!res.ok) { fire("Couldn't open the pocket", await errorText(res, 'Please try again.'), 'error'); return; }
        into = await res.json() as Wallet;
      }
      const res = await authFetch(`${apiUrl}/api/fx/exchange`, { method: 'POST', headers, body: JSON.stringify({ fromWalletId: source.id, toWalletId: into.id, amount: val }) });
      if (!res.ok) { fire('Exchange failed', await errorText(res, 'Please try again.'), 'error'); await onRefresh(); return; }
      setAmt('');
      setDone({ amount: gets, currency: to, detail: `for ${money(val, from)}` });
      await onRefresh();
    } catch {
      fire('Exchange not made', 'FinVault could not be reached. Check your balance before trying again.', 'error');
    } finally { setBusy(false); }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 88 }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <ScreenHeader title="Exchange" onBack={onBack} />

      {failed ? (
        <EmptyState icon="wifiOff" title="No rates right now" body="Check your connection, then try again." actionLabel="Retry" onAction={fetchRates} />
      ) : !rates ? (
        <View style={{ marginHorizontal: 16, gap: 8 }}><Shimmer width="100%" height={118} borderRadius={22} /><Shimmer width="100%" height={118} borderRadius={22} /></View>
      ) : (
        <View style={{ paddingHorizontal: 16, gap: 18 }}>
          <View style={{ gap: 8 }}>
            <View style={styles.side}>
              <View style={{ flex: 1.3, minWidth: 0 }}>
                <Text style={styles.sideLabel}>You sell</Text>
                <Text style={styles.code}>{from}</Text>
                <Text style={[styles.sideHint, short && { color: THEME.colors.neg }]} numberOfLines={1}>{source ? `${money(source.balance, from)} available` : NAMES[from]}</Text>
              </View>
              <TextInput
                style={[styles.amount, short && { color: THEME.colors.neg }]}
                placeholder="0" placeholderTextColor={THEME.colors.text3}
                value={amt} onChangeText={v => setAmt(sanitizeAmountInput(v))}
                keyboardType="decimal-pad" accessibilityLabel={`Amount in ${NAMES[from]} to sell`}
              />
            </View>
            <View style={styles.side}>
              <View style={{ flex: 1.3, minWidth: 0 }}>
                <Text style={styles.sideLabel}>You get</Text>
                <Text style={styles.code}>{to}</Text>
                <Text style={styles.sideHint} numberOfLines={1}>{target ? `${money(target.balance, to)} in ${walletLabel(target)}` : `Opens your ${to} pocket`}</Text>
              </View>
              <Text style={[styles.amount, !gets && { color: THEME.colors.text3 }]} numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite">{gets ? gets.toFixed(2) : '0'}</Text>
            </View>
            <View style={styles.flipWrap} pointerEvents="box-none">
              <PressableScale onPress={flip} haptics={false} innerStyle={styles.flip} accessibilityLabel={`Swap: sell ${NAMES[to]}, get ${NAMES[from]}`}>
                <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
                  <Icon name="swap" size={20} color={THEME.colors.accent} />
                </Animated.View>
              </PressableScale>
            </View>
          </View>

          <View style={styles.rateRow}>
            <Text style={styles.rate}>1 {from} = {rate < 0.1 ? rate.toFixed(6) : rate.toFixed(4)} {to}</Text>
            {source && source.balance > 0 && (
              <Tappable onPress={() => setAmt(source.balance.toFixed(2))} hitSlop={14} accessibilityRole="button" accessibilityLabel={`Sell all ${NAMES[from]}`}>
                <Text style={styles.all}>Sell all</Text>
              </Tappable>
            )}
          </View>

          {val > 0 && !short && (
            <Text style={[styles.fee, quote && quote.fee > 0 && { color: THEME.colors.warn }]} accessibilityLiveRegion="polite">
              {!quote ? (quoting ? 'Working out the fee…' : 'No quote right now. Check your connection.')
                : quote.fee > 0 ? `Fee ${money(quote.fee, from)}: above your ${quote.plan} plan's fee-free ${money(perksFor(quote.plan).fxFreeMonthlyEur ?? 0, 'EUR', { whole: true })} a month`
                : quote.freeLeftEur === null ? `No exchange fee on ${quote.plan}`
                : `No fee · ${money(quote.freeLeftEur, 'EUR', { whole: true })} fee-free left this month`}
            </Text>
          )}

          <Tappable style={[styles.cta, !ready && { opacity: 0.45 }]} onPress={exchange} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready, busy }}>
            <Text style={styles.ctaText}>{busy ? 'Exchanging…' : short ? 'Not enough balance' : gets ? `Get ${money(gets, to)}` : 'Enter an amount'}</Text>
          </Tappable>

          <View>
            <Text style={styles.listTitle} accessibilityRole="header">Currencies</Text>
            <View style={styles.list}>
              {Object.keys(rates).filter(c => c !== 'EUR').map((c, i) => {
                const held = wallets.find(w => w.currency === c);
                const on = to === c || (from === c && to === 'EUR');
                return (
                  <Tappable key={c} haptics={false} style={[styles.row, i > 0 && styles.rowLine]} onPress={() => pick(c)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${NAMES[c] ?? c}, 1 euro is ${rates.EUR[c]} ${c}`}>
                    <View style={[styles.disc, on && { backgroundColor: THEME.colors.accent }]}><Text style={[styles.discText, on && { color: THEME.colors.onAccent }]}>{c}</Text></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.name}>{NAMES[c] ?? c}</Text>
                      <Text style={styles.sideHint}>{held ? money(held.balance, c) : 'No pocket yet'}</Text>
                    </View>
                    <Text style={styles.perEuro}>{rates.EUR[c]}</Text>
                  </Tappable>
                );
              })}
            </View>
          </View>
        </View>
      )}

      <SuccessOverlay open={!!done} title="Exchanged" amount={done?.amount ?? 0} currency={done?.currency} detail={done?.detail} onDone={() => setDone(null)} />
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  side: { height: 118, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.xl, borderWidth: 1, borderColor: THEME.colors.line },
  sideLabel: { fontSize: 12.5, color: THEME.colors.text3 },
  code: { fontSize: 24, fontWeight: '800', color: THEME.colors.text, letterSpacing: -0.5, marginVertical: 2 },
  sideHint: { fontSize: 12.5, color: THEME.colors.text2 },
  amount: { flex: 1, minWidth: 0, textAlign: 'right', fontSize: 30, fontWeight: '700', color: THEME.colors.text, letterSpacing: -0.8, fontVariant: ['tabular-nums'], paddingVertical: 8 },
  flipWrap: { position: 'absolute', left: 0, right: 0, top: 99, alignItems: 'center' },
  flip: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.surfaceHi, borderWidth: 4, borderColor: THEME.colors.bg },
  rateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  fee: { fontSize: 13, color: THEME.colors.text2, paddingHorizontal: 4, marginTop: -6 },
  rate: { fontSize: 13.5, fontWeight: '600', color: THEME.colors.text2, fontVariant: ['tabular-nums'] },
  all: { fontSize: 13.5, fontWeight: '700', color: THEME.colors.accent },
  cta: { minHeight: 54, borderRadius: THEME.radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.accent },
  ctaText: { fontSize: 16, fontWeight: '700', color: THEME.colors.onAccent },
  listTitle: { ...THEME.type.section, color: THEME.colors.text, marginBottom: 10 },
  list: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.xl, borderWidth: 1, borderColor: THEME.colors.line, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: THEME.colors.line },
  disc: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.surface2 },
  discText: { fontSize: 12, fontWeight: '800', color: THEME.colors.text2 },
  name: { fontSize: 15, fontWeight: '600', color: THEME.colors.text },
  perEuro: { fontSize: 14, fontWeight: '600', color: THEME.colors.text2, fontVariant: ['tabular-nums'] },
}));
