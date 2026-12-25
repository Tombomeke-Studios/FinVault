import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Icon } from '../components/Icon';
import { CategoryIcon, ScreenHeader, money } from '../components/UI';
import { CountUp, FadeSlideIn, PressableScale, Tappable } from '../components/Motion';
import { MobileSheet } from '../components/MobileExtras';
import { txCategory, txTitle } from '../components/TxRow';
import { haptic } from '../haptics';
import { categorize } from '../lib/categories';
import { txFlow } from '../lib/flow';
import { MAX_SPLIT, splitShares } from '../lib/split';
import { isEmail } from '../lib/validate';
import { walletLabel } from '../lib/wallets';
import { THEME, themedSheet, tint } from '../theme';
import type { Beneficiary } from '../../App';

interface Transaction {
  id: string;
  reference?: string;
  senderWalletId: string | null;
  receiverWalletId: string | null;
  amount: number;
  currency: string;
  status: string;
  type: string;
  description: string;
  createdAt: string;
}

interface Props {
  transaction: Transaction;
  wallets: { id: string; type: string; currency: string; name?: string }[];
  payees: Beneficiary[];
  onBack: () => void;
  navigate: (route: string) => void;
  /** The saved payee this went to, for Send again (#155). */
  loadPayee: (txId: string) => Promise<Beneficiary | null>;
  onRequest: (email: string, amount: number, desc: string, quiet?: boolean) => Promise<boolean>;
  fire: (t: string, b: string, type?: any) => void;
}

const CATEGORY_LABEL: Record<string, string> = {
  groceries: 'Groceries', dining: 'Dining', transport: 'Transport', shopping: 'Shopping',
  subs: 'Subscriptions', bills: 'Bills', travel: 'Travel', other: 'Other',
};

export function ScreenTransactionDetail({ transaction: tx, wallets, payees, onBack, navigate, loadPayee, onRequest, fire }: Props) {
  const mine = useMemo(() => new Set(wallets.map(w => w.id)), [wallets]);
  const flow = txFlow(tx, mine);
  const from = wallets.find(w => w.id === tx.senderWalletId);
  const to = wallets.find(w => w.id === tx.receiverWalletId);
  const statusColor = tx.status === 'confirmed' ? THEME.colors.pos : tx.status === 'failed' ? THEME.colors.neg : THEME.colors.warn;
  const status = tx.status === 'confirmed' ? 'Completed' : tx.status.charAt(0).toUpperCase() + tx.status.slice(1);
  const when = new Date(tx.createdAt);

  const [payee, setPayee] = useState<Beneficiary | null>(null);
  useEffect(() => {
    if (flow !== 'out') return;
    let live = true;
    loadPayee(tx.id).then(p => { if (live) setPayee(p); });
    return () => { live = false; };
  }, [tx.id, flow, loadPayee]);

  const [splitOpen, setSplitOpen] = useState(false);
  const copyReference = async () => {
    if (!tx.reference) return;
    await Clipboard.setStringAsync(tx.reference);
    fire('Reference copied', tx.reference, 'success');
  };

  const actions = [
    // Requests are in euro, so only a euro payment can be split.
    ...(flow === 'out' && tx.currency === 'EUR' && tx.status !== 'failed' ? [{ icon: 'split', label: 'Split', onPress: () => setSplitOpen(true) }] : []),
    ...(payee && payees.some(b => b.id === payee.id) ? [{ icon: 'repeat', label: 'Send again', onPress: () => navigate(`transfer:again=${tx.id}=${payee.id}`) }] : []),
    { icon: 'alertTriangle', label: 'Report', onPress: () => navigate(`disputes:${tx.id}`) },
  ];

  const rows: [string, string, (() => void)?][] = [
    ...(from ? [['From', walletLabel(from), () => navigate(`account:${from.id}`)] as [string, string, () => void]] : []),
    ...(to ? [['To', walletLabel(to), () => navigate(`account:${to.id}`)] as [string, string, () => void]] : []),
    ...(payee ? [['To', payee.name] as [string, string]] : []),
    ...(flow === 'out' ? [['Category', CATEGORY_LABEL[categorize(tx.description).cat]] as [string, string]] : []),
    ...(/^FX exchange/.test(tx.description) ? [['Exchange', tx.description.replace(/^FX exchange: /, '')] as [string, string]] : []),
    ['Date', when.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })],
    ['Time', when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })],
    ...(tx.reference ? [['Reference', tx.reference, copyReference] as [string, string, () => void]] : []),
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <ScreenHeader title="Payment" onBack={onBack} />

      <View style={styles.hero}>
        <CategoryIcon cat={txCategory(tx, mine)} size={64} />
        <CountUp
          value={Math.abs(tx.amount)}
          duration={600}
          formatter={v => flow === 'internal' ? money(v, tx.currency) : money(flow === 'in' ? v : -v, tx.currency, { signed: true })}
          style={[styles.amount, flow === 'in' && { color: THEME.colors.pos }]}
        />
        <Text style={styles.desc}>{txTitle(tx.description)}</Text>
        <View style={[styles.status, { backgroundColor: tint(statusColor, 0.13) }]}>
          <Icon name={tx.status === 'confirmed' ? 'check' : tx.status === 'failed' ? 'x' : 'clock'} size={13} color={statusColor} />
          <Text style={[styles.statusText, { color: statusColor }]}>{status}</Text>
        </View>
      </View>

      <View style={styles.actions}>
        {actions.map(a => (
          <PressableScale key={a.label} onPress={a.onPress} scaleTo={0.9} haptics={false} innerStyle={styles.action} accessibilityLabel={a.label === 'Report' ? 'Report this payment' : a.label}>
            <View style={styles.actionIcon}><Icon name={a.icon} size={21} color={THEME.colors.text} /></View>
            <Text style={styles.actionLabel}>{a.label}</Text>
          </PressableScale>
        ))}
      </View>

      <FadeSlideIn>
        <View style={styles.card}>
          {rows.map(([k, v, onPress], i) => {
            const body = (
              <>
                <Text style={styles.key}>{k}</Text>
                <Text style={styles.value} numberOfLines={1}>{v}</Text>
                {onPress && <Icon name={k === 'Reference' ? 'copy' : 'chevRight'} size={14} color={THEME.colors.text3} />}
              </>
            );
            const style = [styles.row, i > 0 && styles.rowLine];
            return onPress
              ? <Tappable key={k + v} style={style} onPress={onPress} accessibilityRole="button" accessibilityLabel={k === 'Reference' ? `Copy reference ${v}` : `${k} ${v}`}>{body}</Tappable>
              : <View key={k + v} style={style}>{body}</View>;
          })}
        </View>
      </FadeSlideIn>

      <SplitSheet open={splitOpen} onClose={() => setSplitOpen(false)} total={tx.amount} description={tx.description} payees={payees} onRequest={onRequest} fire={fire} />
    </ScrollView>
  );
}

