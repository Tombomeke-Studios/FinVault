import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { money, ScreenHeader, HeaderAction, EmptyState, ListStatus, type LoadStatus } from '../components/UI';
import { MobileSheet } from '../components/MobileExtras';
import { FadeSlideIn, AnimatedProgressBar, Tappable } from '../components/Motion';
import { sanitizeAmountInput } from '../lib/validate';
import { THEME, themedSheet } from '../theme';
import { authFetch } from '../api';
import { errorText } from '../lib/apiError';

interface Budget {
  id: string;
  category: string;
  monthlyLimit: number;
  currentSpend: number;
  alertThreshold: number;
  month: string;
}

interface Props {
  onBack: () => void;
  token: string | null;
  apiUrl: string;
  fire: (t: string, b: string, type?: string) => void;
}

const CATEGORIES = ['Groceries', 'Dining', 'Transport', 'Shopping', 'Entertainment', 'Bills', 'Health', 'Other'];

export function ScreenBudgets({ token, apiUrl, fire, onBack }: Props) {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState('Groceries');
  const [limit, setLimit] = useState('');
  const [loading, setLoading] = useState(false);

  const currentMonth = new Date().toISOString().slice(0, 7);

  // Loading / error state so the empty state never stands in for "still loading" or "offline" (#145).
  const [status, setStatus] = useState<LoadStatus>('loading');

  const fetchBudgets = useCallback(async () => {
    if (!token || token === 'mock-token') { setStatus('ready'); return; }
    setStatus(st => (st === 'error' ? 'loading' : st));
    try {
      const res = await authFetch(`${apiUrl}/api/budgets?month=${currentMonth}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { setBudgets(await res.json()); setStatus('ready'); } else setStatus('error');
    } catch { setStatus('error'); }
  }, [token, apiUrl, currentMonth]);

  useEffect(() => { fetchBudgets(); }, [fetchBudgets]);

  const create = async () => {
    const val = parseFloat(limit);
    if (!val || val <= 0) return;
    setLoading(true);
    try {
      const res = await authFetch(`${apiUrl}/api/budgets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ category, monthlyLimit: val, month: currentMonth }),
      });
      if (res.ok) {
        fire('Budget set', `${category} budget: ${money(val)} / month.`, 'success');
        setCreateOpen(false);
        setLimit('');
        fetchBudgets();
      } else {
        fire("Couldn't set the budget", await errorText(res, 'Please try again.'), 'error');
      }
    } catch { fire('Error', 'Failed to create budget.', 'error'); }
    setLoading(false);
  };

  const remove = async (id: string) => {
    try {
      const res = await authFetch(`${apiUrl}/api/budgets/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        fire('Removed', 'Budget removed.', 'success');
        fetchBudgets();
      } else {
        fire("Couldn't remove the budget", await errorText(res, 'Please try again.'), 'error');
      }
    } catch { fire('Error', 'Failed to remove.', 'error'); }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <FadeSlideIn delay={0}>
        <ScreenHeader
          title="Budgets"
          subtitle={new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          onBack={onBack}
          right={<HeaderAction icon="plus" label="Create budget" onPress={() => setCreateOpen(true)} />}
        />
      </FadeSlideIn>

      {budgets.length === 0 && status !== 'ready' ? (
        <ListStatus status={status} onRetry={fetchBudgets} />
      ) : budgets.length === 0 ? (
        <FadeSlideIn delay={80}>
          <EmptyState
            icon="chart"
            title="No budgets this month"
            body="Set a monthly limit per category and see at a glance how much is left."
            actionLabel="Set a budget"
            onAction={() => setCreateOpen(true)}
          />
        </FadeSlideIn>
      ) : (
        budgets.map((b, i) => {
          const pct = b.monthlyLimit > 0 ? Math.min(b.currentSpend / b.monthlyLimit, 1) : 0;
          const over = b.currentSpend > b.monthlyLimit;
          return (
            <FadeSlideIn key={b.id} delay={i * 60}>
              <View style={styles.card}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={styles.cardTitle}>{b.category}</Text>
                  <Tappable onPress={() => remove(b.id)} hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }} accessibilityRole="button" accessibilityLabel={`Delete ${b.category} budget`}>
                    <Icon name="trash" size={16} color={THEME.colors.text3} />
                  </Tappable>
                </View>
                <AnimatedProgressBar pct={pct * 100} color={over ? THEME.colors.neg : pct >= (b.alertThreshold ?? 0.8) ? THEME.colors.warn : THEME.colors.accent} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <Text style={[styles.cardSub, over && { color: THEME.colors.neg }]}>{money(b.currentSpend)} spent</Text>
                  <Text style={styles.cardSub}>{money(b.monthlyLimit)} limit</Text>
                </View>
              </View>
            </FadeSlideIn>
          );
        })
      )}

      <MobileSheet open={createOpen} onClose={() => setCreateOpen(false)} title="Set Budget">
        <View style={{ gap: 12, paddingVertical: 4 }}>
          <Text style={{ color: THEME.colors.text2, fontSize: 13 }}>Category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CATEGORIES.map(c => (
              <Tappable key={c} style={[styles.catChip, category === c && { backgroundColor: THEME.colors.accent }]} onPress={() => setCategory(c)} accessibilityRole="radio" accessibilityState={{ selected: category === c }}>
                <Text style={[styles.catChipText, category === c && { color: THEME.colors.onAccent }]}>{c}</Text>
              </Tappable>
            ))}
          </View>
          <TextInput style={styles.input} placeholder="Monthly limit" placeholderTextColor={THEME.colors.text3} value={limit} onChangeText={v => setLimit(sanitizeAmountInput(v))} keyboardType="decimal-pad" />
          <Tappable style={[styles.ctaBtn, { marginTop: 8 }]} onPress={create} disabled={loading} accessibilityRole="button" accessibilityState={{ disabled: loading, busy: loading }}>
            <Text style={styles.ctaBtnText}>{loading ? 'Saving...' : 'Set Budget'}</Text>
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
  card: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 10, marginHorizontal: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  cardTitle: { color: THEME.colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  cardSub: { color: THEME.colors.text2, fontSize: 12, marginTop: 2 },
  input: { backgroundColor: THEME.colors.surface, color: THEME.colors.text, borderRadius: THEME.radius.regular, borderWidth: 1, borderColor: THEME.colors.line, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15 },
  catChip: { backgroundColor: THEME.colors.surface, paddingVertical: 8, paddingHorizontal: 14, borderRadius: THEME.radius.pill, borderWidth: 1, borderColor: THEME.colors.line },
  catChipText: { color: THEME.colors.text2, fontSize: 13, fontWeight: '600' },
}));
