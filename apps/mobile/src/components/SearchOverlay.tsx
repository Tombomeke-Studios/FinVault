import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from './Icon';
import { Avatar, EmptyState, money, walletColor } from './UI';
import { StaggerChildren, Tappable, useListEntrance, useReducedMotion } from './Motion';
import { TxRow } from './TxRow';
import { initialsOf } from '../lib/accounts';
import { allDestinations, type Destination } from '../lib/destinations';
import { searchAll } from '../lib/search';
import { walletLabel } from '../lib/wallets';
import { THEME, themedSheet, tint } from '../theme';
import type { AppData, Beneficiary } from '../../App';

const SUGGESTED = ['transfer:scan', 'budgets', 'fx-exchange', 'security'];

/** Search everything (#153): screens, payments, saved payees and accounts. */
export function SearchOverlay({ open, onClose, navigate, data, payees }: {
  open: boolean;
  onClose: () => void;
  navigate: (route: string) => void;
  data: Pick<AppData, 'transactions' | 'wallets'>;
  payees: Beneficiary[];
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(open);
  const [q, setQ] = useState('');
  const input = useRef<TextInput>(null);
  const p = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) {
      setQ('');
      setVisible(true);
      if (reduced) p.setValue(1);
      else Animated.timing(p, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else if (visible) {
      if (reduced) { p.setValue(0); setVisible(false); return; }
      Animated.timing(p, { toValue: 0, duration: 150, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => setVisible(false));
    }
  }, [open]);

  const mine = useMemo(() => new Set(data.wallets.map(w => w.id)), [data.wallets]);
  const found = useMemo(() => searchAll(q, {
    transactions: data.transactions,
    payees,
    wallets: data.wallets.map(w => ({ ...w, label: walletLabel(w) })),
  }), [q, data.transactions, data.wallets, payees]);
  const empty = !found.places.length && !found.payments.length && !found.payees.length && !found.accounts.length;
  const go = (route: string) => { onClose(); navigate(route); };

  const place = (d: Destination) => (
    <Tappable key={d.route} style={styles.row} onPress={() => go(d.route)} accessibilityRole="button" accessibilityLabel={`${d.label}. ${d.hint}`}>
      <View style={[styles.icon, { backgroundColor: tint(THEME.colors[d.hue], 0.14) }]}><Icon name={d.icon} size={18} color={THEME.colors[d.hue]} /></View>
      <View style={styles.meta}>
        <Text style={styles.label}>{d.label}</Text>
        <Text style={styles.hint}>{d.hint}</Text>
      </View>
      <Icon name="chevRight" size={16} color={THEME.colors.text3} />
    </Tappable>
  );

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} onShow={() => input.current?.focus()} statusBarTranslucent>
      <Animated.View style={[styles.screen, { paddingTop: insets.top, opacity: p, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }] }]}>
        <View style={styles.bar}>
          <View style={styles.field}>
            <Icon name="search" size={16} color={THEME.colors.text3} />
            <TextInput
              ref={input}
              style={styles.input}
              value={q}
              onChangeText={setQ}
              placeholder="Payments, people, screens…"
              placeholderTextColor={THEME.colors.text3}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Search"
            />
            {q !== '' && (
              <Tappable onPress={() => setQ('')} hitSlop={14} accessibilityRole="button" accessibilityLabel="Clear search">
                <Icon name="x" size={16} color={THEME.colors.text3} />
              </Tappable>
            )}
          </View>
          <Tappable onPress={onClose} style={styles.cancel} accessibilityRole="button"><Text style={styles.cancelText}>Cancel</Text></Tappable>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 22 }}>
            {!q.trim() ? (
              <Section title="Suggested"><Entrance>{SUGGESTED.map(r => allDestinations().find(d => d.route === r)!).map(place)}</Entrance></Section>
            ) : empty ? (
              <EmptyState icon="search" title={`Nothing found for “${q.trim()}”`} body="Try a name, an amount like 12,50 or part of an IBAN." framed={false} />
            ) : (
              <>
                {found.places.length > 0 && <Section title="Go to">{found.places.map(place)}</Section>}
                {found.payees.length > 0 && (
                  <Section title="People">
                    {found.payees.map(b => (
                      <Tappable key={b.id} style={styles.row} onPress={() => go(`transfer:to=${b.id}`)} accessibilityRole="button" accessibilityLabel={`Send money to ${b.name}`}>
                        <Avatar initials={initialsOf(b.name, b.email || b.iban || '')} size={40} />
                        <View style={styles.meta}>
                          <Text style={styles.label} numberOfLines={1}>{b.name}</Text>
                          <Text style={styles.hint} numberOfLines={1}>{b.email || b.iban}</Text>
                        </View>
                        <Icon name="send" size={16} color={THEME.colors.accent} />
                      </Tappable>
                    ))}
                  </Section>
                )}
                {found.accounts.length > 0 && (
                  <Section title="Accounts">
                    {found.accounts.map(w => (
                      <Tappable key={w.id} style={styles.row} onPress={() => go(`account:${w.id}`)} accessibilityRole="button" accessibilityLabel={`${w.label}, ${money(w.balance, w.currency)}`}>
                        <View style={[styles.icon, { backgroundColor: tint(walletColor(w.type), 0.14) }]}><Icon name="card" size={18} color={walletColor(w.type)} /></View>
                        <View style={styles.meta}><Text style={styles.label}>{w.label}</Text></View>
                        <Text style={styles.amount}>{money(w.balance, w.currency)}</Text>
                      </Tappable>
                    ))}
                  </Section>
                )}
                {found.payments.length > 0 && (
                  <Section title="Payments">
                    {found.payments.map(t => <TxRow key={t.id} tx={t} mine={mine} first onPress={() => go(`tx:${t.id}`)} />)}
                  </Section>
                )}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}

/** Rows rise in one after another when search opens; results while typing appear at once. */
function Entrance({ children }: { children: React.ReactNode }) {
  return <StaggerChildren openedAt={useListEntrance()}>{children}</StaggerChildren>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={styles.section} accessibilityRole="header">{title}</Text>
      {children}
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: THEME.colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 60, paddingLeft: 16, paddingRight: 8 },
  field: {
    flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16,
    borderRadius: THEME.radius.pill, backgroundColor: THEME.colors.surface, borderWidth: 1, borderColor: THEME.colors.accentLine,
  },
  input: { flex: 1, minWidth: 0, fontSize: 15, color: THEME.colors.text, paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null) },
  cancel: { height: 48, paddingHorizontal: 10, justifyContent: 'center' },
  cancelText: { fontSize: 15, fontWeight: '600', color: THEME.colors.accent },
  section: { ...THEME.type.caption, fontWeight: '700', color: THEME.colors.text3, marginTop: 8, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  meta: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontSize: 15, fontWeight: '600', color: THEME.colors.text, letterSpacing: -0.2 },
  hint: { fontSize: 12, color: THEME.colors.text3 },
  amount: { fontSize: 15, fontWeight: '700', color: THEME.colors.text },
}));
