import { describe, it, expect, afterEach } from 'vitest';
import {
  THEME, ACCENTS, hexToRgba, buildColors, setAppTheme, getThemeConfig,
  getThemeVersion, subscribeTheme, themedSheet, contrastRatio, tint, hueColor, hueHex,
} from './theme';

// The engine mutates the shared THEME singleton — restore dark/emerald
// after each test so order doesn't matter.
afterEach(() => setAppTheme({ mode: 'dark', accent: 'emerald' }));

describe('hexToRgba', () => {
  it('expands 6-digit hex with alpha', () => {
    expect(hexToRgba('#34d399', 0.13)).toBe('rgba(52, 211, 153, 0.13)');
  });
  it('supports 3-digit shorthand', () => {
    expect(hexToRgba('#fff', 0.5)).toBe('rgba(255, 255, 255, 0.5)');
  });
});

describe('buildColors', () => {
  it('uses the light accent variant and white on-accent in light mode', () => {
    const c = buildColors({ mode: 'light', accent: 'amber' });
    expect(c.accent).toBe(ACCENTS.amber.light);
    expect(c.onAccent).toBe('#ffffff');
    expect(c.bg).not.toBe(buildColors({ mode: 'dark', accent: 'amber' }).bg);
  });
  it('falls back to emerald for unknown accents', () => {
    const c = buildColors({ mode: 'dark', accent: 'nope' });
    expect(c.accent).toBe(ACCENTS.emerald.dark);
  });
  it('derives accentSoft/accentLine from the accent hex', () => {
    const c = buildColors({ mode: 'dark', accent: 'rose' });
    expect(c.accentSoft).toBe(hexToRgba(ACCENTS.rose.dark, 0.13));
    expect(c.accentLine).toBe(hexToRgba(ACCENTS.rose.dark, 0.32));
  });
});

describe('setAppTheme', () => {
  it('mutates THEME in place and flips the status bar style', () => {
    setAppTheme({ mode: 'light', accent: 'indigo' });
    expect(THEME.colors.accent).toBe(ACCENTS.indigo.light);
    expect(THEME.colors.text).toBe('#23222c');
    expect(THEME.statusBarStyle).toBe('dark-content');
    expect(getThemeConfig()).toEqual({ mode: 'light', accent: 'indigo' });
  });
  it('bumps the version and notifies subscribers', () => {
    const before = getThemeVersion();
    let calls = 0;
    const unsub = subscribeTheme(() => { calls++; });
    setAppTheme({ mode: 'dark', accent: 'violet' });
    expect(getThemeVersion()).toBe(before + 1);
    expect(calls).toBe(1);
    unsub();
    setAppTheme({ mode: 'dark', accent: 'azure' });
    expect(calls).toBe(1);
  });
});

describe('themedSheet', () => {
  it('rebuilds the sheet after a theme switch', () => {
    const sheet = themedSheet(() => ({ row: { color: THEME.colors.accent } }));
    const darkAccent = sheet.row.color;
    setAppTheme({ mode: 'light', accent: 'emerald' });
    expect(sheet.row.color).toBe(ACCENTS.emerald.light);
    expect(sheet.row.color).not.toBe(darkAccent);
  });
  it('caches between switches', () => {
    let builds = 0;
    const sheet = themedSheet(() => { builds++; return { a: 1 }; });
    void sheet.a; void sheet.a;
    expect(builds).toBe(1);
    setAppTheme({ mode: 'light', accent: 'emerald' });
    void sheet.a; void sheet.a;
    expect(builds).toBe(2);
  });
});

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.48, 2);
  });
});

// WCAG AA for normal-size text is 4.5:1. The app uses 11–13 px labels in
// text3 on cards and inputs, and small bold labels on accent fills, so every
// mode × accent must clear it.
describe('palette contrast (WCAG AA)', () => {
  const AA = 4.5;
  for (const mode of ['dark', 'light'] as const) {
    for (const accent of Object.keys(ACCENTS)) {
      it(`${mode}/${accent}: on-accent text on the accent fill`, () => {
        const c = buildColors({ mode, accent });
        expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(AA);
      });
    }
    it(`${mode}: on-neg text on the negative fill (badges)`, () => {
      const c = buildColors({ mode, accent: 'emerald' });
      expect(contrastRatio(c.onNeg, c.neg)).toBeGreaterThanOrEqual(AA);
    });
    it(`${mode}: text, text2, text3 on every surface`, () => {
      const c = buildColors({ mode, accent: 'emerald' });
      for (const fg of [c.text, c.text2, c.text3]) {
        for (const bg of [c.bg, c.surface, c.surface2]) {
          expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(AA);
        }
      }
    });
    it(`${mode}: status and named hues on the card surface`, () => {
      const c = buildColors({ mode, accent: 'emerald' });
      for (const fg of [c.pos, c.neg, c.warn, c.info, c.violet, c.sky, c.orange, c.pink, c.cyan, c.green]) {
        expect(contrastRatio(fg, c.surface)).toBeGreaterThanOrEqual(AA);
      }
    });
  }
});

describe('tint / hueColor', () => {
  it('tints at the given alpha in dark mode and a bit lighter in light mode', () => {
    expect(tint('#34d399')).toBe('rgba(52, 211, 153, 0.16)');
    expect(tint('#34d399', 0.2)).toBe('rgba(52, 211, 153, 0.2)');
    setAppTheme({ mode: 'light', accent: 'emerald' });
    expect(tint('#34d399', 0.2)).toBe('rgba(52, 211, 153, 0.15)');
  });
  it('gives a pastel on dark and a deep ink on light', () => {
    expect(hueColor(200)).toBe('hsl(200, 70%, 65%)');
    setAppTheme({ mode: 'light', accent: 'emerald' });
    expect(hueColor(200)).toBe('hsl(200, 70%, 36%)');
  });
  it('gives the same colour as hex', () => {
    expect([hueHex(0), hueHex(120), hueHex(240)]).toEqual(['#e46767', '#67e467', '#6767e4']);
  });
});
