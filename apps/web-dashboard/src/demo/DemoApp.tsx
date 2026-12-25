// The in-browser FinVault demo (#165): the app's screens running on built-in
// demo data. It never calls the API and keeps nothing: a reload, or "Restart
// the demo" in Settings, starts over. Rendered inside a phone frame on the
// landing page and full screen at /demo (see DemoFrame below).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Shell } from '../components/Shell';
import { money, Sheet } from '../components/UI';
import { IOSDevice } from '../components/IOSFrame';
import { ScreenOverview } from '../screens/ScreenOverview';
import { ScreenTransactions } from '../screens/ScreenTransactions';
import { ScreenTransfer } from '../screens/ScreenTransfer';
import { ScreenCards } from '../screens/ScreenCards';
import { ScreenAnalytics } from '../screens/ScreenAnalytics';
import { ScreenSavings } from '../screens/ScreenSavings';
import { ScreenSettings } from '../screens/ScreenSettings';
import { ScreenAccountDashboard } from '../screens/ScreenAccountDashboard';
import { applyTheme, type ThemeConfig } from '../theme';
import { buildDemoData, createDemoState, CHECKING_ID, DEMO_USER, demoBudgets, demoPayeeCheck, type DemoState } from './demoData';
import type { ToastData, Transaction } from '../types';

const NOTIFICATIONS = [
  { title: 'Welcome to the FinVault demo', body: 'Everything here is made up. Send, save and freeze cards as much as you like.', type: 'info' as const, time: 'now' },
];

function newTx(fields: Partial<Transaction> & Pick<Transaction, 'amount' | 'description'>): Transaction {
  return {
    id: 'demo-tx-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    reference: 'TX-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
    senderWalletId: null,
    receiverWalletId: null,
    currency: 'EUR',
    status: 'confirmed',
    type: 'transfer',
    createdAt: new Date().toISOString(),
    ...fields,
  };
}

