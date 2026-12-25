import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { PageOpenedAt, useReducedMotion } from './Motion';
import { planTransition, routeDirection } from '../lib/routes';
import { THEME, themedSheet } from '../theme';

/**
 * The app's navigator (#153). It draws the route history from lib/routes.ts:
 *
 * - `history[0]` is a bottom tab. A tab stays mounted once visited, so it keeps
 *   its scroll position and filters; switching glides the new one in.
 * - Every later entry is a page. Opening one slides it in from the right over
 *   the page before it, which drifts left and dims; going back reverses that.
 * - On iOS a drag from the left edge pulls the page away. Android's own back
 *   gesture arrives as a hardware back press instead (App.tsx).
 *
 * Hidden screens do not re-render until they show again.
 */

// Critically damped: quick, and never slides past its resting place.
const SLIDE = { stiffness: 330, damping: 36, mass: 1, overshootClamping: true, restSpeedThreshold: 0.02, restDisplacementThreshold: 0.002, useNativeDriver: true } as const;
const EDGE = 28;
const PARALLAX = 0.25;

const Frozen = React.memo(
  function Frozen({ render }: { visible: boolean; render: () => React.ReactNode }) { return <>{render()}</>; },
  (_prev, next) => !next.visible,
);

function Page({ openedAt, visible, children }: { openedAt: number | null; visible: boolean; children: () => React.ReactNode }) {
  return (
    <PageOpenedAt.Provider value={openedAt}>
      <Frozen visible={visible} render={children} />
    </PageOpenedAt.Provider>
  );
}

interface PageAnim { x: Animated.Value; openedAt: number | null }

