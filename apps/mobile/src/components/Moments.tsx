import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon } from './Icon';
import { useReducedMotion } from './Motion';
import { THEME, themedSheet } from '../theme';

/**
 * Small one-off animations for moments that mean something (#162): the app
 * opening, money arriving, an alert, a mistake. Shared, everyday motion (press,
 * entrance, lists) lives in Motion.tsx. All of these stand still under reduced motion.
 */

/** The launch screen: the logo breathes while the session is restored, then
 *  flies towards you and opens onto the app. Sits on top of the app. */
export function LaunchSplash({ done }: { done: boolean }) {
  const [gone, setGone] = useState(done);
  const breathe = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (gone || reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [gone, reduced]);

  useEffect(() => {
    if (!done || gone) return;
    const anim = Animated.timing(exit, { toValue: 1, duration: reduced ? 150 : 460, easing: Easing.in(Easing.cubic), useNativeDriver: true });
    anim.start(({ finished }) => { if (finished) setGone(true); });
    return () => anim.stop();
  }, [done, reduced]);

  if (gone) return null;
  const at = (values: number[]) => exit.interpolate({ inputRange: [0, 0.3, 1], outputRange: values });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.splash, { opacity: exit.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 1, 0] }) }]}
      pointerEvents={done ? 'none' : 'auto'} accessibilityElementsHidden={done} importantForAccessibility={done ? 'no-hide-descendants' : 'auto'}>
      <Animated.View style={[styles.logo, !reduced && { transform: [
        { scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) },
        { scale: at([1, 0.84, 9]) },
      ] }]}>
        <Icon name="shield" size={26} color={THEME.colors.onAccent} />
      </Animated.View>
      <Animated.Text style={[styles.name, { opacity: at([1, 0, 0]) }]}>FinVault</Animated.Text>
    </Animated.View>
  );
}

/** Shakes its content once, whenever `on` changes to something truthy. */
export function Shake({ on, style, children }: { on: unknown; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!on || reduced) return;
    x.setValue(0);
    const anim = Animated.timing(x, { toValue: 1, duration: 420, easing: Easing.linear, useNativeDriver: true });
    anim.start();
    return () => { anim.stop(); x.setValue(0); };
  }, [on, reduced]);
  return (
    <Animated.View style={[style, { transform: [{ translateX: x.interpolate({ inputRange: [0, 0.15, 0.35, 0.55, 0.75, 1], outputRange: [0, -9, 8, -6, 4, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** A bell that swings when there is more unread than before. */
export function RingBell({ count, children }: { count: number; children: React.ReactNode }) {
  const r = useRef(new Animated.Value(0)).current;
  const was = useRef(count);
  const reduced = useReducedMotion();
  useEffect(() => {
    const more = count > was.current;
    was.current = count;
    if (!more || reduced) return;
    r.setValue(0);
    const anim = Animated.timing(r, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => { anim.stop(); r.setValue(0); };
  }, [count, reduced]);
  return (
    <Animated.View style={{ transform: [{ rotate: r.interpolate({ inputRange: [0, 0.12, 0.3, 0.48, 0.66, 0.84, 1], outputRange: ['0deg', '20deg', '-17deg', '12deg', '-8deg', '4deg', '0deg'] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** Tells which rows are new since the list first had content, so only those arrive. */
export function useArrivals(ids: string[]): (id: string) => boolean {
  const seen = useRef<Set<string> | null>(null);
  if (!seen.current && ids.length) seen.current = new Set(ids);
  const known = seen.current;
  const fresh = new Set(known ? ids.filter(id => !known.has(id)) : []);
  useEffect(() => { ids.forEach(id => seen.current?.add(id)); }, [ids.join()]);
  return id => fresh.has(id);
}

/** A payment that just came in: the row drops into the list and glows for a moment. */
export function ArriveRow({ arriving, children }: { arriving: boolean; children: React.ReactNode }) {
  const [active] = useState(arriving); // decided at mount, like StaggerIn
  const p = useRef(new Animated.Value(active ? 0 : 1)).current;
  const glow = useRef(new Animated.Value(active ? 1 : 0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!active) return;
    if (reduced) { p.setValue(1); glow.setValue(0); return; }
    const anim = Animated.parallel([
      Animated.spring(p, { toValue: 1, tension: 70, friction: 9, delay: 200, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 1100, delay: 900, useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [reduced]);
  if (!active) return <>{children}</>;
  return (
    <Animated.View style={{ opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [
      { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-26, 0] }) },
      { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
    ] }}>
      <Animated.View pointerEvents="none" style={[styles.glow, { opacity: glow }]} />
      {children}
    </Animated.View>
  );
}

/** The highlight of a segmented control, gliding to the chosen of `count`
 *  equally wide segments. Put it first inside the row that holds them. */
export function SlidingPill({ index, count, style }: { index: number; count: number; style?: StyleProp<ViewStyle> }) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(index)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) { x.setValue(index); return; }
    Animated.spring(x, { toValue: index, tension: 170, friction: 20, useNativeDriver: true }).start();
  }, [index, reduced]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={e => setW(e.nativeEvent.layout.width)}>
      {w > 0 && <Animated.View style={[{ width: w / count, height: '100%', transform: [{ translateX: Animated.multiply(x, w / count) }] }, style]} />}
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  splash: { alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: THEME.colors.bg },
  logo: { width: 56, height: 56, borderRadius: 16, backgroundColor: THEME.colors.accent, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 20, fontWeight: 'bold', color: THEME.colors.text, letterSpacing: -0.4 },
  glow: { position: 'absolute', top: 2, bottom: 2, left: -8, right: -8, borderRadius: 14, backgroundColor: THEME.colors.accentSoft },
}));
