import { describe, expect, it } from 'vitest';
import { routeDirection, tabOf, pushRoute, popRoute, routeBase } from './routes';

describe('tabOf', () => {
  it('maps account pages to Home and other pages to no tab', () => {
    expect(tabOf('overview')).toBe('overview');
    expect(tabOf('account:abc')).toBe('overview');
    expect(tabOf('settings')).toBeNull();
  });
});

describe('routeDirection', () => {
  it('slides between tabs in tab order', () => {
    expect(routeDirection('overview', 'savings')).toBe(1);
    expect(routeDirection('savings', 'transactions')).toBe(-1);
  });

  it('pushes deeper pages in from the right and returns from the left', () => {
    expect(routeDirection('overview', 'settings')).toBe(1);
    expect(routeDirection('overview', 'account:w1')).toBe(1);
    expect(routeDirection('settings', 'notifications')).toBe(1);
    expect(routeDirection('settings', 'overview')).toBe(-1);
  });

  it('does not move when the route did not change', () => {
    expect(routeDirection('overview', 'overview')).toBe(0);
  });
});

describe('route history (#144)', () => {
  it('starts a fresh history when a tab is opened', () => {
    expect(pushRoute(['overview', 'settings', 'security'], 'transactions')).toEqual(['transactions']);
  });

  it('pushes pages and pops back to where you came from', () => {
    let h = pushRoute(['transactions'], 'tx:1');
    h = pushRoute(h, 'disputes:1');
    expect(h).toEqual(['transactions', 'tx:1', 'disputes:1']);
    expect(popRoute(h)).toEqual(['transactions', 'tx:1']);
  });

  it('goes back to a page already in the history instead of looping', () => {
    expect(pushRoute(['overview', 'settings', 'security'], 'settings')).toEqual(['overview', 'settings']);
    expect(pushRoute(['overview', 'settings'], 'settings')).toEqual(['overview', 'settings']);
  });

  it('falls back to Home, then lets the app exit', () => {
    expect(popRoute(['analytics'])).toEqual(['overview']);
    expect(popRoute(['overview'])).toBeNull();
  });

  it('keeps transfer modes on the Send tab', () => {
    expect(tabOf('transfer:request')).toBe('transfer');
    expect(routeBase('disputes:tx9')).toBe('disputes');
  });
});
