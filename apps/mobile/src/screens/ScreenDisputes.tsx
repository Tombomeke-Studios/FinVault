import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { money, ScreenHeader, HeaderAction, EmptyState, ListStatus, type LoadStatus } from '../components/UI';
import { MobileSheet } from '../components/MobileExtras';
import { FadeSlideIn, Tappable } from '../components/Motion';
import { THEME, themedSheet } from '../theme';
import { authFetch } from '../api';

interface Dispute {
  id: string;
  transactionId: string;
  reason: string;
  status: string;
  resolution?: string | null;
  createdAt: string;
}

interface Transaction {
  id: string;
  reference?: string;
  amount: number;
  description: string;
  createdAt: string;
}

interface Props {
  token: string | null;
  apiUrl: string;
  transactions: Transaction[];
  fire: (t: string, b: string, type?: string) => void;
  onBack: () => void;
  /** Open the report sheet with this transaction already chosen ("Report" on a transaction, #144). */
  reportTxId?: string;
}

export function ScreenDisputes({ token, apiUrl, transactions, fire, onBack, reportTxId }: Props) {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [reportOpen, setReportOpen] = useState(!!reportTxId);
  const [selectedTxId, setSelectedTxId] = useState(reportTxId ?? '');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);

  // Loading / error state so the empty state never stands in for "still loading" or "offline" (#145).
  const [status, setStatus] = useState<LoadStatus>('loading');

  const fetchDisputes = useCallback(async () => {
    if (!token || token === 'mock-token') { setStatus('ready'); return; }
    setStatus(st => (st === 'error' ? 'loading' : st));
    try {
      const res = await authFetch(`${apiUrl}/api/disputes`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { setDisputes(await res.json()); setStatus('ready'); } else setStatus('error');
    } catch { setStatus('error'); }
  }, [token, apiUrl]);

  useEffect(() => { fetchDisputes(); }, [fetchDisputes]);

  const submit = async () => {
    if (!selectedTxId || !reason) return;
    setLoading(true);
    try {
      const res = await authFetch(`${apiUrl}/api/disputes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ transactionId: selectedTxId, reason }),
      });
      if (res.ok) {
        fire('Dispute filed', 'Your dispute has been submitted for review.', 'success');
        setReportOpen(false);
        setSelectedTxId(''); setReason('');
        fetchDisputes();
      } else {
        const err = await res.json();
        fire('Error', err.error || 'Failed to file dispute.', 'error');
      }
    } catch { fire('Error', 'Failed to file dispute.', 'error'); }
    setLoading(false);
  };

  const statusColor = (s: string) => {
    if (s === 'resolved') return THEME.colors.pos;
    if (s === 'investigating') return THEME.colors.accent;
    if (s === 'rejected') return THEME.colors.neg;
    return THEME.colors.text2;
  };

  // The reported transaction always stays in the list, even if it is older than the last 20.
  const reported = reportTxId ? transactions.find(t => t.id === reportTxId) : undefined;
  const recentTxs = reported
    ? [reported, ...transactions.filter(t => t.id !== reported.id).slice(0, 19)]
    : transactions.slice(0, 20);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <FadeSlideIn delay={0}>
        <ScreenHeader title="Disputes" onBack={onBack} right={<HeaderAction icon="plus" label="Report a dispute" onPress={() => setReportOpen(true)} />} />
      </FadeSlideIn>

      {disputes.length === 0 && status !== 'ready' ? (
        <ListStatus status={status} onRetry={fetchDisputes} />
      ) : disputes.length === 0 ? (
        <FadeSlideIn delay={80}>
          <EmptyState
            icon="shield"
            title="No disputes"
            body="Something wrong with a payment? Report it and we will look into it."
            actionLabel="Report a transaction"
            onAction={() => setReportOpen(true)}
          />
        </FadeSlideIn>
      ) : (
        disputes.map((d, i) => (
          <FadeSlideIn key={d.id} delay={i * 60}>
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle} numberOfLines={2}>{d.reason}</Text>
                <Text style={styles.cardSub}>Transaction: {d.transactionId.slice(0, 8)}...</Text>
                <Text style={[styles.cardStatus, { color: statusColor(d.status) }]}>{d.status.toUpperCase()}</Text>
                {d.resolution && <Text style={styles.cardSub}>Resolution: {d.resolution}</Text>}
              </View>
              <Text style={styles.cardDate}>{new Date(d.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</Text>
            </View>
          </FadeSlideIn>
        ))
      )}

      <MobileSheet open={reportOpen} onClose={() => setReportOpen(false)} title="Report Transaction">
        <View style={{ gap: 12, paddingVertical: 4 }}>
          <Text style={{ color: THEME.colors.text2, fontSize: 13 }}>Select transaction</Text>
          <ScrollView style={{ maxHeight: 200 }}>
            {recentTxs.map(tx => (
              <Tappable
                key={tx.id}
                style={[styles.txItem, selectedTxId === tx.id && { borderColor: THEME.colors.accent, borderWidth: 2 }]}
                onPress={() => setSelectedTxId(tx.id)}
              >
                <Text style={styles.txDesc} numberOfLines={1}>{tx.description}</Text>
                <Text style={styles.txAmt}>{money(tx.amount)}</Text>
              </Tappable>
            ))}
          </ScrollView>
          <TextInput
            style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
            placeholder="Reason for dispute"
            placeholderTextColor={THEME.colors.text3}
            value={reason}
            onChangeText={setReason}
            multiline
          />
          <Tappable style={[styles.ctaBtn, { marginTop: 8 }]} onPress={submit} disabled={loading}>
            <Text style={styles.ctaBtnText}>{loading ? 'Submitting...' : 'File Dispute'}</Text>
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
  cardTitle: { color: THEME.colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  cardSub: { color: THEME.colors.text2, fontSize: 12, marginTop: 3, letterSpacing: 0.1 },
  cardStatus: { fontSize: 10, fontWeight: '800', marginTop: 6, letterSpacing: 1 },
  cardDate: { color: THEME.colors.text3, fontSize: 12, letterSpacing: 0.2, marginLeft: 12 },
  input: { backgroundColor: THEME.colors.surface, color: THEME.colors.text, borderRadius: THEME.radius.regular, borderWidth: 1, borderColor: THEME.colors.line, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15 },
  txItem: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.regular, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: THEME.colors.line },
  txDesc: { color: THEME.colors.text, fontSize: 13, flex: 1, letterSpacing: -0.1 },
  txAmt: { color: THEME.colors.text2, fontSize: 13, fontWeight: '700' },
}));
