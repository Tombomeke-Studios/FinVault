import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { money } from '../components/UI';
import { FadeSlideIn } from '../components/Motion';
import { THEME, themedSheet } from '../theme';

interface Receipt {
  id: string;
  transactionRef: string;
  payerEmail: string;
  payeeEmail?: string;
  amount: number;
  currency: string;
  description: string;
  createdAt: string;
}

interface PaymentRequest {
  id: string;
  creatorEmail: string;
  recipientEmail: string;
  amount: number;
  currency: string;
  description: string;
  status: string;
  createdAt: string;
  direction?: 'incoming' | 'outgoing';
}

interface Props {
  token: string | null;
  apiUrl: string;
  fire: (t: string, b: string, type?: string) => void;
  onBack: () => void;
  /** After a request is paid: the app reloads balances, which this screen does not hold (#107). */
  onPaid?: () => void;
}

export function ScreenInvoices({ token, apiUrl, fire, onBack, onPaid }: Props) {
  const [tab, setTab] = useState<'receipts' | 'requests'>('receipts');
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      const [rRes, pRes] = await Promise.all([
        fetch(`${apiUrl}/api/invoices/receipts`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiUrl}/api/invoices/payment-requests`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (rRes.ok) setReceipts(await rRes.json());
      if (pRes.ok) setRequests(await pRes.json());
    } catch { /* offline */ }
  }, [token, apiUrl]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // The request being paid or declined — its buttons are disabled meanwhile, so
  // an impatient second tap cannot submit it again.
  const [busyId, setBusyId] = useState<string | null>(null);
  const settle = async (r: PaymentRequest, action: 'pay' | 'decline') => {
    if (busyId || !token) return;
    setBusyId(r.id);
    try {
      const res = await fetch(`${apiUrl}/api/invoices/payment-requests/${r.id}/${action}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        if (action === 'pay') onPaid?.();
        fire(action === 'pay' ? 'Request paid' : 'Request declined', action === 'pay' ? `${money(r.amount, r.currency)} sent to ${r.creatorEmail}.` : `${r.creatorEmail} has been told.`, action === 'pay' ? 'success' : 'info');
      } else {
        fire(action === 'pay' ? 'Payment failed' : 'Could not decline', body.error || 'Please try again.', 'error');
      }
    } catch {
      fire('Could not reach FinVault', 'Check your connection and try again.', 'error');
    } finally {
      setBusyId(null);
      fetchData();
    }
  };

  const statusColor = (s: string) => {
    if (s === 'paid') return THEME.colors.pos;
    if (s === 'pending' || s === 'processing') return THEME.colors.accent;
    if (s === 'declined' || s === 'expired') return THEME.colors.neg;
    return THEME.colors.text3;
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <FadeSlideIn delay={0}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} hitSlop={{ top: 13, bottom: 13, left: 13, right: 13 }} accessibilityRole="button" accessibilityLabel="Go back">
            <Icon name="arrowLeft" size={22} color={THEME.colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Invoices & Receipts</Text>
        </View>
      </FadeSlideIn>

      <FadeSlideIn delay={40}>
        <View style={styles.tabs}>
          <TouchableOpacity style={[styles.tab, tab === 'receipts' && styles.tabActive]} onPress={() => setTab('receipts')}>
            <Text style={[styles.tabText, tab === 'receipts' && styles.tabTextActive]}>Receipts</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.tab, tab === 'requests' && styles.tabActive]} onPress={() => setTab('requests')}>
            <Text style={[styles.tabText, tab === 'requests' && styles.tabTextActive]}>Payment Requests</Text>
          </TouchableOpacity>
        </View>
      </FadeSlideIn>

      {tab === 'receipts' ? (
        receipts.length === 0 ? (
          <FadeSlideIn delay={80}>
            <View style={styles.emptyCard}>
              <Icon name="file" size={32} color={THEME.colors.text3} />
              <Text style={styles.emptyText}>No receipts yet</Text>
            </View>
          </FadeSlideIn>
        ) : (
          receipts.map((r, i) => (
            <FadeSlideIn key={r.id} delay={i * 50}>
              <View style={styles.card}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{r.description}</Text>
                  <Text style={styles.cardSub}>Ref: {r.transactionRef}</Text>
                  <Text style={styles.cardSub}>{new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
                </View>
                <Text style={styles.cardAmount}>{money(r.amount, r.currency)}</Text>
              </View>
            </FadeSlideIn>
          ))
        )
      ) : (
        requests.length === 0 ? (
          <FadeSlideIn delay={80}>
            <View style={styles.emptyCard}>
              <Icon name="inbox" size={32} color={THEME.colors.text3} />
              <Text style={styles.emptyText}>No payment requests</Text>
            </View>
          </FadeSlideIn>
        ) : (
          requests.map((r, i) => (
            <FadeSlideIn key={r.id} delay={i * 50}>
              <View style={styles.requestCard}>
                <View style={styles.requestRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{r.description}</Text>
                    <Text style={styles.cardSub}>{r.direction === 'outgoing' ? (r.recipientEmail ? `To: ${r.recipientEmail}` : 'To: whoever scans its QR code') : `From: ${r.creatorEmail}`}</Text>
                    <Text style={[styles.cardStatus, { color: statusColor(r.status) }]}>{r.status.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.cardAmount}>{money(r.amount, r.currency)}</Text>
                </View>
                {r.direction === 'incoming' && r.status === 'pending' && (
                  <View style={styles.actions}>
                    <TouchableOpacity style={[styles.action, styles.actionGhost, busyId !== null && styles.actionDisabled]} disabled={busyId !== null} onPress={() => settle(r, 'decline')} accessibilityRole="button">
                      <Text style={styles.actionGhostText}>Decline</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.action, styles.actionPrimary, busyId !== null && styles.actionDisabled]} disabled={busyId !== null} onPress={() => settle(r, 'pay')} accessibilityRole="button">
                      <Text style={styles.actionPrimaryText}>{busyId === r.id ? 'Working…' : `Pay ${money(r.amount, r.currency)}`}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </FadeSlideIn>
          ))
        )
      )}
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16, paddingHorizontal: 16, paddingTop: 12 },
  title: { fontSize: 24, fontWeight: '700', color: THEME.colors.text, flex: 1, letterSpacing: -0.5 },
  tabs: { flexDirection: 'row', backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 4, marginBottom: 16, marginHorizontal: 16 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: THEME.radius.regular },
  tabActive: { backgroundColor: THEME.colors.accent, shadowColor: THEME.colors.accent, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 3 },
  tabText: { color: THEME.colors.text3, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: THEME.colors.onAccent, fontWeight: '700' },
  emptyCard: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 40, alignItems: 'center', gap: 14, marginHorizontal: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  emptyText: { color: THEME.colors.text3, fontSize: 14 },
  card: { flexDirection: 'row', backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 8, marginHorizontal: 16, alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  requestCard: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 8, marginHorizontal: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  requestRow: { flexDirection: 'row', alignItems: 'center' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  action: { flex: 1, paddingVertical: 11, alignItems: 'center', borderRadius: THEME.radius.regular },
  actionGhost: { borderWidth: 1, borderColor: THEME.colors.line },
  actionPrimary: { backgroundColor: THEME.colors.accent },
  actionDisabled: { opacity: 0.5 },
  actionGhostText: { color: THEME.colors.text, fontWeight: '600', fontSize: 14 },
  actionPrimaryText: { color: THEME.colors.onAccent, fontWeight: '700', fontSize: 14 },
  cardTitle: { color: THEME.colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  cardSub: { color: THEME.colors.text2, fontSize: 12, marginTop: 3, letterSpacing: 0.1 },
  cardStatus: { fontSize: 10, fontWeight: '800', marginTop: 6, letterSpacing: 1 },
  cardAmount: { color: THEME.colors.text, fontWeight: '700', fontSize: 17, letterSpacing: -0.5 },
}));
