import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { ScreenAuth } from './screens/ScreenAuth';
import { ScreenOverview } from './screens/ScreenOverview';
import { ScreenTransactions } from './screens/ScreenTransactions';
import { ScreenTransfer } from './screens/ScreenTransfer';
import { ScreenCards } from './screens/ScreenCards';
import { ScreenAnalytics } from './screens/ScreenAnalytics';
import { ScreenSavings } from './screens/ScreenSavings';
import { ScreenSettings } from './screens/ScreenSettings';
import { ScreenAccountDashboard } from './screens/ScreenAccountDashboard';
import { ScreenLanding } from './screens/ScreenLanding';
import { ScreenScheduledPayments } from './screens/ScreenScheduledPayments';
import { ScreenBudgets } from './screens/ScreenBudgets';
import { ScreenNotifications } from './screens/ScreenNotifications';
import { ScreenSecurityCenter } from './screens/ScreenSecurityCenter';
import { ScreenMandates } from './screens/ScreenMandates';
import { ScreenFxExchange } from './screens/ScreenFxExchange';
import { ScreenInvoices } from './screens/ScreenInvoices';
import { ScreenDisputes } from './screens/ScreenDisputes';
import { Sheet, money } from './components/UI';
import { IOSDevice } from './components/IOSFrame';
import { walletLabel } from './lib/wallets';
import { Icon } from './components/Icon';
import { categorize } from './lib/categories';
import { monthKey, monthlyCashflow, txFlow } from './lib/flow';
import { errorText } from './lib/apiError';
import type { PayeeCheck } from './lib/payee';
import { applyTheme, loadTheme, saveTheme, type ThemeConfig } from './theme';
import { saveSession, clearSession, tryRefreshSession, revokeSession, MOCK_TOKEN } from './lib/session';

// ============================================================
// Types
// ============================================================
export type { ThemeConfig } from './theme';

export interface ToastData {
  title: string;
  body?: string;
  type: 'success' | 'warn' | 'info' | 'error';
  id?: number;
}

export interface AppData {
  user: {
    firstName: string;
    lastName: string;
    email: string;
    initials: string;
    plan: string;
    memberSince: string;
  };
  wallets: Wallet[];
  transactions: Transaction[];
  cards: CardItem[];
  goals: Goal[];
  spendByCat: SpendCat[];
  monthly: MonthlyBar[];
  balanceTrend: number[];
}

interface Wallet {
  id: string;
  iban: string;
  currency: string;
  type: string;
  balance: number;
  interestRate?: number;
  name?: string;
  reservedBalance?: number;
  status?: string;
  walletId?: string;
}

interface Transaction {
  id: string;
  reference?: string;
  senderWalletId: string | null;
  receiverWalletId: string | null;
  amount: number;
  currency: string;
  status: string;
  type: string;
  description: string;
  createdAt: string;
}

interface CardItem {
  id: string;
  name: string;
  kind: 'physical' | 'virtual';
  network: string;
  last4: string;
  number: string;
  cvv: string;
  holder: string;
  exp: string;
  frozen: boolean;
  scheme: string;
  walletId: string;
  monthSpend: number;
  limit: number;
}

export interface Beneficiary {
  id: string;
  name: string;
  email?: string | null;
  iban?: string | null;
  lastUsedAt?: string;
}

interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  hue: number;
  icon: string;
  due: string;
}

interface SpendCat {
  cat: string;
  label: string;
  amount: number;
  hue: number;
}

interface MonthlyBar {
  m: string;
  in: number;
  out: number;
}

// ============================================================
// URL ↔ Route mapping
// ============================================================
const PATH_TO_ROUTE: Record<string, string> = {
  '/':            'overview',
  '/dashboard':   'overview',
  '/activity':    'transactions',
  '/transfer':    'transfer',
  '/cards':       'cards',
  '/analytics':   'analytics',
  '/goals':       'savings',
  '/settings':              'settings',
  '/scheduled-payments':    'scheduled-payments',
  '/budgets':               'budgets',
  '/notifications':         'notifications',
  '/security':              'security',
  '/mandates':              'mandates',
  '/fx-exchange':           'fx-exchange',
  '/invoices':              'invoices',
  '/disputes':              'disputes',
};

const ROUTE_TO_PATH: Record<string, string> = {
  overview:              '/dashboard',
  transactions:          '/activity',
  transfer:              '/transfer',
  cards:                 '/cards',
  analytics:             '/analytics',
  savings:               '/goals',
  settings:              '/settings',
  'scheduled-payments':  '/scheduled-payments',
  budgets:               '/budgets',
  notifications:         '/notifications',
  security:              '/security',
  mandates:              '/mandates',
  'fx-exchange':         '/fx-exchange',
  invoices:              '/invoices',
  disputes:              '/disputes',
};

