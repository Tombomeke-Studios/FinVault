import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { money } from './UI';
import { useReducedMotion } from './Motion';
import { haptic } from '../haptics';
import { indexAt, pathLength, plot, smoothPath, type BalancePoint } from '../lib/chart';
import { THEME, themedSheet } from '../theme';

/** Animated charts (#154). SVG properties can't run on the native driver, so
 *  each animation is one short pass and then stops. */
const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

// Drawn in from 0 to 1 whenever `key` changes.
function useDraw(key: string, duration = 700): Animated.Value {
  const p = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) { p.setValue(1); return; }
    p.setValue(0);
    const a = Animated.timing(p, { toValue: 1, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [key, reduced]);
  return p;
}

const dayLabel = (at: number) => new Date(at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Balance over time. Draws itself in, and shows the value on any day while a
 * finger rests on it; a vertical drag still scrolls the page.
 */
export function BalanceChart({ points, height = 120, color, currency = 'EUR' }: {
  points: BalancePoint[];
  height?: number;
  color?: string;
  currency?: string;
}) {
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const line = color ?? THEME.colors.accent;
  const values = points.map(p => p.value);
  const sig = values.join();
  const xy = useMemo(() => plot(values, w, height, 10), [sig, w, height]);
  const d = useMemo(() => smoothPath(xy), [xy]);
  const len = useMemo(() => pathLength(xy), [xy]);
  const draw = useDraw(`${w > 0}|${sig}`);

  const live = useRef({ w, n: points.length, at });
  live.current = { w, n: points.length, at };
  const pick = (x: number) => {
    const i = indexAt(x, live.current.w, live.current.n);
    if (i !== live.current.at) { haptic.select(); setAt(i); }
  };
  const pan = useMemo(() => {
    let x0 = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // The page may take over a vertical drag, never a horizontal one.
      onPanResponderTerminationRequest: (_, g) => Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: e => { x0 = e.nativeEvent.locationX; pick(x0); },
      onPanResponderMove: (_, g) => pick(x0 + g.dx),
      onPanResponderRelease: () => setAt(null),
      onPanResponderTerminate: () => setAt(null),
    });
  }, []);

  if (points.length < 2) return null;
  const sel = at !== null && xy[at] ? { p: xy[at], v: points[at] } : null;
  const last = xy[xy.length - 1];
  const first = points[0], end = points[points.length - 1];
  const TIP = 132;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Balance from ${dayLabel(first.at)}, ${money(first.value, currency)}, to today, ${money(end.value, currency)}`}
    >
      <View style={{ height }} onLayout={e => setW(e.nativeEvent.layout.width)} {...pan.panHandlers}>
        {w > 0 && (
          <Svg width={w} height={height} pointerEvents="none">
            <Defs>
              <LinearGradient id="fvBalanceFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={line} stopOpacity={0.28} />
                <Stop offset="1" stopColor={line} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <APath d={`${d} L ${w} ${height} L 0 ${height} Z`} fill="url(#fvBalanceFill)" opacity={draw as any} />
            <APath
              d={d} fill="none" stroke={line} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray={`${len} ${len}`}
              strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [len, 0] }) as any}
            />
            {sel
              ? <Path d={`M ${sel.p.x} 0 V ${height}`} stroke={THEME.colors.text3} strokeWidth={1} strokeDasharray="3 4" />
              : null}
            <Circle
              cx={Math.min(w - 6, Math.max(6, (sel?.p ?? last).x))} cy={(sel?.p ?? last).y} r={5}
              fill={line} stroke={THEME.colors.bg} strokeWidth={2}
            />
          </Svg>
        )}
        {sel && (
          <View pointerEvents="none" style={[styles.tip, { width: TIP, left: Math.min(w - TIP, Math.max(0, sel.p.x - TIP / 2)), top: sel.p.y > 64 ? 0 : height - 46 }]}>
            <Text style={styles.tipValue} numberOfLines={1}>{money(sel.v.value, currency)}</Text>
            <Text style={styles.tipDate}>{dayLabel(sel.v.at)}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** Progress ring that fills to its value. */
export function Ring({ pct, size = 52, thickness = 6, color = THEME.colors.accent, children }: {
  pct: number; size?: number; thickness?: number; color?: string; children?: React.ReactNode;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const to = Math.min(100, Math.max(0, pct));
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(to); return; }
    Animated.timing(v, { toValue: to, duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [to, reduced]);
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(to) }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={THEME.colors.line} strokeWidth={thickness} fill="none" />
        {/* A round cap would leave a dot at 0%. */}
        {to > 0 && (
          <ACircle
            cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={thickness} fill="none" strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={v.interpolate({ inputRange: [0, 100], outputRange: [c, 0] }) as any}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </Svg>
      {children}
    </View>
  );
}

/** Donut that sweeps in clockwise, with a gap between segments. */
export function Donut({ size = 100, thickness = 14, segments, children }: {
  size?: number; thickness?: number; segments: { value: number; color: string }[]; children?: React.ReactNode;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const shown = segments.filter(s => s.value > 0);
  const total = shown.reduce((s, x) => s + x.value, 0);
  const gap = shown.length > 1 ? 2.5 : 0;
  const draw = useDraw(shown.map(s => s.value).join(), 900);
  let start = 0;
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={THEME.colors.line} strokeWidth={total > 0 ? 0 : thickness} fill="none" />
        {shown.map((s, i) => {
          const from = start, share = s.value / total;
          start += share;
          const len = Math.max(1, share * c - gap);
          return (
            <ACircle
              key={i} cx={size / 2} cy={size / 2} r={r} stroke={s.color} strokeWidth={thickness} fill="none"
              strokeDasharray={`${len} ${c}`}
              strokeDashoffset={draw.interpolate({ inputRange: from > 0 ? [0, from, start, 1.001] : [0, start, 1.001], outputRange: from > 0 ? [len, len, 0, 0] : [len, 0, 0] }) as any}
              opacity={draw.interpolate({ inputRange: [0, Math.max(0.001, from), Math.max(0.002, from + 0.001), 1.001], outputRange: [0, 0, 1, 1] }) as any}
              transform={`rotate(${from * 360 - 90} ${size / 2} ${size / 2})`}
            />
          );
        })}
      </Svg>
      <View style={{ alignItems: 'center' }}>{children}</View>
    </View>
  );
}

/** Money in and out per month. Tap a month to read its amounts; the latest is shown first. */
export function CashflowBars({ data, h = 130 }: { data: { m: string; in: number; out: number }[]; h?: number }) {
  const [sel, setSel] = useState(data.length - 1);
  const max = Math.max(1, ...data.flatMap(d => [d.in, d.out]));
  const draw = useDraw(data.map(d => `${d.in},${d.out}`).join('|'), 650);
  const cur = data[sel] ?? data[data.length - 1];
  if (!cur) return null;
  const bar = (v: number, color: string, on: boolean) => (
    <Animated.View style={{
      width: 12, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: color, opacity: on ? 1 : 0.45,
      height: draw.interpolate({ inputRange: [0, 1], outputRange: [2, v > 0 ? Math.max(4, (v / max) * h) : 2] }),
    }} />
  );
  return (
    <View style={{ gap: 16 }}>
      <View style={styles.legend} accessibilityLiveRegion="polite">
        {([['Money in', cur.in, THEME.colors.accent], ['Money out', cur.out, THEME.colors.text3]] as const).map(([k, v, color]) => (
          <View key={k} style={{ flex: 1, gap: 2 }}>
            <View style={styles.legendKey}><View style={[styles.dot, { backgroundColor: color }]} /><Text style={styles.legendText}>{k}</Text></View>
            <Text style={styles.legendValue} numberOfLines={1} adjustsFontSizeToFit>{money(v, 'EUR', { whole: true })}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {data.map((d, i) => (
          <View
            key={d.m} style={styles.month}
            onStartShouldSetResponder={() => true}
            onResponderRelease={() => { if (i !== sel) { haptic.select(); setSel(i); } }}
            accessible accessibilityRole="button" accessibilityState={{ selected: i === sel }}
            onAccessibilityTap={() => setSel(i)}
            accessibilityLabel={`${d.m}: ${money(d.in, 'EUR', { whole: true })} in, ${money(d.out, 'EUR', { whole: true })} out`}
          >
            <View style={{ height: h, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
              {bar(d.in, THEME.colors.accent, i === sel)}
              {bar(d.out, THEME.colors.text3, i === sel)}
            </View>
            <Text style={[styles.monthText, i === sel && { color: THEME.colors.text }]}>{d.m}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  tip: {
    position: 'absolute', paddingVertical: 6, borderRadius: THEME.radius.regular, alignItems: 'center',
    backgroundColor: THEME.colors.surfaceHi,
  },
  tipValue: { fontSize: 14, fontWeight: '700', color: THEME.colors.text, fontVariant: ['tabular-nums'] },
  tipDate: { fontSize: 11, color: THEME.colors.text2, marginTop: 1 },
  legend: { flexDirection: 'row', gap: 12 },
  legendKey: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontSize: 12, color: THEME.colors.text2 },
  legendValue: { fontSize: 20, fontWeight: '700', color: THEME.colors.text, letterSpacing: -0.4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  month: { flex: 1, alignItems: 'center', gap: 8, paddingBottom: 4 },
  monthText: { fontSize: 11, fontWeight: '600', color: THEME.colors.text3 },
}));