export function DemoApp({ theme, setTheme, embedded = true }: { theme: ThemeConfig; setTheme: (t: ThemeConfig) => void; embedded?: boolean }) {
  const [state, setState] = useState<DemoState>(() => createDemoState());
  const [plan, setPlan] = useState(DEMO_USER.plan);
  const [history, setHistory] = useState<string[]>(['overview']);
  // A route can carry arguments, like the app's: `transfer?to=<payeeId>`, `transactions?tx=<id>`.
  const [route, query = ''] = history[history.length - 1].split('?');
  const scrollRef = useRef<HTMLDivElement>(null);

  const [toast, setToast] = useState<ToastData | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fire = useCallback((title: string, body: string, type: string = 'info') => {
    setToast({ title, body, type: type as ToastData['type'], id: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupAmt, setTopupAmt] = useState('');

  // Tabs start a fresh history; account pages push onto it (mirrors mobile, #144).
  const TABS = ['overview', 'transactions', 'transfer', 'cards', 'savings', 'analytics', 'settings'];
  const setRoute = useCallback((r: string) => {
    const base = r.split('?')[0];
    if (!TABS.includes(base) && !base.startsWith('account:')) {
      // A screen the demo doesn't have (Exchange, …): it's in the app.
      fire('Only in the app', 'This screen needs a real account. Get the app to try it.', 'info');
      return;
    }
    setHistory(h => (TABS.includes(base) ? [r] : [...h, r]));
    scrollRef.current?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fire]);

  const set = <K extends keyof DemoState>(key: K) => (v: React.SetStateAction<DemoState[K]>) =>
    setState(s => ({ ...s, [key]: typeof v === 'function' ? (v as (p: DemoState[K]) => DemoState[K])(s[key]) : v }));

  const data = useMemo(() => buildDemoData(state, new Date(), plan), [state, plan]);
  const budgets = useMemo(() => demoBudgets(state), [state]);
  const searchable = useMemo(() => ({ payees: state.beneficiaries, wallets: state.wallets, transactions: state.transactions }), [state]);

  const restart = () => {
    setState(createDemoState());
    setPlan(DEMO_USER.plan);
    setHistory(['overview']);
    fire('Demo restarted', 'Back to the starting balances.', 'info');
  };

  // Same contract as the app's handlers: a transfer throws with the reason it
  // failed; the others resolve true once the money moved.
  const handleTransfer = async (target: { email?: string; iban?: string }, amount: number, desc: string, walletId: string) => {
    const wallet = state.wallets.find(w => w.id === walletId) ?? state.wallets[0];
    if (!(amount > 0)) throw new Error('Amount must be greater than zero.');
    if (amount > wallet.balance) throw new Error(`Not enough money: your balance is ${money(wallet.balance)}.`);
    await new Promise(r => setTimeout(r, 450)); // feels like a real request
    setState(s => ({
      ...s,
      wallets: s.wallets.map(w => (w.id === wallet.id ? { ...w, balance: w.balance - amount } : w)),
      transactions: [newTx({ senderWalletId: wallet.id, amount, description: desc || `To ${target.email ?? target.iban}` }), ...s.transactions],
    }));
  };

  const checkPayee = async (target: { email?: string; iban?: string }, name: string) => {
    await new Promise(r => setTimeout(r, 300));
    return demoPayeeCheck(state, target, name);
  };

  const handleRequest = async (email: string, amount: number) => {
    fire('Request sent (demo)', `In the app, ${email} would get a link to pay you ${money(amount)}.`, 'success');
    return true;
  };

  const handleOwnTransfer = async (fromId: string, toId: string, amount: number, description: string) => {
    const from = state.wallets.find(w => w.id === fromId);
    if (!from || !(amount > 0)) return false;
    if (amount > from.balance) { fire('Not enough money', `Your balance is ${money(from.balance)}.`, 'warn'); return false; }
    setState(s => ({
      ...s,
      wallets: s.wallets.map(w => (w.id === fromId ? { ...w, balance: w.balance - amount } : w.id === toId ? { ...w, balance: w.balance + amount } : w)),
      transactions: [newTx({ senderWalletId: fromId, receiverWalletId: toId, amount, description }), ...s.transactions],
    }));
    fire('Transfer complete', `${money(amount)} moved between your accounts.`, 'success');
    return true;
  };

  const handleTopup = () => {
    const amt = parseFloat(topupAmt);
    if (!(amt > 0)) return;
    setState(s => ({
      ...s,
      wallets: s.wallets.map(w => (w.id === CHECKING_ID ? { ...w, balance: w.balance + amt } : w)),
      transactions: [newTx({ receiverWalletId: CHECKING_ID, amount: amt, type: 'deposit', description: 'Top-up' }), ...s.transactions],
    }));
    setTopupOpen(false);
    setTopupAmt('');
    fire('Money added', `${money(amt)} is in your Everyday account.`, 'success');
  };

  const handleUpgrade = (p: string) => {
    setPlan(p);
    fire(`Welcome to FinVault ${p}`, 'In the demo nothing is charged.', 'success');
  };

  const back = () => setHistory(h => (h.length > 1 ? h.slice(0, -1) : ['overview']));

  const screen = (() => {
    if (route.startsWith('account:')) {
      return <ScreenAccountDashboard walletId={route.slice('account:'.length)} compact navigate={r => (r === 'overview' ? back() : setRoute(r))} data={data} onOwnTransfer={handleOwnTransfer} fire={fire} />;
    }
    switch (route) {
      case 'transactions': return <ScreenTransactions compact data={data} query={query} navigate={setRoute} onExport={() => fire('Export', 'The app exports your activity as a CSV file.', 'info')} />;
      case 'transfer':     return <ScreenTransfer key={query} compact navigate={setRoute} fire={fire} data={data} beneficiaries={state.beneficiaries} onTransfer={handleTransfer} onRequest={handleRequest} checkPayee={checkPayee} query={query} />;
      case 'cards':        return <ScreenCards compact data={data} fire={fire} cards={data.cards} setCards={set('cards')} navigate={setRoute} />;
      case 'analytics':    return <ScreenAnalytics compact data={data} budgets={budgets} onEditBudgets={() => fire('Budgets', 'In the app you set a monthly limit per category.', 'info')} />;
      case 'savings':      return <ScreenSavings compact fire={fire} goals={state.goals} setGoals={set('goals')} wallets={state.wallets} setWallets={set('wallets')} setTransactions={set('transactions')} />;
      case 'settings':     return <ScreenSettings compact theme={theme} setTheme={t => { if (typeof t === 'object') setTheme(t); }} fire={fire} openUpgrade={() => setUpgradeOpen(true)} onLogout={restart} data={data} />;
      default:             return <ScreenOverview compact navigate={setRoute} data={data} onTopup={() => setTopupOpen(true)} />;
    }
  })();

  return (
    <div ref={scrollRef} style={{ width: '100%', height: '100%', overflowY: 'auto', overflowX: 'hidden', background: 'var(--bg)', color: 'var(--text)', position: 'relative' }}>
      <Shell
        route={route}
        setRoute={setRoute}
        compact
        onLogout={restart}
        fire={fire}
        toast={toast}
        upgradeOpen={upgradeOpen}
        openUpgrade={() => setUpgradeOpen(true)}
        closeUpgrade={() => setUpgradeOpen(false)}
        user={{ firstName: data.user.firstName, lastName: data.user.lastName, initials: data.user.initials, plan: data.user.plan }}
        notifications={NOTIFICATIONS}
        embedded={embedded}
        onUpgrade={handleUpgrade}
        searchable={searchable}
      >
        {screen}
      </Shell>
      <Sheet open={topupOpen} onClose={() => setTopupOpen(false)} title="Add money" mobile>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap)' }}>
          <p style={{ color: 'var(--text-2)', fontSize: '0.92rem' }}>In the app you top up by bank transfer or by scanning a QR code. Here it's instant and pretend.</p>
          <input className="field num" inputMode="decimal" aria-label="Amount" value={topupAmt} onChange={e => setTopupAmt(e.target.value.replace(',', '.').replace(/[^0-9.]/g, ''))} placeholder="0.00" style={{ textAlign: 'center', fontSize: '1.5rem', fontWeight: 700 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            {[50, 100, 250].map(v => (
              <button key={v} onClick={() => setTopupAmt(String(v))} className="chip" style={{ flex: 1, justifyContent: 'center', cursor: 'pointer', padding: '9px 0' }}>€{v}</button>
            ))}
          </div>
          <button className="btn btn-primary btn-block" onClick={handleTopup} disabled={!(parseFloat(topupAmt) > 0)}>
            {parseFloat(topupAmt) > 0 ? `Add ${money(parseFloat(topupAmt))}` : 'Add money'}
          </button>
        </div>
      </Sheet>
    </div>
  );
}

/**
 * The demo in an iPhone-style frame, scaled to fit `maxHeight`. On a phone
 * (narrow screen, `bare`) it runs without the frame, filling the viewport.
 */
export function DemoFrame({ theme, setTheme, maxHeight, bare = false }: { theme: ThemeConfig; setTheme: (t: ThemeConfig) => void; maxHeight: number; bare?: boolean }) {
  useEffect(() => { applyTheme(theme); }, [theme]);
  if (bare) {
    return <div style={{ position: 'relative', width: '100%', height: '100dvh', overflow: 'hidden', transform: 'translateZ(0)' }}><DemoApp theme={theme} setTheme={setTheme} embedded={false} /></div>;
  }
  const W = 402, H = 874;
  const scale = Math.min(1, maxHeight / H);
  return (
    <div style={{ width: W * scale, height: H * scale, flexShrink: 0 }}>
      <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <IOSDevice dark={theme.mode === 'dark'} width={W} height={H}>
          <div style={{ width: W, height: H, paddingTop: 0 }}>
            <DemoApp theme={theme} setTheme={setTheme} />
          </div>
        </IOSDevice>
      </div>
    </div>
  );
}