// ============================================================
// Mock data generators
// ============================================================
function buildMockData(firstName: string, lastName: string, email: string, wallets: Wallet[], transactions: Transaction[], cards: CardItem[], goals: Goal[], plan: string): AppData {
  const initials = `${firstName[0]}${lastName[0]}`.toUpperCase();

  const myWalletIds = new Set(wallets.map(w => w.id));

  // This calendar month's spending. Moves between the customer's own accounts
  // are neither spending nor income (lib/flow.ts, same rules as mobile).
  const META: Record<string, { label: string; hue: number }> = {
    groceries: { label: 'Groceries', hue: 130 }, dining: { label: 'Dining', hue: 28 },
    transport: { label: 'Transport', hue: 230 }, shopping: { label: 'Shopping', hue: 320 },
    subs: { label: 'Subscriptions', hue: 300 }, bills: { label: 'Bills', hue: 200 },
    travel: { label: 'Travel', hue: 195 }, other: { label: 'Other', hue: 265 },
  };
  const now = new Date();
  const sums: Record<string, number> = {};
  for (const t of transactions) {
    if (txFlow(t, myWalletIds) !== 'out' || monthKey(new Date(t.createdAt)) !== monthKey(now)) continue;
    const { cat } = categorize(t.description);
    sums[cat] = (sums[cat] ?? 0) + (Number(t.amount) || 0);
  }
  const spendByCat: SpendCat[] = Object.entries(sums).map(([cat, amount]) => ({ cat, amount, ...META[cat] }));

  const monthly: MonthlyBar[] = monthlyCashflow(transactions, myWalletIds, now);

  // Euro accounts only: pockets in other currencies are not added to the total.
  const currentBalance = wallets.filter(w => w.currency === 'EUR').reduce((sum, w) => sum + w.balance, 0);
  const balanceTrend: number[] = [Math.max(0, Math.round(currentBalance))];
  let runBal = currentBalance;
  for (let i = monthly.length - 1; i >= 0; i--) {
    runBal -= monthly[i].in - monthly[i].out;
    balanceTrend.unshift(Math.max(0, Math.round(runBal)));
  }

  return {
    user: { firstName, lastName, email, initials, plan: plan.startsWith('FinVault') ? plan : `FinVault ${plan}`, memberSince: '2024' },
    wallets, transactions, cards, goals, spendByCat, monthly, balanceTrend,
  };
}

