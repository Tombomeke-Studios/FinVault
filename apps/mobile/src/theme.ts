// ============================================================
// Mobile theme engine.
//
// THEME keeps its original shape (colors/radius/spacing/fonts) so the
// ~500 existing call sites keep working. Theming works by *mutating*
// THEME.colors in place via setAppTheme() and re-rendering from the
// root (App.tsx re-renders on theme state change; module-level
// StyleSheets are wrapped in themedSheet() so they rebuild too).
//
// This module is deliberately free of react-native imports so the
// palette logic stays unit-testable under vitest.
// ============================================================

export type ThemeMode = 'dark' | 'light';

export interface MobileThemeConfig {
  mode: ThemeMode;
  accent: string;
}

export function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const x = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(x.slice(0, 6), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Accent hex per mode: dark mode uses bright pastels (dark text on top),
// light mode uses deep inks (white text on top) — same hues as the web
// ACCENTS map in apps/web-dashboard/src/theme.ts. Every pair meets WCAG AA
// (4.5:1) against its on-accent colour; theme.test.ts enforces it, so a new
// or retuned accent that fails will not pass CI.
export const ACCENTS: Record<string, { dark: string; light: string }> = {
  emerald: { dark: '#34d399', light: '#087f59' },
  indigo:  { dark: '#8a93f8', light: '#4f46e5' },
  violet:  { dark: '#c184f9', light: '#9333ea' },
  azure:   { dark: '#56b8f5', light: '#0271ad' },
  amber:   { dark: '#fbbf24', light: '#b45309' },
  rose:    { dark: '#fb7185', light: '#e11d48' },
};

const DARK_COLORS = {
  bg: '#16161c',
  bgGradStart: '#1d1a29',
  surface: '#1f1f28',
  surface2: '#272733',
  surfaceHi: '#343444',
  line: 'rgba(255, 255, 255, 0.085)',
  line2: 'rgba(255, 255, 255, 0.14)',
  accent: '#34d399',
  accentSoft: 'rgba(52, 211, 153, 0.13)',
  accentLine: 'rgba(52, 211, 153, 0.32)',
  onAccent: '#0a0a0f',
  text: '#f7f7f9',
  text2: '#b8b8c2',
  text3: '#9494a6',
  pos: '#34d399',
  neg: '#f87171',
  onNeg: '#0a0a0f',
  warn: '#fbbf24',
  // Named hues for categories, quick actions, wallet types and status chips.
  // Use these (with tint() for the soft background) instead of inline hex:
  // the light-mode values are deep inks that stay readable on pale surfaces.
  info: '#60a5fa',
  violet: '#a78bfa',
  sky: '#38bdf8',
  orange: '#fdba74',
  pink: '#f472b6',
  cyan: '#22d3ee',
  green: '#4ade80',
  glassBg: 'rgba(31, 31, 40, 0.65)',
};

const LIGHT_COLORS = {
  bg: '#f4f3ee',
  bgGradStart: '#ebe8e1',
  surface: '#fffefb',
  surface2: '#f0eee7',
  surfaceHi: '#e6e3da',
  line: 'rgba(24, 24, 32, 0.10)',
  line2: 'rgba(24, 24, 32, 0.16)',
  accent: '#087f59',
  accentSoft: 'rgba(8, 127, 89, 0.12)',
  accentLine: 'rgba(8, 127, 89, 0.30)',
  onAccent: '#ffffff',
  text: '#23222c',
  text2: '#4b4a55',
  text3: '#696873',
  pos: '#0a7a53',
  neg: '#bb3636',
  onNeg: '#ffffff',
  warn: '#8a5d00',
  info: '#2563eb',
  violet: '#6d28d9',
  sky: '#0369a1',
  orange: '#c2410c',
  pink: '#be185d',
  cyan: '#0e7490',
  green: '#15803d',
  glassBg: 'rgba(255, 255, 255, 0.70)',
};

export function buildColors(cfg: MobileThemeConfig): typeof DARK_COLORS {
  const base = cfg.mode === 'light' ? LIGHT_COLORS : DARK_COLORS;
  const accentHex = (ACCENTS[cfg.accent] || ACCENTS.emerald)[cfg.mode === 'light' ? 'light' : 'dark'];
  return {
    ...base,
    accent: accentHex,
    accentSoft: hexToRgba(accentHex, cfg.mode === 'light' ? 0.12 : 0.13),
    accentLine: hexToRgba(accentHex, cfg.mode === 'light' ? 0.30 : 0.32),
    onAccent: cfg.mode === 'light' ? '#ffffff' : '#0a0a0f',
  };
}

/** WCAG 2.x relative luminance of a #rgb / #rrggbb colour. */
export function relativeLuminance(hex: string): number {
  const h = hex.replace('#', '');
  const x = h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(i => {
    const v = parseInt(x.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two opaque hex colours (1 – 21). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const THEME = {
  colors: { ...DARK_COLORS },
  // StatusBar barStyle matching the current mode
  statusBarStyle: 'light-content' as 'light-content' | 'dark-content',
  radius: {
    xs: 4,
    sm: 8,
    regular: 12,
    lg: 16,
    xl: 22,
    '2xl': 28,
    pill: 999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    gap: 16,
    lg: 20,
    gapLg: 24,
    pad: 20,
    padLg: 26,
    xl: 32,
    '2xl': 48,
  },
  shadow: {
    card: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 },
    cardLg: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.18, shadowRadius: 16, elevation: 6 },
    glow: (color: string) => ({ shadowColor: color, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 14, elevation: 8 }),
  },
  // Type scale — spread into a style and add the colour:
  // `title: { ...THEME.type.title, color: THEME.colors.text }`.
  type: {
    title:    { fontSize: 24, fontWeight: '700' as const, letterSpacing: -0.5 },
    section:  { fontSize: 18, fontWeight: '700' as const, letterSpacing: -0.3 },
    cardTitle:{ fontSize: 15, fontWeight: '700' as const, letterSpacing: -0.2 },
    body:     { fontSize: 14, fontWeight: '400' as const },
    caption:  { fontSize: 13, fontWeight: '400' as const },
    overline: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 1, textTransform: 'uppercase' as const },
  },
  fonts: {
    display: 'System',
    body: 'System',
    num: 'System',
  }
};

// ---- runtime switching ----
let currentConfig: MobileThemeConfig = { mode: 'dark', accent: 'emerald' };
let version = 0;
const listeners = new Set<() => void>();

export function getThemeConfig(): MobileThemeConfig { return currentConfig; }
export function getThemeVersion(): number { return version; }

/** Mutates THEME in place and notifies subscribers. Call *before* the
 *  triggering setState so the next render already sees the new colors. */
export function setAppTheme(cfg: MobileThemeConfig) {
  currentConfig = { mode: cfg.mode, accent: cfg.accent };
  Object.assign(THEME.colors, buildColors(currentConfig));
  THEME.statusBarStyle = cfg.mode === 'light' ? 'dark-content' : 'light-content';
  version++;
  listeners.forEach(l => l());
}

/** Soft background for a hue (icon circles, status chips, banners): the
 *  colour at low alpha, a little lighter in light mode where pale washes
 *  read stronger. Pass a THEME.colors hex, never an rgba. */
export function tint(hex: string, alpha = 0.16): string {
  return hexToRgba(hex, currentConfig.mode === 'light' ? Math.round(alpha * 75) / 100 : alpha);
}

/** Goal / chart colour for an HSL hue: pastel on dark, deep ink on light. */
export function hueColor(hue: number): string {
  return currentConfig.mode === 'light' ? `hsl(${hue}, 70%, 36%)` : `hsl(${hue}, 70%, 65%)`;
}

/** hueColor() as hex, for the home-screen widgets, which know no hsl(). */
export function hueHex(hue: number): string {
  const l = currentConfig.mode === 'light' ? 0.36 : 0.65;
  const a = 0.7 * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + (((hue % 360) + 360) % 360) / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Wraps a module-level StyleSheet factory so the sheet is rebuilt after a
 *  theme switch (plain `StyleSheet.create` captures colors at import time). */
export function themedSheet<T extends object>(factory: () => T): T {
  let cache = factory();
  let cachedVersion = version;
  return new Proxy(cache, {
    get(_, prop) {
      if (cachedVersion !== version) { cache = factory(); cachedVersion = version; }
      return (cache as any)[prop];
    },
  });
}

// ---- persistence (expo-secure-store, loaded lazily so this module stays
// importable outside React Native, e.g. in vitest) ----
const THEME_KEY = 'finvault_theme';

export async function persistThemeConfig(cfg: MobileThemeConfig & Record<string, unknown>) {
  try {
    const SecureStore = await import('expo-secure-store');
    await SecureStore.setItemAsync(THEME_KEY, JSON.stringify(cfg));
  } catch { /* best effort */ }
}

export async function loadPersistedThemeConfig<T extends MobileThemeConfig>(): Promise<T | null> {
  try {
    const SecureStore = await import('expo-secure-store');
    const raw = await SecureStore.getItemAsync(THEME_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    if (cfg && (cfg.mode === 'dark' || cfg.mode === 'light') && typeof cfg.accent === 'string') return cfg as T;
  } catch { /* corrupt or unavailable */ }
  return null;
}