/** Asks each person for an equal, cent-exact share (#155). */
function SplitSheet({ open, onClose, total, description, payees, onRequest, fire }: {
  open: boolean; onClose: () => void; total: number; description: string; payees: Beneficiary[];
  onRequest: Props['onRequest']; fire: Props['fire'];
}) {
  const [people, setPeople] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [includeMe, setIncludeMe] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Once some requests are out, everyone's share is settled: only the failed
  // ones are retried, each for the same amount as before.
  const [settled, setSettled] = useState<Record<string, number> | null>(null);
  useEffect(() => { if (open) { setSettled(null); setPeople([]); setDraft(''); setIncludeMe(true); setError(''); } }, [open]);

  const max = MAX_SPLIT - (includeMe ? 1 : 0);
  const add = (raw: string) => {
    const email = raw.trim().toLowerCase();
    if (!isEmail(email)) { setError('Enter a valid email address.'); return; }
    if (people.includes(email)) { setDraft(''); return; }
    if (people.length >= max) { setError(`You can split with ${max} people at most.`); return; }
    haptic.select();
    setPeople([...people, email]);
    setDraft('');
    setError('');
  };
  const drop = (email: string) => { haptic.select(); setPeople(people.filter(p => p !== email)); };

  const even = splitShares(total, people.length, includeMe);
  const theirs = settled ? people.map(p => settled[p]) : even.theirs;
  const tooSmall = theirs.some(s => s < 0.01);
  const known = payees.filter(b => b.email && !people.includes(b.email.toLowerCase()));

  const send = async () => {
    setBusy(true);
    const failed: string[] = [];
    for (let i = 0; i < people.length; i++) {
      if (!(await onRequest(people[i], theirs[i], `Split: ${description}`.slice(0, 140), true))) failed.push(people[i]);
    }
    setBusy(false);
    const sent = people.length - failed.length;
    if (failed.length === 0) {
      fire('Requests sent', `${sent} ${sent === 1 ? 'person was' : 'people were'} asked to pay their share.`, 'success');
      onClose();
    } else {
      setSettled(Object.fromEntries(people.map((p, i) => [p, theirs[i]])));
      // Those already asked leave the list, so trying again never asks twice.
      setPeople(failed);
      setError(`${sent > 0 ? `${sent} sent. ` : ''}Couldn't ask ${failed.join(', ')}.`);
    }
  };

  return (
    <MobileSheet open={open} onClose={onClose} title={`Split ${money(total)}`}>
      <View style={{ gap: 14 }}>
        {!settled && <View style={styles.inputRow}>
          <TextInput
            style={styles.input} value={draft} onChangeText={v => { setDraft(v); setError(''); }} onSubmitEditing={() => add(draft)}
            placeholder="name@email.com" placeholderTextColor={THEME.colors.text3} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            accessibilityLabel="Email of someone to split with" blurOnSubmit={false}
          />
          <Tappable style={styles.add} onPress={() => add(draft)} accessibilityRole="button" accessibilityLabel="Add person"><Icon name="plus" size={20} color={THEME.colors.onAccent} /></Tappable>
        </View>}

        {!settled && known.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {known.map(b => (
              <Tappable key={b.id} haptics={false} style={styles.chip} onPress={() => add(b.email!)} accessibilityRole="button" accessibilityLabel={`Add ${b.name}`}>
                <Text style={styles.chipText}>{b.name}</Text>
              </Tappable>
            ))}
          </ScrollView>
        )}

        <View style={styles.shares}>
          {!settled && <Tappable haptics={false} style={styles.share} onPress={() => { haptic.select(); setIncludeMe(v => !v); }} accessibilityRole="checkbox" accessibilityState={{ checked: includeMe }} accessibilityLabel="I pay a share too">
            <View style={[styles.check, includeMe && { backgroundColor: THEME.colors.accent, borderColor: THEME.colors.accent }]}>{includeMe && <Icon name="check" size={13} color={THEME.colors.onAccent} />}</View>
            <Text style={styles.shareName}>You</Text>
            <Text style={styles.shareAmt}>{money(even.mine)}</Text>
          </Tappable>}
          {people.map((p, i) => (
            <View key={p} style={[styles.share, styles.rowLine]}>
              <Tappable onPress={() => drop(p)} hitSlop={14} accessibilityRole="button" accessibilityLabel={`Remove ${p}`}><Icon name="x" size={18} color={THEME.colors.text3} /></Tappable>
              <Text style={styles.shareName} numberOfLines={1}>{p}</Text>
              <Text style={styles.shareAmt}>{money(theirs[i])}</Text>
            </View>
          ))}
        </View>

        {error !== '' && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}

        <Tappable style={[styles.submit, (!people.length || busy || tooSmall) && { opacity: 0.5 }]} onPress={send} disabled={!people.length || busy || tooSmall} accessibilityRole="button" accessibilityState={{ disabled: !people.length || busy, busy }}>
          <Text style={styles.submitText}>
            {busy ? 'Sending…' : people.length ? `Request ${money(theirs.reduce((s, x) => s + x, 0))}` : 'Add someone to split with'}
          </Text>
        </Tappable>
      </View>
    </MobileSheet>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  hero: { alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingTop: 8 },
  amount: { fontSize: 42, fontWeight: '800', letterSpacing: -1.5, color: THEME.colors.text, fontVariant: ['tabular-nums'], marginTop: 6 },
  desc: { fontSize: 16, fontWeight: '600', color: THEME.colors.text2, textAlign: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: THEME.radius.pill },
  statusText: { fontSize: 13, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 26, marginTop: 26, marginBottom: 26 },
  action: { alignItems: 'center', gap: 8, minWidth: 68 },
  actionIcon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line },
  actionLabel: { fontSize: 12.5, fontWeight: '600', color: THEME.colors.text },
  card: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.xl, borderWidth: 1, borderColor: THEME.colors.line, marginHorizontal: 16, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: THEME.colors.line },
  key: { fontSize: 14, color: THEME.colors.text3, marginRight: 12 },
  value: { flex: 1, fontSize: 14, fontWeight: '600', color: THEME.colors.text, textAlign: 'right' },
  inputRow: { flexDirection: 'row', gap: 10 },
  input: { flex: 1, minWidth: 0, height: 50, paddingHorizontal: 16, borderRadius: THEME.radius.lg, backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line, color: THEME.colors.text, fontSize: 15 },
  add: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.accent },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line },
  chipText: { fontSize: 13.5, fontWeight: '600', color: THEME.colors.text },
  shares: { backgroundColor: THEME.colors.surface2, borderRadius: THEME.radius.lg, paddingHorizontal: 14 },
  share: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  check: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: THEME.colors.text3, alignItems: 'center', justifyContent: 'center' },
  shareName: { flex: 1, fontSize: 14.5, fontWeight: '600', color: THEME.colors.text },
  shareAmt: { fontSize: 15, fontWeight: '700', color: THEME.colors.text, fontVariant: ['tabular-nums'] },
  error: { fontSize: 13, color: THEME.colors.neg },
  submit: { minHeight: 52, borderRadius: THEME.radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.accent },
  submitText: { fontSize: 15.5, fontWeight: '700', color: THEME.colors.onAccent },
}));