export function ScreenStack({ history, onBack, render, header }: {
  history: readonly string[];
  onBack: () => void;
  render: (route: string) => React.ReactNode;
  /** Sits above the tab content and moves with it when a page slides over. */
  header?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();

  // 1 = off screen to the right, 0 = in place. Pages in the history when the
  // stack mounts (the theme changed on Settings) start in place.
  const anims = useRef(new Map<string, PageAnim>()).current;
  const mounted = useRef(false);
  const animOf = (route: string): PageAnim => {
    let a = anims.get(route);
    if (!a) {
      const fresh = mounted.current && !reduced;
      a = { x: new Animated.Value(fresh ? 1 : 0), openedAt: fresh ? Date.now() : null };
      anims.set(route, a);
    }
    return a;
  };

  const [tabs, setTabs] = useState<string[]>([history[0]]);
  const [prev, setPrev] = useState(history);
  const [leaving, setLeaving] = useState<string | null>(null);
  // While true the screen below the top one is drawn too.
  const [moving, setMoving] = useState(false);
  const plan = useRef<{ kind: 'push' | 'pop' | 'switch'; dir: number } | null>(null);
  const tabIn = useRef(new Animated.Value(1)).current;
  const tabDir = useRef(1);
  // Only the latest transition may tidy up; an interrupted one may not.
  const turn = useRef(0);

  if (prev !== history) {
    const kind = planTransition(prev, history);
    setPrev(history);
    if (kind !== 'none') {
      plan.current = { kind, dir: routeDirection(prev[0], history[0]) };
      setLeaving(kind === 'pop' ? prev[prev.length - 1] : null);
      setMoving(kind !== 'switch');
      if (!tabs.includes(history[0])) setTabs([...tabs, history[0]]);
    }
  }

  useEffect(() => { mounted.current = true; }, []);

  const pages = history.slice(1);
  const dropGone = () => { for (const key of [...anims.keys()]) if (!historyRef.current.includes(key)) anims.delete(key); };
  const historyRef = useRef(history);
  historyRef.current = history;

  useLayoutEffect(() => {
    const p = plan.current;
    plan.current = null;
    if (!p) return;
    const mine = ++turn.current;
    const settle = () => { if (mine !== turn.current) return; setMoving(false); setLeaving(null); dropGone(); };
    if (p.kind === 'switch') {
      dropGone();
      if (reduced) { tabIn.setValue(1); return; }
      tabDir.current = p.dir || 1;
      tabIn.setValue(0);
      Animated.spring(tabIn, SLIDE_TO(1)).start();
      return;
    }
    const route = p.kind === 'push' ? history[history.length - 1] : leaving!;
    const to = p.kind === 'push' ? 0 : 1;
    const { x } = animOf(route);
    if (reduced) { x.setValue(to); settle(); return; }
    Animated.spring(x, SLIDE_TO(to)).start(({ finished }) => { if (finished) settle(); });
  }, [history]);

  // Swipe back from the left edge.
  const back = useRef(onBack);
  back.current = onBack;
  const pan = useMemo(() => {
    const top = () => { const h = historyRef.current; return h.length > 1 ? anims.get(h[h.length - 1]) : undefined; };
    const restore = () => {
      const a = top();
      if (a) Animated.spring(a.x, SLIDE_TO(0)).start(({ finished }) => { if (finished) setMoving(false); });
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Platform.OS !== 'android' && historyRef.current.length > 1 && g.x0 > 0 && g.x0 < EDGE && g.dx > 8 && g.dx > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => setMoving(true),
      onPanResponderMove: (_, g) => top()?.x.setValue(Math.min(1, Math.max(0, g.dx / width))),
      onPanResponderRelease: (_, g) => { if (g.dx > width * 0.35 || g.vx > 0.5) back.current(); else restore(); },
      onPanResponderTerminate: restore,
    });
  }, [width]);

  // Bottom to top: the tabs, each page, and the page sliding away.
  const stack = leaving && !pages.includes(leaving) ? [...pages, leaving] : pages;
  const topIndex = stack.length - 1;
  const visibleAt = (i: number) => i === topIndex || (moving && i === topIndex - 1);
  const above = (i: number): Animated.Value | null => (stack[i + 1] ? animOf(stack[i + 1]).x : null);
  const drift = (x: Animated.Value | null) => x ? x.interpolate({ inputRange: [0, 1], outputRange: [-width * PARALLAX, 0] }) : 0;
  const dim = (x: Animated.Value | null) => x ? (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: x.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }) }]} />
  ) : null;

  const rootVisible = visibleAt(-1);
  const rootAbove = above(-1);

  return (
    <View style={styles.fill} {...pan.panHandlers}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift(rootAbove) }] }, !rootVisible && styles.hidden]}
        pointerEvents={pages.length === 0 ? 'auto' : 'none'}
        accessibilityElementsHidden={pages.length > 0}
        importantForAccessibility={pages.length === 0 ? 'auto' : 'no-hide-descendants'}
      >
        {header}
        <View style={styles.fill}>
          {tabs.map(tab => {
            const active = tab === history[0];
            return (
              <Animated.View
                key={tab}
                style={[StyleSheet.absoluteFill, active
                  ? { opacity: tabIn, transform: [{ translateX: tabIn.interpolate({ inputRange: [0, 1], outputRange: [32 * tabDir.current, 0] }) }] }
                  : styles.hidden]}
                accessibilityElementsHidden={!active}
                importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
              >
                <Page openedAt={null} visible={active && rootVisible}>{() => render(tab)}</Page>
              </Animated.View>
            );
          })}
        </View>
        {dim(rootAbove)}
      </Animated.View>

      {stack.map((route, i) => {
        const a = animOf(route);
        const own = a.x.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
        const over = above(i);
        const top = route === history[history.length - 1];
        return (
          <Animated.View
            key={route}
            style={[StyleSheet.absoluteFill, styles.page, { transform: [{ translateX: over ? Animated.add(own, drift(over) as any) : own }] }, !visibleAt(i) && styles.hidden]}
            pointerEvents={top ? 'auto' : 'none'}
            accessibilityElementsHidden={!top}
            importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
          >
            <Page openedAt={a.openedAt} visible={visibleAt(i)}>{() => render(route)}</Page>
            {dim(over)}
          </Animated.View>
        );
      })}
    </View>
  );
}

const SLIDE_TO = (toValue: number) => ({ ...SLIDE, toValue });

const styles = themedSheet(() => StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
  page: {
    backgroundColor: THEME.colors.bg,
    shadowColor: '#000', shadowOffset: { width: -4, height: 0 }, shadowOpacity: 0.18, shadowRadius: 12,
  },
  hidden: Platform.OS === 'web' ? { display: 'none' } : { opacity: 0, transform: [{ translateX: 10000 }] },
}));
