import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, Alert, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { money, ScreenHeader, EmptyState, ListStatus, type LoadStatus } from '../components/UI';
import { FadeSlideIn, Tappable } from '../components/Motion';
import { THEME, themedSheet } from '../theme';
import { authFetch } from '../api';
import { errorText } from '../lib/apiError';

interface Mandate {
  id: string;
  payeeEmail: string;
  amount: number;
  currency: string;
  description: string;
  intervalDays: number;
  status: string;
  nextChargeAt: string;
  totalCharged: number;
  chargeCount: number;
}

interface Props {
  token: string | null;
  apiUrl: string;
  fire: (t: string, b: string, type?: string) => void;
  onBack: () => void;
}

export function ScreenMandates({ token, apiUrl, fire, onBack }: Props) {
  const [mandates, setMandates] = useState<Mandate[]>([]);

  // Loading / error state so the empty state never stands in for "still loading" or "offline" (#145).
  const [status, setStatus] = useState<LoadStatus>('loading');

  const fetchMandates = useCallback(async () => {
    if (!token || token === 'mock-token') { setStatus('ready'); return; }
    setStatus(st => (st === 'error' ? 'loading' : st));
    try {
      const res = await authFetch(`${apiUrl}/api/invoices/mandates`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { setMandates(await res.json()); setStatus('ready'); } else setStatus('error');
    } catch { setStatus('error'); }
  }, [token, apiUrl]);

  useEffect(() => { fetchMandates(); }, [fetchMandates]);

  const cancelMandate = (id: string) => {
    Alert.alert('Cancel Direct Debit', 'Are you sure you want to cancel this mandate?', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Mandate', style: 'destructive', onPress: async () => {
          try {
            const res = await authFetch(`${apiUrl}/api/invoices/mandates/${id}/cancel`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
              fire('Cancelled', 'Direct debit mandate cancelled.', 'success');
              fetchMandates();
            } else {
              fire("Couldn't cancel the mandate", await errorText(res, 'Please try again.'), 'error');
            }
          } catch { fire('Error', 'Failed to cancel mandate.', 'error'); }
        }
      }
    ]);
  };

  const intervalLabel = (days: number) => {
    if (days <= 1) return 'Daily';
    if (days === 7) return 'Weekly';
    if (days === 30) return 'Monthly';
    if (days === 365) return 'Yearly';
    return `Every ${days} days`;
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <FadeSlideIn delay={0}>
        <ScreenHeader title="Direct Debits" onBack={onBack} />
      </FadeSlideIn>

      {mandates.length === 0 && status !== 'ready' ? (
        <ListStatus status={status} onRetry={fetchMandates} />
      ) : mandates.length === 0 ? (
        <FadeSlideIn delay={80}>
          <EmptyState icon="repeat" title="No direct debits" body="Direct debits you authorise with a company will show up here, and you can cancel them any time." />
        </FadeSlideIn>
      ) : (
        mandates.map((m, i) => (
          <FadeSlideIn key={m.id} delay={i * 60}>
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>{m.description || m.payeeEmail}</Text>
                <Text style={styles.cardSub}>{intervalLabel(m.intervalDays)} · {m.chargeCount} charges</Text>
                <Text style={styles.cardSub}>Next: {new Date(m.nextChargeAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</Text>
                <Text style={[styles.cardStatus, m.status === 'active' ? { color: THEME.colors.accent } : { color: THEME.colors.text3 }]}>
                  {m.status.toUpperCase()}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6, marginLeft: 12 }}>
                <Text style={styles.cardAmount}>{money(m.amount)}</Text>
                <Text style={styles.cardSub}>Total: {money(m.totalCharged)}</Text>
                {m.status === 'active' && (
                  <Tappable onPress={() => cancelMandate(m.id)} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="button">
                    <Text style={{ color: THEME.colors.neg, fontSize: 12, fontWeight: '600' }}>Cancel</Text>
                  </Tappable>
                )}
              </View>
            </View>
          </FadeSlideIn>
        ))
      )}
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  card: { flexDirection: 'row', backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 10, marginHorizontal: 16, alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  cardTitle: { color: THEME.colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  cardSub: { color: THEME.colors.text2, fontSize: 12, marginTop: 3, letterSpacing: 0.1 },
  cardStatus: { fontSize: 10, fontWeight: '800', marginTop: 6, letterSpacing: 1 },
  cardAmount: { color: THEME.colors.text, fontWeight: '700', fontSize: 17, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
}));
