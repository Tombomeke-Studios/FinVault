import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, TextInput, Animated, Pressable } from 'react-native';
import { Icon } from '../components/Icon';
import { BankCard, FlipCard, CARD_SCHEMES } from '../components/BankCard';
import { MobileCardDetail, LimitsSheet, MobileSheet } from '../components/MobileExtras';
import { useReducedMotion, Tappable } from '../components/Motion';
import { haptic } from '../haptics';
import { THEME, themedSheet, tint } from '../theme';
import { money, ScreenHeader, HeaderAction } from '../components/UI';
import { Ring } from '../components/Charts';
import type { AppData } from '../../App';
import { authFetch } from '../api';
import { errorText } from '../lib/apiError';
import { newCardProblem, perksFor, planKey } from '../lib/plans';

/* Animated selection state for the stacked card list. The selected card
   eases up and comes to full size; the others recede (smaller, dimmer). On
   touch the card also gives under the finger, so a tap on a dimmed card is
   felt before it is selected. FlipCard inside keeps its own 3D transform. */
function CardStackItem({ active, onPress, label, children }: {
  active: boolean;
  onPress: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const anim = useRef(new Animated.Value(active ? 1 : 0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) { anim.setValue(active ? 1 : 0); return; }
    // Slightly underdamped: the newly selected card overshoots a hair and settles.
    Animated.spring(anim, { toValue: active ? 1 : 0, tension: 70, friction: 9, useNativeDriver: true }).start();
  }, [active, reduced]);

  const pressTo = (toValue: number) => {
    if (reduced) return;
    Animated.spring(press, { toValue, speed: toValue < 1 ? 50 : 22, bounciness: toValue < 1 ? 0 : 8, useNativeDriver: true }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => pressTo(0.97)}
      onPressOut={() => pressTo(1)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
    >
      <Animated.View style={{
        opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
        transform: [
          { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) },
          { scale: Animated.multiply(anim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }), press) },
        ],
      }}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

interface CardsProps {
  data: AppData;
  fire: (t: string, b: string, type?: string) => void;
  cards: any[];
  setCards: React.Dispatch<React.SetStateAction<any[]>>;
  token?: string | null;
  apiUrl?: string;
  navigate?: (r: string) => void;
}

