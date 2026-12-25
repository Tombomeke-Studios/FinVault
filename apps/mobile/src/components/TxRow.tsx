import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CategoryIcon, money, relTime } from './UI';
import { Tappable } from './Motion';
import { categorize } from '../lib/categories';
import { receivedAmount } from '../lib/chart';
import { signedAmount, txFlow, type FlowTx } from '../lib/flow';
import { THEME, themedSheet } from '../theme';

type RowTx = FlowTx & { id: string; type?: string; description?: string; currency?: string };

/** The icon a transaction gets everywhere: what the money was for, or which way it went. */
export function txCategory(t: RowTx, mine: ReadonlySet<string>, wallet?: string | null): string {
  if (/^FX exchange/.test(t.description || '')) return 'exchange';
  const flow = txFlow(t, mine, wallet);
  if (txFlow(t, mine) === 'internal') return 'internal';
  if (flow === 'in') return 'deposit';
  const { cat } = categorize(t.description);
  return cat === 'other' ? 'transfer' : cat;
}

/** What a list calls a transaction; an exchange's full text is on its own page. */
export function txTitle(description: string | null | undefined): string {
  const fx = /^FX exchange: [\d.]+ ([A-Z]{3}) → [\d.]+ ([A-Z]{3})/.exec(description || '');
  return fx ? `${fx[1]} to ${fx[2]}` : description || 'Transaction';
}

/** The amount as a list shows it. Seen from one wallet, an exchange into it is
 *  shown in what arrived (+CHF 12,12), not in the currency that was sold. */
export function txAmount(t: RowTx, mine: ReadonlySet<string>, wallet?: { id: string; currency: string } | null) {
  const internal = txFlow(t, mine, wallet?.id) === 'internal';
  const amt = signedAmount(t, mine, wallet?.id);
  const booked = t.currency || 'EUR';
  if (wallet && amt > 0 && booked !== wallet.currency) {
    return { internal, amt, text: money(receivedAmount(t, wallet.currency), wallet.currency, { signed: true }) };
  }
  return { internal, amt, text: internal ? money(Number(t.amount), booked) : money(amt, booked, { signed: true }) };
}

/** One transaction in a list: icon, description, time and signed amount. */
export function TxRow({ tx, mine, wallet, onPress, first }: {
  tx: RowTx;
  mine: ReadonlySet<string>;
  /** Seen from one wallet: moves to and from the customer's other wallets get a sign. */
  wallet?: { id: string; currency: string } | null;
  onPress: () => void;
  first?: boolean;
}) {
  const { internal, amt, text } = txAmount(tx, mine, wallet);
  return (
    <Tappable
      style={[styles.row, first && { borderTopWidth: 0 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${txTitle(tx.description)}, ${internal ? 'between your accounts, ' : ''}${text}`}
    >
      <CategoryIcon cat={txCategory(tx, mine, wallet?.id)} size={42} />
      <View style={styles.meta}>
        <Text style={styles.desc} numberOfLines={1}>{txTitle(tx.description)}</Text>
        <Text style={styles.time}>{relTime(new Date(tx.createdAt).getTime())}</Text>
      </View>
      <Text style={[styles.amt, { color: amt > 0 ? THEME.colors.pos : internal ? THEME.colors.text2 : THEME.colors.text }]}>{text}</Text>
    </Tappable>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: THEME.colors.line },
  meta: { flex: 1, minWidth: 0 },
  desc: { fontSize: 15, fontWeight: '600', color: THEME.colors.text, letterSpacing: -0.2 },
  time: { fontSize: 12, color: THEME.colors.text3, marginTop: 3 },
  amt: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
}));
