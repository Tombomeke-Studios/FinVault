import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Icon } from './Icon';
import { THEME, themedSheet } from '../theme';
import { useReducedMotion } from './Motion';
import { haptic } from '../haptics';
import { shouldDismissToast, toastDragOffset } from '../lib/motion';

/**
 * Non-blocking toast notifications. Replaces Alert.alert for success/info
 * feedback so the user is never interrupted mid-flow. Destructive
 * confirmations should still use Alert (they need an explicit decision).
 */

export type ToastType = 'success' | 'info' | 'warn' | 'error';

export interface ToastData {
  id: number;
  title: string;
  body?: string;
  type: ToastType;
}

// A function, not a constant: a module-level object would freeze the dark
// palette at import time and keep it after a switch to light mode.
const typeMeta = (): Record<ToastType, { icon: string; color: string }> => ({
  success: { icon: 'check',         color: THEME.colors.pos },
  info:    { icon: 'info',          color: THEME.colors.info },
  warn:    { icon: 'alertTriangle', color: THEME.colors.warn },
  error:   { icon: 'x',             color: THEME.colors.neg },
});

const AUTO_DISMISS_MS = 3500;

function ToastCard({ toast, onDismiss }: { toast: ToastData; onDismiss: (id: number) => void }) {
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  const meta = typeMeta()[toast.type] || typeMeta().info;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gone = useRef(false);

  const dismiss = useCallback(() => {
    if (gone.current) return;
    gone.current = true;
    if (timer.current) clearTimeout(timer.current);
    if (reduced) { onDismiss(toast.id); return; }
    // Exit faster than enter (~60% duration), ease-in feel.
    Animated.timing(progress, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => onDismiss(toast.id));
  }, [onDismiss, reduced, toast.id]);
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  const armTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => dismissRef.current(), AUTO_DISMISS_MS);
  };

  useEffect(() => {
    if (reduced) progress.setValue(1);
    // A soft, slightly underdamped spring: it lands with a hint of settle.
    else Animated.spring(progress, { toValue: 1, tension: 110, friction: 13, useNativeDriver: true }).start();
    armTimer();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, []);

  // Swipe up to dismiss, like a system notification. The timer pauses while
  // the toast is held, so it never vanishes from under the finger.
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderGrant: () => { if (timer.current) clearTimeout(timer.current); },
    onPanResponderMove: (_, g) => drag.setValue(toastDragOffset(g.dy)),
    onPanResponderRelease: (_, g) => {
      if (shouldDismissToast(g.dy, g.vy)) {
        gone.current = true;
        Animated.parallel([
          Animated.timing(drag, { toValue: -140, duration: 170, useNativeDriver: true }),
          Animated.timing(progress, { toValue: 0, duration: 170, useNativeDriver: true }),
        ]).start(() => onDismiss(toast.id));
      } else {
        Animated.spring(drag, { toValue: 0, tension: 140, friction: 12, useNativeDriver: true }).start();
        armTimer();
      }
    },
    onPanResponderTerminate: () => {
      Animated.spring(drag, { toValue: 0, tension: 140, friction: 12, useNativeDriver: true }).start();
      armTimer();
    },
  })).current;

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[styles.toast, {
        opacity: progress,
        transform: [
          { translateY: Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }), drag) },
          { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
        ],
      }]}
      accessibilityLiveRegion="polite"
      accessibilityHint="Swipe up to dismiss"
    >
      <View style={[styles.iconWrap, { backgroundColor: `${meta.color}26` }]}>
        <Icon name={meta.icon} size={15} color={meta.color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>{toast.title}</Text>
        {!!toast.body && <Text style={styles.body} numberOfLines={2}>{toast.body}</Text>}
      </View>
      <TouchableOpacity
        onPress={dismiss}
        style={styles.closeBtn}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel="Dismiss notification"
        accessibilityRole="button"
      >
        <Icon name="x" size={14} color={THEME.colors.text3} />
      </TouchableOpacity>
    </Animated.View>
  );
}

export function ToastHost({ toasts, onDismiss }: { toasts: ToastData[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <View style={styles.host} pointerEvents="box-none">
      {toasts.map(t => <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />)}
    </View>
  );
}

let toastSeq = 0;

/** State + helpers for the toast stack. Use `fire(title, body, type)` anywhere. */
export function useToasts() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const fire = useCallback((title: string, body?: string, type: string = 'info') => {
    const safeType: ToastType = (['success', 'info', 'warn', 'error'].includes(type) ? type : 'info') as ToastType;
    setToasts(prev => [...prev.slice(-2), { id: ++toastSeq, title, body, type: safeType }]);
    // Every outcome the app reports is also felt (#125).
    if (safeType === 'success') haptic.success();
    else if (safeType === 'warn') haptic.warning();
    else if (safeType === 'error') haptic.error();
  }, []);

  return { toasts, fire, dismiss };
}

const styles = themedSheet(() => StyleSheet.create({
  host: {
    position: 'absolute',
    top: 64,
    left: 16,
    right: 16,
    gap: 8,
    zIndex: 1000,
    elevation: 1000,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: THEME.colors.surfaceHi,
    borderWidth: 1,
    borderColor: THEME.colors.line2,
    borderRadius: THEME.radius.lg,
    paddingVertical: 10,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
    color: THEME.colors.text,
  },
  body: {
    fontSize: 12,
    color: THEME.colors.text2,
    marginTop: 1,
  },
  closeBtn: {
    padding: 4,
  },
}));