export function ScreenCards({ data, fire, cards, setCards, token, apiUrl, navigate }: CardsProps) {
  const perks = perksFor(data.user.plan);
  const [selCardIdx, setSelCardIdx] = useState(0);
  // Tapping the selected card flips it to its details (#127); they turn back
  // after 20 s, on switching card, or when the screen goes away.
  const [flippedId, setFlippedId] = useState<string | null>(null);
  useEffect(() => {
    if (!flippedId) return;
    const t = setTimeout(() => setFlippedId(null), 20000);
    return () => clearTimeout(t);
  }, [flippedId]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [newCardOpen, setNewCardOpen] = useState(false);

  // New card forms state
  const [newCardName, setNewCardName] = useState('');
  const [newCardKind, setNewCardKind] = useState<'physical' | 'virtual'>('virtual');
  const [newCardScheme, setNewCardScheme] = useState('violet');

  const activeCard = cards[selCardIdx] || cards[0];

  const toggleFreeze = async (id: string) => {
    if (!token || token === 'mock-token') {
      setCards((prev: any[]) => prev.map((c: any) => {
        if (c.id === id) {
          const frozen = !c.frozen;
          fire(frozen ? 'Card frozen' : 'Card unfrozen', frozen ? 'Payments temporarily locked.' : 'Payments re-enabled.', 'success');
          return { ...c, frozen };
        }
        return c;
      }));
      return;
    }

    try {
      const res = await authFetch(`${apiUrl}/api/cards/${id}/freeze`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ frozen: !activeCard.frozen })
      });
      if (res.ok) {
        const updated = await res.json();
        setCards(prev => prev.map(c => c.id === id ? updated : c));
        fire(updated.frozen ? 'Card frozen' : 'Card unfrozen', updated.frozen ? 'Payments temporarily locked.' : 'Payments re-enabled.', 'success');
      } else {
        fire("Couldn't change the card lock", await errorText(res, 'Please try again.'), 'error');
      }
    } catch (e: any) {
      fire('Error', 'Failed to toggle card lock: ' + e.message, 'error');
    }
  };

  const toggleControl = async (id: string, field: 'contactlessEnabled' | 'foreignEnabled' | 'cashWithdrawalEnabled') => {
    const card = cards.find((c: any) => c.id === id);
    if (!card) return;
    const newVal = !(card as any)[field];
    const label = field === 'contactlessEnabled' ? 'Contactless' : field === 'foreignEnabled' ? 'Foreign payments' : 'ATM withdrawals';

    if (!token || token === 'mock-token') {
      setCards((prev: any[]) => prev.map((c: any) => c.id === id ? { ...c, [field]: newVal } : c));
      fire(newVal ? `${label} enabled` : `${label} disabled`, '', 'success');
      return;
    }
    try {
      const res = await authFetch(`${apiUrl}/api/cards/${id}/controls`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ [field]: newVal })
      });
      if (res.ok) {
        const updated = await res.json();
        setCards(prev => prev.map(c => c.id === id ? updated : c));
        fire(updated[field] ? `${label} enabled` : `${label} disabled`, '', 'success');
      } else {
        fire("Couldn't update the card", await errorText(res, 'Please try again.'), 'error');
      }
    } catch (e: any) {
      fire('Error', `Failed to toggle ${label}: ` + e.message, 'error');
    }
  };

  const handleOrderCard = async () => {
    // Same rule the server applies (#166), so the offline demo can't do more than the real app.
    const problem = newCardProblem({ plan: data.user.plan, cardCount: cards.length, design: newCardScheme });
    if (problem) { fire("Couldn't order the card", problem.error, 'warn'); return; }
    if (!token || token === 'mock-token') {
      const last4 = Math.floor(1000 + Math.random() * 9000).toString();
      const newCard = {
        id: 'card-' + Date.now(),
        name: newCardName,
        kind: newCardKind,
        network: newCardKind === 'physical' ? 'Visa' : 'Mastercard',
        last4,
        number: `4182 ${Math.floor(1000 + Math.random() * 9000)} ${Math.floor(1000 + Math.random() * 9000)} ${last4}`,
        cvv: Math.floor(100 + Math.random() * 900).toString(),
        holder: activeCard?.holder || `${data.user.firstName} ${data.user.lastName}`,
        exp: (() => { const d = new Date(); d.setFullYear(d.getFullYear() + 5); return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`; })(),
        frozen: false,
        scheme: newCardScheme,
        walletId: activeCard?.walletId || data.wallets[0]?.id || 'mock-wallet-eur',
        monthSpend: 0,
        limit: 2000,
      };
      setCards(prev => [...prev, newCard]);
      setNewCardOpen(false);
      setNewCardName('');
      setSelCardIdx(cards.length); // Switch select to the new card
      fire('Success', `Your new ${newCardKind} card (${newCardName}) has been created!`, 'success');
      return;
    }

    try {
      const walletId = data.wallets[0]?.id;
      const res = await authFetch(`${apiUrl}/api/cards`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newCardName,
          kind: newCardKind,
          scheme: newCardScheme,
          walletId,
          limit: 2000,
          holder: `${data.user.firstName} ${data.user.lastName}`
        })
      });
      if (res.ok) {
        const created = await res.json();
        setCards(prev => [...prev, created]);
        setNewCardOpen(false);
        setNewCardName('');
        setSelCardIdx(cards.length);
        fire('Success', `Your new ${created.kind} card (${created.name}) has been ordered!`, 'success');
      } else {
        fire("Couldn't order the card", await errorText(res, 'Please try again.'), 'error');
      }
    } catch (e: any) {
      fire('Error', 'Failed to order card: ' + e.message, 'error');
    }
  };

  // True when the limit was saved; the sheet stays open otherwise (#140).
  const handleSaveLimits = async (newLimit: number): Promise<boolean> => {
    if (!token || token === 'mock-token') {
      setCards(cs => cs.map((c, i) => i === selCardIdx ? { ...c, limit: newLimit } : c));
      fire('Limit saved', `Monthly limit set to ${money(newLimit, 'EUR', { whole: true })}.`, 'success');
      return true;
    }

    try {
      const res = await authFetch(`${apiUrl}/api/cards/${activeCard.id}/limit`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ limit: newLimit })
      });
      if (res.ok) {
        const updated = await res.json();
        setCards(prev => prev.map(c => c.id === activeCard.id ? updated : c));
        fire('Limit saved', `Monthly limit set to ${money(updated.limit, 'EUR', { whole: true })}.`, 'success');
        return true;
      }
      fire("Couldn't save the limit", await errorText(res, 'Please try again.'), 'error');
    } catch {
      fire('Could not reach FinVault', 'Check your connection and try again.', 'error');
    }
    return false;
  };

  if (!activeCard) {
    return (
      <View style={styles.container}>
        <View style={styles.content}>
          <Text style={{ color: THEME.colors.text3, textAlign: 'center', marginTop: 40 }}>No cards available.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Header with New Card button */}
        <ScreenHeader title="Cards" flush right={<HeaderAction icon="plus" label="Order a new card" onPress={() => setNewCardOpen(true)} />} />

        {/* Card visual stack */}
        <View style={styles.cardContainer}>
          {cards.map((c: any, i: number) => (
            <CardStackItem
              key={c.id}
              active={i === selCardIdx}
              onPress={() => {
                haptic.heavy();
                if (i === selCardIdx) setFlippedId(f => (f === c.id ? null : c.id));
                else { setFlippedId(null); setSelCardIdx(i); }
              }}
              label={i === selCardIdx
                ? `${c.name} card ending in ${c.last4}. ${flippedId === c.id ? 'Showing card details, tap to hide' : 'Tap to show card details'}`
                : `${c.name} card ending in ${c.last4}`}
            >
              <FlipCard card={c} flipped={flippedId === c.id} active={i === selCardIdx} />
            </CardStackItem>
          ))}
        </View>

        {/* Spent Progress ring & details indicator */}
        <View style={[styles.cardBg, styles.spendCard]}>
          <View style={styles.ringWrapper}>
            <Ring pct={activeCard.limit > 0 ? Math.min(100, (activeCard.monthSpend / activeCard.limit) * 100) : 0} size={82} thickness={8}>
              <Text style={styles.ringPct}>{activeCard.limit > 0 ? Math.round(Math.min(100, (activeCard.monthSpend / activeCard.limit) * 100)) : 0}%</Text>
            </Ring>
          </View>
          <View style={styles.spendInfo}>
            <Text style={styles.spendEyebrow}>Spent this month</Text>
            <Text style={styles.spendAmt}>{money(activeCard.monthSpend)}</Text>
            <Text style={styles.spendLimit}>of {money(activeCard.limit)} monthly limit</Text>
          </View>
        </View>

        {/* Action Controls */}
        <View style={[styles.cardBg, styles.controlsCard]}>
          <View style={styles.controlRow}>
            <View style={styles.controlLabelCol}>
              <View style={[styles.controlCircle, { backgroundColor: activeCard.frozen ? tint(THEME.colors.neg) : THEME.colors.accentSoft }]}>
                <Icon name="snow" size={16} color={activeCard.frozen ? THEME.colors.neg : THEME.colors.accent} />
              </View>
              <View style={styles.controlTextCol}>
                <Text style={styles.controlTitle}>Freeze Card</Text>
                <Text style={styles.controlDesc}>Temporarily lock this card</Text>
              </View>
            </View>
            <Switch
              value={activeCard.frozen}
              onValueChange={() => { haptic.select(); toggleFreeze(activeCard.id); }}
              trackColor={{ false: THEME.colors.surfaceHi, true: THEME.colors.accent }}
              thumbColor="#fff"
            />
          </View>

          {/* Card control toggles (#14) */}
          {[
            { field: 'contactlessEnabled' as const, icon: 'card', label: 'Contactless', desc: 'Tap-to-pay transactions', hue: THEME.colors.accent },
            { field: 'foreignEnabled' as const, icon: 'globe', label: 'Foreign Payments', desc: 'Transactions abroad', hue: THEME.colors.sky },
            { field: 'cashWithdrawalEnabled' as const, icon: 'dollarSign', label: 'ATM Withdrawals', desc: 'Cash machine access', hue: THEME.colors.warn },
          ].map(ctrl => (
            <View key={ctrl.field} style={styles.controlRow}>
              <View style={styles.controlLabelCol}>
                <View style={[styles.controlCircle, { backgroundColor: tint(ctrl.hue) }]}>
                  <Icon name={ctrl.icon} size={16} color={ctrl.hue} />
                </View>
                <View style={styles.controlTextCol}>
                  <Text style={styles.controlTitle}>{ctrl.label}</Text>
                  <Text style={styles.controlDesc}>{ctrl.desc}</Text>
                </View>
              </View>
              <Switch
                value={(activeCard as any)[ctrl.field] !== false}
                onValueChange={() => { haptic.select(); toggleControl(activeCard.id, ctrl.field); }}
                trackColor={{ false: THEME.colors.surfaceHi, true: THEME.colors.accent }}
                thumbColor="#fff"
              />
            </View>
          ))}

          <Tappable style={styles.controlRow} onPress={() => setDetailsOpen(true)} accessibilityRole="button">
            <View style={styles.controlLabelCol}>
              <View style={[styles.controlCircle, { backgroundColor: tint(THEME.colors.violet) }]}>
                <Icon name="eye" size={16} color={THEME.colors.violet} />
              </View>
              <View style={styles.controlTextCol}>
                <Text style={styles.controlTitle}>View Card Details</Text>
                <Text style={styles.controlDesc}>Reveal card number, CVV, and expiry</Text>
              </View>
            </View>
            <Icon name="chevRight" size={18} color={THEME.colors.text3} />
          </Tappable>

          <Tappable style={[styles.controlRow, { borderBottomWidth: 0 }]} onPress={() => setLimitsOpen(true)} accessibilityRole="button">
            <View style={styles.controlLabelCol}>
              <View style={[styles.controlCircle, { backgroundColor: tint(THEME.colors.sky) }]}>
                <Icon name="settings" size={16} color={THEME.colors.sky} />
              </View>
              <View style={styles.controlTextCol}>
                <Text style={styles.controlTitle}>Monthly limit</Text>
                <Text style={styles.controlDesc}>{money(activeCard.limit, 'EUR', { whole: true })} per month · tap to change</Text>
              </View>
            </View>
            <Icon name="chevRight" size={18} color={THEME.colors.text3} />
          </Tappable>

          {activeCard.walletId && navigate && (
            <Tappable
              style={[styles.controlRow, { borderTopWidth: 1, borderTopColor: THEME.colors.line, borderBottomWidth: 0 }]}
              onPress={() => navigate(`account:${activeCard.walletId}`)}
            >
              <View style={styles.controlLabelCol}>
                <View style={[styles.controlCircle, { backgroundColor: THEME.colors.accentSoft }]}>
                  <Icon name="card" size={16} color={THEME.colors.accent} />
                </View>
                <View style={styles.controlTextCol}>
                  <Text style={styles.controlTitle}>View Linked Account</Text>
                  <Text style={styles.controlDesc}>Balance, activity & add money</Text>
                </View>
              </View>
              <Icon name="chevRight" size={18} color={THEME.colors.text3} />
            </Tappable>
          )}
        </View>
      </ScrollView>

      {/* 3D Flip Card Details overlay sheet */}
      <MobileCardDetail
        card={activeCard}
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        wallets={data.wallets}
        fire={fire}
      />

      {/* Card limits sliding sheet */}
      <LimitsSheet
        maxLimit={perks.maxCardLimit}
        plan={planKey(data.user.plan)}
        card={activeCard}
        open={limitsOpen}
        onClose={() => setLimitsOpen(false)}
        onSaveLimits={handleSaveLimits}
      />

      {/* Order New Card sliding sheet */}
      <MobileSheet open={newCardOpen} onClose={() => setNewCardOpen(false)} title="Order a New Card">
        <View style={styles.sheetForm}>
          <Text style={styles.sheetDesc}>Design your virtual or physical FinVault card instantly.</Text>

          <Text style={styles.label}>Card Nickname</Text>
          <TextInput
            style={styles.field}
            value={newCardName}
            onChangeText={setNewCardName}
            placeholder="e.g. Subscriptions, Groceries"
            placeholderTextColor={THEME.colors.text3}
          />

          <Text style={styles.label}>Card Type</Text>
          <View style={styles.quickChips}>
            {(['physical', 'virtual'] as const).map(k => (
              <Tappable
                key={k}
                style={[styles.typeBtn, newCardKind === k && styles.typeBtnActive]}
                onPress={() => setNewCardKind(k)}
                accessibilityRole="button"
                accessibilityState={{ selected: newCardKind === k }}
              >
                <Icon
                  name={k === 'physical' ? 'card' : 'smartphone'}
                  size={15}
                  color={newCardKind === k ? THEME.colors.accent : THEME.colors.text2}
                />
                <Text style={[styles.typeBtnText, newCardKind === k && styles.typeBtnTextActive]}>
                  {k === 'physical' ? 'Physical' : 'Virtual'}
                </Text>
              </Tappable>
            ))}
          </View>

          <Text style={styles.label}>Card Design & Color</Text>
          <View style={styles.quickChipsGrid}>
            {Object.keys(CARD_SCHEMES).map(sc => {
              const scheme = CARD_SCHEMES[sc];
              const selected = newCardScheme === sc;
              // Metal and gold come with the paid plans (#166); the server checks it too.
              const lockedTo = perks.cardDesigns.includes(sc) ? null : sc === 'gold' ? 'Metal+' : 'Metal';
              return (
                <Tappable
                  key={sc}
                  style={[styles.colorChip, selected && styles.colorChipActive, lockedTo && { opacity: 0.5 }]}
                  onPress={() => (lockedTo ? fire(`Comes with ${lockedTo}`, `The ${sc} design is part of the ${lockedTo} plan.`, 'info') : setNewCardScheme(sc))}
                  accessibilityRole="button"
                  accessibilityLabel={lockedTo ? `${sc} card design, comes with ${lockedTo}` : `${sc} card design`}
                  accessibilityState={{ selected, disabled: !!lockedTo }}
                >
                  <View style={[styles.colorPreview, { backgroundColor: scheme.bg, borderColor: scheme.accent }]}>
                    {selected && <Icon name="check" size={12} color={scheme.accent} />}
                    {lockedTo && <Icon name="lock" size={11} color={scheme.accent} />}
                  </View>
                  <Text style={[styles.colorChipText, selected && styles.colorChipTextActive]}>
                    {sc}
                  </Text>
                </Tappable>
              );
            })}
          </View>

          <Tappable
            style={[styles.submitBtn, !newCardName && { opacity: 0.5 }]}
            onPress={handleOrderCard}
            disabled={!newCardName}
            accessibilityRole="button"
            accessibilityState={{ disabled: !newCardName }}
          >
            <Text style={styles.submitBtnText}>Order Card</Text>
          </Tappable>
        </View>
      </MobileSheet>
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 88,
  },
  cardContainer: {
    gap: 12,
  },
  cardBg: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  spendCard: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ringWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ringPct: {
    fontSize: 14,
    fontWeight: 'bold',
    color: THEME.colors.text,
  },
  spendInfo: {
    flex: 1,
  },
  spendEyebrow: {
    fontSize: 11,
    color: THEME.colors.text3,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  spendAmt: {
    fontSize: 22,
    fontWeight: 'bold',
    color: THEME.colors.text,
    marginTop: 2,
  },
  spendLimit: {
    fontSize: 12,
    color: THEME.colors.text2,
    marginTop: 2,
  },
  controlsCard: {
    padding: 8,
  },
  controlRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.line,
  },
  controlLabelCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginRight: 12,
  },
  controlTextCol: {
    flex: 1,
  },
  controlCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  controlTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: THEME.colors.text,
  },
  controlDesc: {
    fontSize: 12,
    color: THEME.colors.text3,
    marginTop: 2,
  },
  sheetForm: {
    gap: 16,
    paddingVertical: 8,
  },
  sheetDesc: {
    fontSize: 13.5,
    color: THEME.colors.text2,
    lineHeight: 18,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.text2,
    textTransform: 'uppercase',
  },
  field: {
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 12,
    paddingHorizontal: 16,
    color: THEME.colors.text,
    fontSize: 15,
  },
  quickChips: {
    flexDirection: 'row',
    gap: 10,
  },
  quickChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBtnActive: {
    borderColor: THEME.colors.accent,
    backgroundColor: THEME.colors.accentSoft,
  },
  typeBtnText: {
    color: THEME.colors.text2,
    fontSize: 13.5,
    fontWeight: '600',
  },
  typeBtnTextActive: {
    color: THEME.colors.accent,
    fontWeight: 'bold',
  },
  colorChip: {
    flex: 1,
    minWidth: '28%',
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 6,
  },
  colorPreview: {
    width: 34,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorChipActive: {
    borderColor: THEME.colors.accent,
    backgroundColor: THEME.colors.accentSoft,
  },
  colorChipText: {
    color: THEME.colors.text2,
    fontSize: 12.5,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  colorChipTextActive: {
    color: THEME.colors.accent,
    fontWeight: 'bold',
  },
  submitBtn: {
    backgroundColor: THEME.colors.accent,
    borderRadius: THEME.radius.regular,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  submitBtnText: {
    color: THEME.colors.onAccent,
    fontSize: 15,
    fontWeight: 'bold',
  },
}));
