import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, Alert } from 'react-native';
import { Icon } from '../components/Icon';
import { money, ScreenHeader, HeaderAction, EmptyState, ListStatus, type LoadStatus } from '../components/UI';
import { MobileSheet } from '../components/MobileExtras';
import { FadeSlideIn, Tappable } from '../components/Motion';
import { sanitizeAmountInput } from '../lib/validate';
import { THEME, themedSheet } from '../theme';
import { authFetch } from '../api';
import { errorText } from '../lib/apiError';

interface ScheduledPayment {
  id: string;
  sourceWalletId: string;
  targetEmail?: string | null;
  targetIban?: string | null;
  targetName: string;
  amount: number;
  currency: string;
  description: string;
  frequency: string;
  nextRunAt: string;
  status: string;
}

interface Props {
  token: string | null;
  apiUrl: string;
  wallets: { id: string; type: string; iban: string }[];
  fire: (t: string, b: string, type?: string) => void;
  onBack: () => void;
}

export function ScreenScheduledPayments({ token, apiUrl, wallets, fire, onBack }: Props) {
  const [payments, setPayments] = useState<ScheduledPayment[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [targetName, setTargetName] = useState('');
  const [amt, setAmt] = useState('');
  const [desc, setDesc] = useState('');
  const [frequency, setFrequency] = useState('monthly');
  const [loading, setLoading] = useState(false);

  // Loading / error state so the empty state never stands in for "still loading" or "offline" (#145).
  const [status, setStatus] = useState<LoadStatus>('loading');

  const fetchPayments = useCallback(async () => {
    if (!token || token === 'mock-token') { setStatus('ready'); return; }
    setStatus(st => (st === 'error' ? 'loading' : st));
    try {
      const res = await authFetch(`${apiUrl}/api/scheduled-payments`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { setPayments(await res.json()); setStatus('ready'); } else setStatus('error');
    } catch { setStatus('error'); }
  }, [token, apiUrl]);

  useEffect(() => { fetchPayments(); }, [fetchPayments]);

  const create = async () => {
    const val = parseFloat(amt);
    if (!target || !val || val <= 0) return;
    setLoading(true);
    try {
      const isIban = /^[A-Z]{2}\d{2}/.test(target.replace(/\s/g, '').toUpperCase());
      const body: any = {
        sourceWalletId: wallets.find(w => w.type === 'checking')?.id || wallets[0]?.id,
        amount: val,
        description: desc || 'Scheduled payment',
        frequency,
        nextRunAt: new Date(Date.now() + 86400000).toISOString(),
        targetName,
      };
      if (isIban) body.targetIban = target.replace(/\s/g, '').toUpperCase();
      else body.targetEmail = target.trim().toLowerCase();

      const res = await authFetch(`${apiUrl}/api/scheduled-payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        fire('Scheduled', `Payment of ${money(val)} scheduled ${frequency}.`, 'success');
        setCreateOpen(false);
        setTarget(''); setTargetName(''); setAmt(''); setDesc('');
        fetchPayments();
      } else {
        fire("Couldn't schedule the payment", await errorText(res, 'Please try again.'), 'error');
      }
    } catch { fire('Error', 'Failed to create scheduled payment.', 'error'); }
    setLoading(false);
  };

  // Cancelling is destructive, so it asks first; it is stored as `cancelled`,
  // not `completed`, which read as if the payment had run (#146).
  const cancel = (id: string) => {
    Alert.alert('Cancel this payment?', 'It will not go out again. You can schedule a new one any time.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel payment', style: 'destructive', onPress: async () => {
          try {
            const res = await authFetch(`${apiUrl}/api/scheduled-payments/${id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ status: 'cancelled' }),
            });
            if (!res.ok) { fire("Couldn't cancel the payment", await errorText(res, 'Please try again.'), 'error'); return; }
            fire('Cancelled', 'Scheduled payment cancelled.', 'success');
            fetchPayments();
          } catch { fire('Could not reach FinVault', 'Check your connection and try again.', 'error'); }
        },
      },
    ]);
  };

  const freqLabel = (f: string) => f === 'once' ? 'One-time' : f.charAt(0).toUpperCase() + f.slice(1);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <FadeSlideIn delay={0}>
        <ScreenHeader
          title="Scheduled Payments"
          onBack={onBack}
          right={<HeaderAction icon="plus" label="Schedule a payment" onPress={() => setCreateOpen(true)} />}
        />
      </FadeSlideIn>

      {payments.length === 0 && status !== 'ready' ? (
        <ListStatus status={status} onRetry={fetchPayments} />
      ) : payments.length === 0 ? (
        <FadeSlideIn delay={80}>
          <EmptyState
            icon="calendar"
            title="No scheduled payments"
            body="Set up rent or a standing order once and it goes out on the date you pick."
            actionLabel="Schedule a payment"
            onAction={() => setCreateOpen(true)}
          />
        </FadeSlideIn>
      ) : (
        payments.map((p, i) => (
          <FadeSlideIn key={p.id} delay={i * 60}>
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>{p.targetName || p.targetEmail || p.targetIban}</Text>
                <Text style={styles.cardSub} numberOfLines={1}>{freqLabel(p.frequency)} · {p.description}</Text>
                <Text style={[styles.cardStatus, p.status === 'active' ? { color: THEME.colors.accent } : { color: THEME.colors.text3 }]}>
                  {p.status.toUpperCase()}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6, marginLeft: 12 }}>
                <Text style={styles.cardAmount}>{money(p.amount)}</Text>
                {p.status === 'active' && (
                  <Tappable onPress={() => cancel(p.id)} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="button">
                    <Text style={{ color: THEME.colors.neg, fontSize: 12, fontWeight: '600' }}>Cancel</Text>
                  </Tappable>
                )}
              </View>
            </View>
          </FadeSlideIn>
        ))
      )}

      <MobileSheet open={createOpen} onClose={() => setCreateOpen(false)} title="New Scheduled Payment">
        <View style={{ gap: 12, paddingVertical: 4 }}>
          <TextInput style={styles.input} placeholder="Recipient (email or IBAN)" placeholderTextColor={THEME.colors.text3} value={target} onChangeText={setTarget} autoCapitalize="none" />
          <TextInput style={styles.input} placeholder="Recipient name (optional)" placeholderTextColor={THEME.colors.text3} value={targetName} onChangeText={setTargetName} />
          <TextInput style={styles.input} placeholder="Amount" placeholderTextColor={THEME.colors.text3} value={amt} onChangeText={v => setAmt(sanitizeAmountInput(v))} keyboardType="decimal-pad" />
          <TextInput style={styles.input} placeholder="Description" placeholderTextColor={THEME.colors.text3} value={desc} onChangeText={setDesc} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['once', 'daily', 'weekly', 'monthly'].map(f => (
              <Tappable key={f} style={[styles.freqChip, frequency === f && { backgroundColor: THEME.colors.accent }]} onPress={() => setFrequency(f)} accessibilityRole="radio" accessibilityState={{ selected: frequency === f }}>
                <Text style={[styles.freqText, frequency === f && { color: THEME.colors.onAccent }]}>{freqLabel(f)}</Text>
              </Tappable>
            ))}
          </View>
          <Tappable style={[styles.ctaBtn, { marginTop: 8 }]} onPress={create} disabled={loading} accessibilityRole="button" accessibilityState={{ disabled: loading, busy: loading }}>
            <Text style={styles.ctaBtnText}>{loading ? 'Creating...' : 'Schedule Payment'}</Text>
          </Tappable>
        </View>
      </MobileSheet>
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  ctaBtn: { backgroundColor: THEME.colors.accent, paddingVertical: 14, paddingHorizontal: 24, borderRadius: THEME.radius.regular, alignItems: 'center', shadowColor: THEME.colors.accent, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8, elevation: 4 },
  ctaBtnText: { color: THEME.colors.onAccent, fontWeight: '700', fontSize: 15, letterSpacing: 0.3 },
  card: { flexDirection: 'row', backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 10, marginHorizontal: 16, alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  cardTitle: { color: THEME.colors.text, fontWeight: '600', fontSize: 15, letterSpacing: -0.2 },
  cardSub: { color: THEME.colors.text2, fontSize: 12, marginTop: 3, letterSpacing: 0.1 },
  cardStatus: { fontSize: 10, fontWeight: '800', marginTop: 6, letterSpacing: 1 },
  cardAmount: { color: THEME.colors.text, fontWeight: '700', fontSize: 17, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  input: { backgroundColor: THEME.colors.surface, color: THEME.colors.text, borderRadius: THEME.radius.regular, borderWidth: 1, borderColor: THEME.colors.line, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15 },
  freqChip: { backgroundColor: THEME.colors.surface, borderWidth: 1, borderColor: THEME.colors.line, paddingVertical: 8, paddingHorizontal: 14, borderRadius: THEME.radius.pill },
  freqText: { color: THEME.colors.text2, fontSize: 13, fontWeight: '600' },
}));
