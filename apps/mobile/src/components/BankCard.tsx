import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Icon } from './Icon';
import { ScaleIn, useReducedMotion } from './Motion';
import { THEME } from '../theme';

interface CardProps {
  card: {
    id: string; name: string; kind: 'physical' | 'virtual'; network: string;
    last4: string; number: string; cvv: string; holder: string; exp: string;
    frozen: boolean; scheme: string; walletId: string;
  };
  revealed?: boolean;
}

const SCHEMES: Record<string, { bg: string; accent: string; glow: string }> = {
  metal:  { bg: '#1a1040', accent: '#a78bfa', glow: 'rgba(167,139,250,0.35)' },
  cyan:   { bg: '#0c3650', accent: '#34d399', glow: 'rgba(52,211,153,0.35)' },
  violet: { bg: '#2d1b69', accent: '#c084fc', glow: 'rgba(192,132,252,0.35)' },
  gold:   { bg: '#3a2a08', accent: '#fbbf24', glow: 'rgba(251,191,36,0.35)' },
  accent: { bg: '#0b3328', accent: '#34d399', glow: 'rgba(52,211,153,0.35)' },
};

export const CARD_SCHEMES = SCHEMES;

const FLAKES = [{ top: '14%', left: '44%', size: 58 }, { top: '50%', left: '66%', size: 88 }, { top: '58%', left: '30%', size: 38 }] as const;

/** Ice (#162): frost spreads over the card from its corner while flakes turn and settle; thawing runs it back. */
function Frost({ on }: { on: boolean }) {
  const p = useRef(new Animated.Value(on ? 1 : 0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    const anim = Animated.timing(p, { toValue: on ? 1 : 0, duration: reduced ? 120 : on ? 750 : 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [on, reduced]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.ice, reduced ? { opacity: p } : { transform: [{ scale: p }] }]} />
      {FLAKES.map((f, i) => {
        const own = p.interpolate({ inputRange: [0, 0.3 + i * 0.12, 1], outputRange: [0, 0, 1] });
        return (
          <Animated.View key={f.left} style={{ position: 'absolute', top: f.top, left: f.left, opacity: Animated.multiply(own, 0.3), transform: [{ scale: own }, { rotate: p.interpolate({ inputRange: [0, 1], outputRange: [i % 2 ? '120deg' : '-120deg', '0deg'] }) }] }}>
            <Icon name="snow" size={f.size} color="#e0f2fe" />
          </Animated.View>
        );
      })}
    </View>
  );
}

/** A band of light that crosses the card when it is picked. */
function Shine({ on }: { on: boolean }) {
  const { width } = useWindowDimensions();
  const p = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!on || reduced) return;
    p.setValue(0);
    const anim = Animated.timing(p, { toValue: 1, duration: 900, delay: 160, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => { anim.stop(); p.setValue(0); };
  }, [on, reduced]);
  return <Animated.View pointerEvents="none" style={[styles.shine, { transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-160, width + 60] }) }, { rotate: '18deg' }] }]} />;
}

export function BankCard({ card, revealed = false, active = false }: CardProps & { active?: boolean }) {
  const sc = SCHEMES[card.scheme] || SCHEMES.metal;

  return (
    <View style={[styles.card, { backgroundColor: sc.bg, shadowColor: sc.glow }]}>
      {/* Decorative circle top-right */}
      <View style={[styles.circleTop, { borderColor: `${sc.accent}30` }]} />
      {/* Sheen overlay */}
      <View style={styles.sheen} />
      <Frost on={card.frozen} />
      <Shine on={active} />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.issuerLabel}>FinVault</Text>
          <Text style={styles.cardName}>{card.name}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {card.frozen && (
            <ScaleIn style={styles.frozenBadge}>
              <Text style={styles.frozenText}>FROZEN</Text>
            </ScaleIn>
          )}
          <Text style={[styles.network, { color: sc.accent }]}>{card.network}</Text>
        </View>
      </View>

      {/* Chip */}
      <View style={styles.chipOuter}>
        <View style={styles.chipInner} />
      </View>

      {/* Card number */}
      <Text style={styles.cardNumber}>
        {revealed ? card.number : `•••• •••• •••• ${card.last4}`}
      </Text>

      {/* Footer */}
      <View style={styles.footer}>
        <View>
          <Text style={styles.fieldLabel}>CARD HOLDER</Text>
          <Text style={styles.fieldValue}>{card.holder}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.fieldLabel}>EXPIRES</Text>
          <Text style={styles.fieldValue}>{card.exp}</Text>
        </View>
      </View>
    </View>
  );
}

