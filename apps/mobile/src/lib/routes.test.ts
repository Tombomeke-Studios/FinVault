import { describe, expect, it } from 'vitest';
import { routeDirection, tabOf, pushRoute, popRoute, routeBase, isTab, planTransition, parseSendArg } from './routes';

describe('tabOf', () => {
  it('maps account pages to Home and other pages to no tab', () => {
    expect(tabOf('overview')).toBe('overview');
    expect(tabOf('account:abc')).toBe('overview');
    expect(tabOf('settings')).toBeNull();
  });
});

describe('routeDirection', () => {
  it('slides between tabs in tab order', () => {
    expect(routeDirection('overview', 'hub')).toBe(1);
    expect(routeDirection('hub', 'transactions')).toBe(-1);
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

  it('opens a transfer mode as a page over where you were, not as the Send tab', () => {
    expect(isTab('transfer')).toBe(true);
    expect(isTab('transfer:request')).toBe(false);
    expect(pushRoute(['hub'], 'transfer:request')).toEqual(['hub', 'transfer:request']);
    expect(routeBase('disputes:tx9')).toBe('disputes');
  });
});

describe('planTransition (#153)', () => {
  it('tells a push, a pop and a tab switch apart', () => {
    expect(planTransition(['hub'], ['hub', 'budgets'])).toBe('push');
    expect(planTransition(['hub', 'budgets'], ['hub'])).toBe('pop');
    expect(planTransition(['hub', 'a', 'b'], ['hub'])).toBe('pop');
    expect(planTransition(['hub'], ['cards'])).toBe('switch');
    expect(planTransition(['hub', 'budgets'], ['cards'])).toBe('switch');
    expect(planTransition(['hub'], ['hub'])).toBe('none');
  });
});

describe('parseSendArg', () => {
  it('reads each way into Send', () => {
    expect(parseSendArg(undefined)).toEqual({ mode: 'send', scan: false });
    expect(parseSendArg('request')).toEqual({ mode: 'request', scan: false });
    expect(parseSendArg('scan')).toEqual({ mode: 'send', scan: true });
    expect(parseSendArg('from=w1')).toEqual({ mode: 'send', scan: false, from: 'w1' });
    expect(parseSendArg('again=t1=b1')).toEqual({ mode: 'send', scan: false, again: 't1', to: 'b1' });
  });
});