// ============================================================
// App
// ============================================================
const UNREACHABLE = 'FinVault could not be reached. Check your connection and try again.';

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const isMobileMode = (window as any).FV_MODE === 'mobile' || new URLSearchParams(location.search).get('mode') === 'mobile';

  // Derive current route from URL
  const urlRoute = PATH_TO_ROUTE[location.pathname] ?? 'overview';
  // accountRoute holds 'account:walletId' sub-routes that don't have URL paths
  const [accountRoute, setAccountRoute] = useState<string | null>(null);
  const route = accountRoute ?? urlRoute;

  const setRoute = useCallback((r: string) => {
    window.scrollTo(0, 0);
    if (r.startsWith('account:')) {
      // Sub-route: store in state, don't change URL
      setAccountRoute(r);
      return;
    }
    // Clear any sub-route when navigating away
    setAccountRoute(null);
    const parts = r.split('?');
    const routeKey = parts[0];
    const query = parts[1] ? '?' + parts[1] : '';
    navigate((ROUTE_TO_PATH[routeKey] || '/dashboard') + query);
  }, [navigate]);

  // Clear account sub-route when URL changes (e.g. browser back button or nav click)
  useEffect(() => { setAccountRoute(null); }, [location.pathname]);

  // --- Auth state ---
  // Access token lives in memory only (#3); boot restores the session by
  // exchanging the persisted refresh token (see src/lib/session.ts).
  const [token, setToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const bootDoneRef = useRef(false);
  const [rawUser, setRawUser] = useState<any>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cards, setCards] = useState<CardItem[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const isDemo = token === MOCK_TOKEN;
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  // Goals persistence across reloads
  const goalsInitRef = useRef(false);
  useEffect(() => {
    if (!goalsInitRef.current) {
      goalsInitRef.current = true;
      return;
    }
    if (goals.length > 0) localStorage.setItem('fv_mock_goals', JSON.stringify(goals));
  }, [goals]);

  const initializeGoals = useCallback(() => {
    const saved = localStorage.getItem('fv_mock_goals');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Goal[];
        if (Array.isArray(parsed) && parsed.length > 0) { setGoals(parsed); return; }
      } catch { /* ignore */ }
    }
    setGoals([
      { id: 'g-japan', name: 'Japan Trip',     target: 4000,  saved: 2680, hue: 12,  icon: 'plane',  due: 'Oct 2026' },
      { id: 'g-emerg', name: 'Emergency Fund', target: 10000, saved: 8200, hue: 158, icon: 'shield', due: 'No date' },
      { id: 'g-mac',   name: 'New MacBook',    target: 2500,  saved: 900,  hue: 265, icon: 'laptop', due: 'Mar 2026' },
      { id: 'g-car',   name: 'Car Deposit',    target: 6000,  saved: 1500, hue: 230, icon: 'car',    due: 'Jul 2027' },
    ]);
  }, []);

  const initializeCards = useCallback((first: string, last: string, wId: string) => {
    setCards([
      {
        id: 'card-1', name: 'Everyday Checking', kind: 'physical', network: 'Visa',
        last4: '4182', number: '4182 7771 0377 4182', cvv: '428',
        holder: `${first} ${last}`, exp: '05/31', frozen: false,
        scheme: 'metal', walletId: wId, monthSpend: 712.80, limit: 2000,
      },
      {
        id: 'card-2', name: 'Travel Multi-Currency', kind: 'virtual', network: 'Mastercard',
        last4: '9912', number: '5412 9900 0011 9912', cvv: '831',
        holder: `${first} ${last}`, exp: '11/27', frozen: false,
        scheme: 'cyan', walletId: wId, monthSpend: 214.00, limit: 3000,
      }
    ]);
  }, []);

  // --- UI state ---
  const [compact, setCompact] = useState(window.innerWidth < 768 || isMobileMode);
  const [vw, setVw] = useState(window.innerWidth);
  const [vh, setVh] = useState(window.innerHeight);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositWalletId, setDepositWalletId] = useState('');
  const [depositAmt, setDepositAmt] = useState('');
  const [depositLoading, setDepositLoading] = useState(false);

  // --- Theme state (restored from localStorage, see src/theme.ts) ---
  const [theme, setThemeState] = useState<ThemeConfig>(loadTheme);

  // --- Toast ---
  const [toast, setToast] = useState<ToastData | null>(null);
  const toastRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- Notifications ---
  const [notifications, setNotifications] = useState<Array<{title:string;body:string;type:string;time:string}>>([]);

  // --- WebSocket ---
  const wsRef = useRef<WebSocket | null>(null);

  // Responsive listener
  useEffect(() => {
    const onResize = () => {
      setCompact(window.innerWidth < 768 || isMobileMode);
      setVw(window.innerWidth);
      setVh(window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isMobileMode]);

  // Apply + persist theme on change
  useEffect(() => { applyTheme(theme); saveTheme(theme); }, [theme]);

  // fire = show toast + add notification
  const fire = useCallback((title: string, body: string, type: string = 'info') => {
    const td = { title, body, type: type as ToastData['type'], id: Date.now() };
    setToast(td);
    if (toastRef.current) clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(null), 3500);
    setNotifications(prev => [{
      title, body,
      type: type as any,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }, ...prev.slice(0, 19)]);
  }, []);

  // --- Fetch helpers ---
  const fetchWallets = useCallback(async () => {
    try {
      const res = await fetch('/api/wallets', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setWallets(await res.json());
    } catch { /* stay with current wallets */ }
  }, [token]);

  const fetchTransactions = useCallback(async () => {
    try {
      const res = await fetch('/api/transactions', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setTransactions(await res.json());
    } catch { /* stay with current */ }
  }, [token]);

  const fetchCards = useCallback(async () => {
    try {
      const res = await fetch('/api/cards', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setCards(await res.json());
    } catch { /* stay with current */ }
  }, [token]);

  const fetchGoals = useCallback(async () => {
    try {
      const res = await fetch('/api/goals', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        setGoals(data);
        localStorage.setItem('fv_mock_goals', JSON.stringify(data));
      }
    } catch { /* stay with current */ }
  }, [token]);

  const fetchBeneficiaries = useCallback(async () => {
    try {
      const res = await fetch('/api/beneficiaries', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setBeneficiaries(await res.json());
    } catch { /* offline — screen falls back to demo contacts */ }
  }, [token]);

  // Offline demo session
  const setupMockSession = useCallback(() => {
    const fakeUser = { id: 'mock-u', email: 'tom@finvault.com', accountType: 'personal', profile: { firstName: 'Tom', lastName: 'Bomeke' } };
    setRawUser(fakeUser);
    setWallets([
      { id: 'mock-wallet-eur', iban: 'BE89 3770 0771 9941', currency: 'EUR', type: 'checking', balance: 4182.55, interestRate: 0, name: 'Everyday' },
      { id: 'mock-wallet-sav', iban: 'BE12 3456 7890 1234', currency: 'EUR', type: 'savings',  balance: 8200.00, interestRate: 0.025, name: 'Savings Vault' },
    ]);
    setTransactions([
      { id: 'tx-1', senderWalletId: null, receiverWalletId: 'mock-wallet-eur', amount: 3200, currency: 'EUR', status: 'confirmed', type: 'deposit', description: 'Monthly salary — Acme Corp', createdAt: new Date(Date.now() - 86400000 * 3).toISOString() },
      { id: 'tx-2', senderWalletId: 'mock-wallet-eur', receiverWalletId: null, amount: 89.99, currency: 'EUR', status: 'confirmed', type: 'transfer', description: 'Albert Heijn', createdAt: new Date(Date.now() - 86400000 * 2).toISOString() },
      { id: 'tx-3', senderWalletId: 'mock-wallet-eur', receiverWalletId: null, amount: 32.50, currency: 'EUR', status: 'confirmed', type: 'transfer', description: 'Uber — Brussels', createdAt: new Date(Date.now() - 86400000).toISOString() },
      { id: 'tx-4', senderWalletId: 'mock-wallet-eur', receiverWalletId: null, amount: 9.99,  currency: 'EUR', status: 'confirmed', type: 'transfer', description: 'Spotify Premium', createdAt: new Date(Date.now() - 3600000 * 4).toISOString() },
      { id: 'tx-5', senderWalletId: null, receiverWalletId: 'mock-wallet-eur', amount: 250,   currency: 'EUR', status: 'confirmed', type: 'deposit',  description: 'Invoice payment — Client XYZ', createdAt: new Date(Date.now() - 3600000).toISOString() },
    ]);
    initializeCards('Tom', 'Bomeke', 'mock-wallet-eur');
    initializeGoals();
    setAuthLoading(false);
    fire('Demo mode active', 'Backend offline — showing demo data.', 'info');
  }, [fire, initializeCards, initializeGoals]);

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch('/api/users/profile', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        setRawUser(data);
        fetchWallets();
        fetchTransactions();
        fetchCards();
        fetchGoals();
        fetchBeneficiaries();
        setAuthLoading(false);
      } else if (token === MOCK_TOKEN && res.status !== 401) {
        setupMockSession(); // the dev proxy answers 5xx when the backend is down
      } else if (res.status === 401) {
        // Expired access token → silent refresh instead of a logout (#3).
        const fresh = await tryRefreshSession();
        if (fresh && fresh !== token) { setToken(fresh); return; }
        clearSession();
        setToken(null);
        setAuthLoading(false);
      } else {
        clearSession();
        setToken(null);
        setAuthLoading(false);
      }
    } catch {
      if (token === MOCK_TOKEN) { setupMockSession(); return; }
      // A real customer never sees demo data in place of their own.
      setAuthError(UNREACHABLE);
      setAuthLoading(false);
    }
  }, [token, fetchWallets, fetchTransactions, fetchCards, fetchGoals, setupMockSession]);

  // Connect WebSocket
  const connectWs = useCallback(() => {
    if (!token || !rawUser) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.port === '3000' ? 'localhost:8000' : window.location.host;
    try {
      const ws = new WebSocket(`${protocol}//${host}?token=${token}`);
      wsRef.current = ws;
      ws.onmessage = (e) => {
        try {
          const { event: { type, payload } } = JSON.parse(e.data);
          if (type === 'balance.updated') {
            setWallets(prev => prev.map(w => w.id === payload.walletId ? { ...w, balance: payload.balance } : w));
            fire('Balance updated', `New balance: ${money(payload.balance)}`, 'success');
          } else if (type === 'payment.confirmed') {
            fire('Payment confirmed', `Ref: ${payload.reference}`, 'success');
            fetchTransactions();
            fetchWallets();
          }
        } catch { /* ignore */ }
      };
    } catch { /* ignore ws failure */ }
  }, [token, rawUser, fire, fetchTransactions, fetchWallets]);

  // Boot: restore the session from the persisted refresh token (or the demo
  // sentinel / a migrated legacy token) before deciding the auth state.
  useEffect(() => {
    tryRefreshSession().then(restored => {
      bootDoneRef.current = true;
      if (restored) setToken(restored);
      else setAuthLoading(false);
    });
  }, []);

  useEffect(() => {
    if (token) { fetchProfile(); return; }
    if (!bootDoneRef.current) return; // boot effect above decides the initial state
    setRawUser(null); setWallets([]); setTransactions([]); setCards([]); setGoals([]); setAuthLoading(false);
  }, [token]);

  useEffect(() => { if (rawUser && token) connectWs(); }, [rawUser, token]);

  // Auth redirects
  useEffect(() => {
    if (authLoading) return;
    const PUBLIC_PATHS = ['/', '/login'];
    if (!token || !rawUser) {
      // Redirect protected routes to login, preserving the intended destination
      if (!PUBLIC_PATHS.includes(location.pathname)) {
        navigate('/login', { replace: true, state: { from: location.pathname } });
      }
    } else if (rawUser) {
      // After login, send user to their intended destination or the dashboard
      if (location.pathname === '/login' || location.pathname === '/') {
        const from = (location.state as any)?.from;
        const dest = from && !PUBLIC_PATHS.includes(from) ? from : '/dashboard';
        navigate(dest, { replace: true });
      }
    }
  }, [token, rawUser, authLoading, location.pathname]);

  // --- Auth handlers ---
  const handleLogin = async (email: string, password: string) => {
    setAuthError(''); setAuthSuccess('');
    const DEMO_EMAILS = ['admin@finvault.com', 'tom@finvault.com'];
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await res.json();
      if (res.ok) {
        // Access token stays in memory; the rotating refresh token persists (#3).
        saveSession(data.accessToken, data.refreshToken);
        setToken(data.accessToken);
        setAuthSuccess('Welcome back!');
      } else {
        // API responded with an error — do not fall back to demo mode
        setAuthError(data.error || 'Invalid email or password.');
      }
    } catch {
      // Backend unreachable — only grant demo access to known demo accounts
      if (DEMO_EMAILS.includes(email.trim().toLowerCase())) {
        saveSession(MOCK_TOKEN);
        setToken(MOCK_TOKEN);
      } else {
        setAuthError('Server is unavailable. To explore the demo, use admin@finvault.com');
      }
    }
  };

  const handleRegister = async (firstName: string, lastName: string, email: string, password: string) => {
    setAuthError(''); setAuthSuccess('');
    try {
      const res = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, firstName, lastName, dateOfBirth: '1995-01-01', address: 'Meir 1', country: 'Belgium', accountType: 'personal' }) });
      const data = await res.json();
      if (res.ok) {
        setAuthSuccess('Account created! Please sign in.');
      } else {
        setAuthError(data.error || 'Registration failed.');
      }
    } catch {
      setAuthError('Cannot connect to registration service.');
    }
  };

  const handleLogout = () => {
    // Server-side revocation of the refresh token before wiping local state,
    // parity with mobile (#4). Best effort — offline sign-out still works.
    revokeSession();
    clearSession();
    setToken(null); setRawUser(null); setWallets([]); setTransactions([]); setCards([]); setGoals([]);
    if (wsRef.current) wsRef.current.close();
    navigate('/login', { replace: true });
  };

  // Throws on failure so the transfer screen can show an honest result (#11);
  // on success the sender balance updates immediately and the re-fetch is
  // awaited before the screen advances (#12).
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // Only the offline demo session simulates money; everyone else gets the
  // server's answer, or an honest error (#158).
  const demoMove = (from: Wallet | null, to: Wallet | null, amount: number, type: string, description: string) => {
    setWallets(prev => prev.map(w => w.id === from?.id ? { ...w, balance: w.balance - amount } : w.id === to?.id ? { ...w, balance: w.balance + amount } : w));
    setTransactions(prev => [{
      id: `demo-${Date.now()}`, senderWalletId: from?.id ?? null, receiverWalletId: to?.id ?? null,
      amount, currency: (from ?? to)?.currency ?? 'EUR', status: 'confirmed', type, description, createdAt: new Date().toISOString(),
    }, ...prev]);
  };

  const handleTransfer = async (target: { email?: string; iban?: string }, amount: number, desc: string, walletId: string, name = '') => {
    const wallet = wallets.find(w => w.id === walletId);
    if (!wallet) throw new Error('Choose an account to pay from.');
    if (amount <= 0) throw new Error('Amount must be greater than zero.');
    if (amount > wallet.balance) {
      throw new Error(`Your ${walletLabel(wallet)} balance is ${money(wallet.balance, wallet.currency)}.`);
    }
    if (isDemo) { demoMove(wallet, null, amount, 'transfer', desc); return; }
    let res: Response;
    try {
      res = await fetch('/api/transactions/transfer', { method: 'POST', headers: auth, body: JSON.stringify({ senderWalletId: walletId, receiverEmail: target.email, receiverIban: target.iban, receiverName: name || undefined, amount, description: desc }) });
    } catch {
      throw new Error('FinVault could not be reached. Check Activity before you try again.');
    }
    if (!res.ok) throw new Error(await errorText(res, 'The payment was not made. Please try again.'));
    fetchBeneficiaries(); // the backend auto-upserts the payee (#25)
    await Promise.all([fetchWallets(), fetchTransactions()]);
  };

  /** Verification of Payee before sending (#147); null when it can't be checked. */
  const checkPayee = async (target: { email?: string; iban?: string }, name: string): Promise<PayeeCheck | null> => {
    if (isDemo) return null;
    const q = new URLSearchParams({ name, ...(target.iban ? { iban: target.iban } : { email: target.email || '' }) });
    try {
      const res = await fetch(`/api/transactions/payee-check?${q}`, { headers: auth });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };

  const handleRequest = async (email: string, amount: number, desc: string): Promise<boolean> => {
    if (isDemo) { fire('Not available in the demo', 'Sign in to a real account to send requests.', 'info'); return false; }
    try {
      const res = await fetch('/api/invoices/payment-requests', {
        method: 'POST', headers: auth,
        body: JSON.stringify({ recipientEmail: email, amount, description: desc || 'Payment request', currency: 'EUR' }),
      });
      if (!res.ok) { fire('Request not sent', await errorText(res, 'Please try again.'), 'error'); return false; }
      fire('Request sent', `${email} was asked for ${money(amount)}.`, 'success');
      return true;
    } catch {
      fire('Request not sent', UNREACHABLE, 'error');
      return false;
    }
  };

  const handleDeposit = async () => {
    const amt = parseFloat(depositAmt);
    const wallet = wallets.find(w => w.id === depositWalletId) || wallets[0];
    if (!(amt > 0) || !wallet) return;
    setDepositLoading(true);
    try {
      if (isDemo) demoMove(null, wallet, amt, 'deposit', 'Cash deposit');
      else {
        const res = await fetch('/api/wallets/deposit', { method: 'POST', headers: auth, body: JSON.stringify({ walletId: wallet.id, amount: amt }) });
        if (!res.ok) { fire('Top-up not made', await errorText(res, 'Please try again.'), 'error'); return; }
        fetchWallets();
        fetchTransactions();
      }
      fire('Topped up', `${money(amt, wallet.currency)} added to ${walletLabel(wallet)}.`, 'success');
      setDepositAmt('');
      setDepositOpen(false);
    } catch {
      fire('Top-up not made', UNREACHABLE, 'error');
    } finally {
      setDepositLoading(false);
    }
  };

  /** True when the money moved, so the sheet can stay open otherwise. */
  const handleOwnTransfer = async (fromWalletId: string, toWalletId: string, amount: number, description: string): Promise<boolean> => {
    const fromWallet = wallets.find(w => w.id === fromWalletId);
    const toWallet   = wallets.find(w => w.id === toWalletId);
    if (!fromWallet || !toWallet) { fire('Error', 'Account not found.', 'warn'); return false; }
    try {
      if (isDemo) demoMove(fromWallet, toWallet, amount, 'transfer', description);
      else {
        const res = await fetch('/api/transactions/own-transfer', { method: 'POST', headers: auth, body: JSON.stringify({ fromWalletId, toWalletId, amount, description }) });
        if (!res.ok) { fire('Transfer not made', await errorText(res, 'Please try again.'), 'error'); return false; }
        const result = await res.json();
        setWallets(prev => prev.map(w => w.id === fromWalletId ? { ...w, balance: result.fromBalance } : w.id === toWalletId ? { ...w, balance: result.toBalance } : w));
        setTransactions(prev => [result.transaction, ...prev]);
      }
      fire('Money moved', `${money(amount, fromWallet.currency)} is now in ${walletLabel(toWallet)}.`, 'success');
      return true;
    } catch {
      fire('Transfer not made', UNREACHABLE, 'error');
      return false;
    }
  };

  const handleUpgradePlan = async (newPlan: string) => {
    if (!token || isDemo) {
      setRawUser((prev: any) => prev ? { ...prev, plan: newPlan } : null);
      fire('Success', `Welcome to FinVault ${newPlan}! Your new perks are live.`, 'success');
      return;
    }
    try {
      const res = await fetch('/api/users/plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: newPlan })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // The server charges the checking account (#119); 402 = declined.
        fire('Plan not changed', body.error || 'Your plan could not be changed.', 'warn');
        return;
      }
      setRawUser((prev: any) => ({ ...prev, ...body }));
      fire(`Welcome to FinVault ${newPlan}`, body.charged > 0 ? `${money(body.charged)} was charged to your checking account.` : 'No charge today.', 'success');
      if (body.charged > 0) { fetchWallets(); fetchTransactions(); }
    } catch (e: any) {
      fire('Error', 'Failed to change plan: ' + e.message, 'error');
    }
  };

  // Build derived data
  const firstName = rawUser?.profile?.firstName || rawUser?.firstName || 'Tom';
  const lastName  = rawUser?.profile?.lastName  || rawUser?.lastName  || 'Bomeke';
  const email     = rawUser?.email || 'tom@finvault.com';
  const appData   = buildMockData(firstName, lastName, email, wallets, transactions, cards, goals, rawUser?.plan || 'Standard');

  const searchable = useMemo(() => ({ payees: beneficiaries, wallets, transactions }), [beneficiaries, wallets, transactions]);

  // --- Route → Screen ---
  const renderScreen = () => {
    // Account dashboard: 'account:walletId'
    if (route.startsWith('account:')) {
      const walletId = route.replace('account:', '');
      return (
        <ScreenAccountDashboard
          walletId={walletId}
          compact={compact}
          navigate={setRoute}
          data={appData}
          onOwnTransfer={handleOwnTransfer}
          fire={fire}
        />
      );
    }
    switch (route) {
      case 'overview':
        return <ScreenOverview compact={compact} navigate={setRoute} data={appData} onTopup={() => setDepositOpen(true)} />;
      case 'transactions':
        return <ScreenTransactions compact={compact} data={appData} onExport={() => fire('Export complete', 'Your CSV download has started.', 'success')} />;
      case 'transfer':
        return <ScreenTransfer compact={compact} navigate={setRoute} fire={fire} data={appData} beneficiaries={beneficiaries} onTransfer={handleTransfer} checkPayee={checkPayee} onRequest={handleRequest} />;
      case 'cards':
        return <ScreenCards compact={compact} data={appData} fire={fire} cards={cards} setCards={setCards} token={token} navigate={setRoute} />;
      case 'analytics':
        return <ScreenAnalytics compact={compact} data={appData} token={isDemo ? null : token} navigate={setRoute} />;
      case 'savings':
        return <ScreenSavings compact={compact} fire={fire} goals={goals} setGoals={setGoals} wallets={wallets} setWallets={setWallets} setTransactions={setTransactions} token={token} />;
      case 'settings':
        return (
          <ScreenSettings
            compact={compact}
            theme={theme}
            setTheme={(t) => { if (typeof t === 'object') setThemeState(t); }}
            fire={fire}
            openUpgrade={() => setUpgradeOpen(true)}
            onLogout={handleLogout}
            data={appData}
            navigate={setRoute}
          />
        );
      case 'scheduled-payments':
        return <ScreenScheduledPayments compact={compact} token={token!} navigate={setRoute} wallets={wallets} fire={fire} />;
      case 'budgets':
        return <ScreenBudgets compact={compact} token={token!} navigate={setRoute} fire={fire} />;
      case 'notifications':
        return <ScreenNotifications compact={compact} token={token!} navigate={setRoute} fire={fire} />;
      case 'security':
        return <ScreenSecurityCenter compact={compact} token={token!} navigate={setRoute} fire={fire} onPasswordChanged={(at, rt) => { setToken(at); saveSession(at, rt); }} />;
      case 'mandates':
        return <ScreenMandates compact={compact} token={token!} navigate={setRoute} fire={fire} />;
      case 'fx-exchange':
        return <ScreenFxExchange compact={compact} token={token!} navigate={setRoute} wallets={wallets} fire={fire} onRefresh={async () => { await Promise.all([fetchWallets(), fetchTransactions()]); }} />;
      case 'invoices':
        return <ScreenInvoices compact={compact} token={token!} navigate={setRoute} fire={fire} onPaid={() => { fetchWallets(); fetchTransactions(); }} />;
      case 'disputes':
        return <ScreenDisputes compact={compact} token={token!} transactions={transactions} navigate={setRoute} fire={fire} />;
      default:
        return <ScreenOverview compact={compact} navigate={setRoute} data={appData} onTopup={() => setDepositOpen(true)} />;
    }
  };

  // Loading screen while verifying token
  if (authLoading) {
    const loader = (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', flexDirection: 'column', gap: 20 }}>
        <div style={{ width: 44, height: 44, borderRadius: 'var(--r)', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'fvPop .5s cubic-bezier(.22,.9,.3,1)' }}>
          <Icon name="shield" size={24} style={{ color: 'var(--on-accent)' }} />
        </div>
        <div className="shimmer" style={{ width: 120, height: 6, borderRadius: 99 }} />
      </div>
    );
    if (isMobileMode) {
      const scale = Math.min(1, (vh - 36) / 874, (vw - 24) / 402);
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, background: 'var(--bg-grad)' }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'center' }}>
            <IOSDevice dark={theme.mode === 'dark'} width={402} height={874}>{loader}</IOSDevice>
          </div>
        </div>
      );
    }
    return loader;
  }

  // Auth gate
  if (!token || !rawUser) {
    // Show the marketing landing page at root (desktop only — not inside the mobile frame)
    if (location.pathname === '/' && !isMobileMode) {
      return (
        <ScreenLanding
          onGetStarted={() => navigate('/login', { state: { register: true } })}
          onLogin={() => navigate('/login')}
        />
      );
    }

    const initialMode: 'login' | 'register' = (location.state as any)?.register ? 'register' : 'login';
    const loginScreen = (
      <ScreenAuth
        compact={compact}
        onLogin={handleLogin}
        onRegister={handleRegister}
        authError={authError}
        authSuccess={authSuccess}
        initialMode={initialMode}
      />
    );
    if (isMobileMode) {
      const scale = Math.min(1, (vh - 36) / 874, (vw - 24) / 402);
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, background: 'var(--bg-grad)' }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'center' }}>
            <IOSDevice dark={theme.mode === 'dark'} width={402} height={874}>
              <div style={{ width: 402, minHeight: '100%', paddingTop: 36, background: 'var(--bg)', color: 'var(--text)' }}>{loginScreen}</div>
            </IOSDevice>
          </div>
        </div>
      );
    }
    return <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>{loginScreen}</div>;
  }

  const depositSheet = (
    <Sheet open={depositOpen} onClose={() => setDepositOpen(false)} title="Top up your account" mobile={compact}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap)' }}>
        <p style={{ color: 'var(--text-2)', fontSize: '0.92rem' }}>Add funds to your account instantly.</p>
        
        <label className="label">Destination Account</label>
        <select 
          className="field" 
          value={depositWalletId || (wallets[0]?.id || '')} 
          onChange={e => setDepositWalletId(e.target.value)}
          style={{ width: '100%', padding: '10px', borderRadius: 'var(--r-sm)', background: 'var(--surface-2)', color: 'var(--text)', border: '1px solid var(--line)' }}
        >
          {wallets.filter(w => w.currency === 'EUR').map(w => (
            <option key={w.id} value={w.id}>
              {walletLabel(w)} ({w.currency} - {w.iban.substring(w.iban.length - 4)})
            </option>
          ))}
        </select>

        <label className="label">Amount</label>
        <input className="field num" autoFocus value={depositAmt} onChange={e => setDepositAmt(e.target.value.replace(',', '.').replace(/[^0-9.]/g, ''))} placeholder="0.00" style={{ textAlign: 'center', fontSize: '1.5rem', fontWeight: 700 }} />
        <div style={{ display: 'flex', gap: 8 }}>
          {[50, 100, 250, 500].map(v => (
            <button key={v} onClick={() => setDepositAmt(String(v))} className="chip" style={{ flex: 1, justifyContent: 'center', cursor: 'pointer', padding: '9px 0' }}>€{v}</button>
          ))}
        </div>
        <button className="btn btn-primary btn-block" onClick={handleDeposit} disabled={depositLoading || !parseFloat(depositAmt)}>
          {depositLoading ? 'Processing…' : `Add ${depositAmt ? money(parseFloat(depositAmt)) : 'funds'}`}
        </button>
      </div>
    </Sheet>
  );

  const appContent = (
    <Shell
      route={route}
      setRoute={setRoute}
      compact={compact}
      onLogout={handleLogout}
      fire={fire}
      toast={toast}
      upgradeOpen={upgradeOpen}
      openUpgrade={() => setUpgradeOpen(true)}
      closeUpgrade={() => setUpgradeOpen(false)}
      user={{ firstName, lastName, initials: `${firstName[0]}${lastName[0]}`.toUpperCase(), plan: `FinVault ${rawUser?.plan || 'Standard'}` }}
      notifications={notifications as any}
      embedded={isMobileMode}
      onUpgrade={handleUpgradePlan}
      searchable={searchable}
    >
      {renderScreen()}
    </Shell>
  );

  if (isMobileMode) {
    const scale = Math.min(1, (vh - 36) / 874, (vw - 24) / 402);
    return (
      <>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, background: 'var(--bg-grad)' }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'center' }}>
            <IOSDevice dark={theme.mode === 'dark'} width={402} height={874}>
              <div style={{ width: 402, minHeight: '100%', background: 'var(--bg)', color: 'var(--text)' }}>{appContent}</div>
            </IOSDevice>
          </div>
        </div>
        {depositSheet}
      </>
    );
  }

  return (
    <>
      {appContent}
      {depositSheet}
    </>
  );
}