// Back of the card: stripe, number, expiry, CVV (#127).
export function BankCardBack({ card }: CardProps) {
  const sc = SCHEMES[card.scheme] || SCHEMES.metal;
  const grouped = card.number.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
  return (
    <View style={[styles.card, styles.back, { backgroundColor: sc.bg, shadowColor: sc.glow }]}>
      <View style={styles.stripe} />
      <View style={styles.backBody}>
        <Text style={styles.fieldLabel}>CARD NUMBER</Text>
        <Text style={styles.backNumber} selectable>{grouped}</Text>
        <View style={styles.backRow}>
          <View>
            <Text style={styles.fieldLabel}>EXPIRES</Text>
            <Text style={styles.fieldValue}>{card.exp}</Text>
          </View>
          <View>
            <Text style={styles.fieldLabel}>CVV</Text>
            <View style={styles.cvvBox}><Text style={[styles.cvvText, { color: sc.bg }]}>{card.cvv}</Text></View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.fieldLabel}>HOLDER</Text>
            <Text style={styles.fieldValue} numberOfLines={1}>{card.holder}</Text>
          </View>
        </View>
        <Text style={styles.backHint}>Tap to hide</Text>
      </View>
    </View>
  );
}

/**
 * A card that flips in 3D between front and back (#127), Revolut-style.
 * Both faces are stacked; each rotates half a turn on the Y axis with
 * perspective and hides its back face. Under reduced motion it crossfades.
 */
export function FlipCard({ card, flipped, active }: CardProps & { flipped: boolean; active?: boolean }) {
  const p = useRef(new Animated.Value(flipped ? 1 : 0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      Animated.timing(p, { toValue: flipped ? 1 : 0, duration: 160, useNativeDriver: true }).start();
      return;
    }
    Animated.spring(p, { toValue: flipped ? 1 : 0, tension: 55, friction: 9, useNativeDriver: true }).start();
  }, [flipped, reduced]);

  // Lift the card a little mid-flip, so it reads as picked up and turned.
  const lift = p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.04, 1] });
  const frontStyle = reduced
    ? { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : { transform: [{ perspective: 1200 }, { rotateY: p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }, { scale: lift }] };
  const backStyle = reduced
    ? { opacity: p }
    : { transform: [{ perspective: 1200 }, { rotateY: p.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) }, { scale: lift }] };

  return (
    <View>
      <Animated.View style={[styles.face, frontStyle]} pointerEvents={flipped ? 'none' : 'auto'}
        accessibilityElementsHidden={flipped} importantForAccessibility={flipped ? 'no-hide-descendants' : 'auto'}>
        <BankCard card={card} active={active} />
      </Animated.View>
      <Animated.View style={[styles.face, styles.faceBack, backStyle]} pointerEvents={flipped ? 'auto' : 'none'}
        accessibilityElementsHidden={!flipped} importantForAccessibility={flipped ? 'auto' : 'no-hide-descendants'}>
        <BankCardBack card={card} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // A circle centred on the top-right corner, wide enough to cover the card.
  ice: { position: 'absolute', left: '-25%', width: '250%', marginTop: '-125%', aspectRatio: 1, borderRadius: 9999, backgroundColor: 'rgba(186,230,253,0.26)' },
  shine: { position: 'absolute', top: -60, bottom: -60, left: 0, width: 64, backgroundColor: 'rgba(255,255,255,0.13)' },
  face: { backfaceVisibility: 'hidden' },
  faceBack: { position: 'absolute', top: 0, left: 0, right: 0 },
  back: { padding: 0, justifyContent: 'flex-start' },
  stripe: { height: 40, backgroundColor: 'rgba(0,0,0,0.55)', marginTop: 22 },
  backBody: { flex: 1, paddingHorizontal: 22, paddingTop: 14, paddingBottom: 14, justifyContent: 'space-between' },
  backNumber: { color: '#fff', fontSize: 19, fontWeight: '700', letterSpacing: 1.5, fontVariant: ['tabular-nums'] },
  backRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 },
  cvvBox: { backgroundColor: '#f5f5f0', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2, marginTop: 2 },
  cvvText: { fontSize: 14, fontWeight: '800', fontStyle: 'italic', letterSpacing: 1 },
  backHint: { color: 'rgba(255,255,255,0.5)', fontSize: 11, textAlign: 'center' },
  card: {
    width: '100%',
    aspectRatio: 1.586,
    borderRadius: 20,
    padding: 22,
    justifyContent: 'space-between',
    position: 'relative',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 1,
    shadowRadius: 28,
    elevation: 16,
  },
  circleTop: {
    position: 'absolute',
    top: -60,
    right: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  sheen: {
    position: 'absolute',
    top: -30,
    left: -20,
    right: '30%',
    height: 120,
    backgroundColor: 'rgba(255,255,255,0.06)',
    transform: [{ rotate: '-20deg' }],
    borderRadius: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  issuerLabel: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  cardName: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  network: {
    fontSize: 16,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: -0.5,
  },
  frozenBadge: {
    backgroundColor: 'rgba(248,113,113,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.4)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  frozenText: {
    color: '#fca5a5',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  chipOuter: {
    width: 38,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#f59e0b',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 4,
  },
  chipInner: {
    width: 24,
    height: 18,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
    backgroundColor: 'rgba(254,243,199,0.6)',
  },
  cardNumber: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  fieldLabel: {
    color: 'rgba(255,255,255,0.38)',
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  fieldValue: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
