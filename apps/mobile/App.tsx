import React, { useState, useCallback, useEffect, useRef, Component } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, StatusBar, TextInput, Alert, Platform, BackHandler, AppState, Linking } from 'react-native';
import { ScreenAuth } from './src/screens/ScreenAuth';
import { ScreenOverview } from './src/screens/ScreenOverview';
import { ScreenTransactions } from './src/screens/ScreenTransactions';
import { ScreenTransfer, type ReferenceRequest } from './src/screens/ScreenTransfer';
import { ScreenCards } from './src/screens/ScreenCards';
import { ScreenSavings } from './src/screens/ScreenSavings';
import { ScreenAnalytics } from './src/screens/ScreenAnalytics';
import { ScreenSettings } from './src/screens/ScreenSettings';
import { ScreenAccountDashboard } from './src/screens/ScreenAccountDashboard';
import { ScreenScheduledPayments } from './src/screens/ScreenScheduledPayments';
import { ScreenBudgets } from './src/screens/ScreenBudgets';
import { ScreenNotifications } from './src/screens/ScreenNotifications';
import { ScreenSecurityCenter } from './src/screens/ScreenSecurityCenter';
import { ScreenMandates } from './src/screens/ScreenMandates';
import { ScreenFxExchange } from './src/screens/ScreenFxExchange';
import { ScreenInvoices } from './src/screens/ScreenInvoices';
import { ScreenDisputes } from './src/screens/ScreenDisputes';
import { ScreenHub } from './src/screens/ScreenHub';
import { ScreenTransactionDetail } from './src/screens/ScreenTransactionDetail';
import { Shell } from './src/components/Shell';
import { SearchOverlay } from './src/components/SearchOverlay';
import { money, Avatar } from './src/components/UI';
import { txTitle } from './src/components/TxRow';
import { buildSnapshot, linkRoute } from './src/lib/widget';
import { clearWidgets, updateWidgets, widgetColors } from './src/widgets';
import { MobileSheet } from './src/components/MobileExtras';
import { SheetDepthView } from './src/components/Motion';
import { ToastHost, useToasts } from './src/components/Toast';
import { Icon } from './src/components/Icon';
import { saveSession, loadSession, clearSession, tryRefreshSession, revokeSession } from './src/session';
import { isBiometricAvailable, authenticateBiometric, biometricLabel } from './src/biometrics';
import {
  loadAccounts, rememberAccount, patchAccount, forgetAccount, getActiveEmail,
  storeBiometricCredential, readBiometricCredential, biometricDeviceId, clearBiometricCredential, thisDeviceName,
} from './src/accounts';
import { findAccount, initialsOf, type SavedAccount } from './src/lib/accounts';
import { sanitizeAmountInput } from './src/lib/validate';
import { THEME, themedSheet, setAppTheme, persistThemeConfig, loadPersistedThemeConfig } from './src/theme';
import { loadPushEnabled, registerForPushNotifications, sendTokenToServer } from './src/push';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from './src/haptics';
import { SuccessOverlay } from './src/components/SuccessOverlay';
import { loadAmountsHidden, setAmountsHidden } from './src/privacy';
import { API_URL, DEMO_MODE_ENABLED, UNREACHABLE_MESSAGE } from './src/config';
import { liveAction, liveSocketUrl, reconnectDelayMs, withBalance } from './src/lib/live';
import { monthKey, monthlyCashflow, txFlow } from './src/lib/flow';
import { categorize } from './src/lib/categories';
import { parseSendArg, popRoute, pushRoute, routeBase } from './src/lib/routes';
import { authFetch, setAuthHandlers } from './src/api';
import { errorText } from './src/lib/apiError';
import { walletLabel } from './src/lib/wallets';
import type { PayeeCheck } from './src/lib/payee';

// ── Global error boundary — catches render-time crashes in production ──────────
interface EBState { error: Error | null; }
class ErrorBoundary extends Component<{ children: React.ReactNode }, EBState> {
  state: EBState = { error: null };
  static getDerivedStateFromError(e: Error): EBState { return { error: e }; }
  componentDidCatch(e: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Caught:', e.message, info.componentStack);
  }
  // Customers get a calm message and a way back (#145, B30); the message and
  // stack are for developers only. Restart remounts the app, which restores
  // the saved session, so nobody has to sign in again.
  render() {
    if (!this.state.error) return this.props.children;
    const c = THEME.colors;
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 20, fontWeight: '700', marginBottom: 8 }}>Something went wrong</Text>
        <Text style={{ color: c.text2, fontSize: 14, textAlign: 'center', marginBottom: 24, lineHeight: 20 }}>
          FinVault hit an unexpected problem. Your money is safe — restart the app to carry on.
        </Text>
        <TouchableOpacity
          onPress={() => this.setState({ error: null })}
          accessibilityRole="button"
          style={{ backgroundColor: c.accent, paddingHorizontal: 28, minHeight: 48, borderRadius: 24, justifyContent: 'center' }}
        >
          <Text style={{ color: c.onAccent, fontSize: 15, fontWeight: '700' }}>Restart</Text>
        </TouchableOpacity>
        {__DEV__ ? (
          <Text style={{ color: c.text3, fontSize: 11, textAlign: 'center', marginTop: 24 }}>
            {this.state.error.message}{'\n'}{this.state.error.stack?.slice(0, 400)}
          </Text>
        ) : null}
      </View>
    );
  }
}

export interface ThemeConfig {
  mode: 'dark' | 'light';
  accent: string;
  font: string;
  radius: string;
  density: string;
  card: string;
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

export interface Agenda {
  requests: { id: string; direction?: string; status: string; amount: number; currency?: string; description?: string; creatorEmail?: string }[];
  scheduled: { id: string; status: string; nextRunAt: string; amount: number; currency?: string; targetName?: string; targetEmail?: string | null; targetIban?: string | null }[];
  budgets: { id: string; category: string; monthlyLimit: number; currentSpend: number; alertThreshold?: number }[];
}

interface MonthlyBar {
  m: string;
  in: number;
  out: number;
}

function buildMockData(firstName: string, lastName: string, email: string, wallets: Wallet[], transactions: Transaction[], cards: CardItem[], goals: Goal[], plan = 'Metal', memberSince = ''): AppData {
  const initials = (`${firstName[0] ?? ''}${lastName[0] ?? ''}` || '?').toUpperCase();

  // 1. Calculate active wallets IDs
  const myWalletIds = new Set(wallets.map(w => w.id));

  // 2. Compute dynamic spendByCat (Money Out)
  const catSums: Record<string, { label: string; amount: number; hue: number }> = {
    groceries: { label: 'Groceries', amount: 0, hue: 130 },
    dining:    { label: 'Dining',    amount: 0, hue: 28 },
    transport: { label: 'Transport', amount: 0, hue: 230 },
    shopping:  { label: 'Shopping',  amount: 0, hue: 320 },
    subs:      { label: 'Subs',      amount: 0, hue: 300 },
    bills:     { label: 'Bills',     amount: 0, hue: 200 },
    travel:    { label: 'Travel',    amount: 0, hue: 190 },
    other:     { label: 'Other',     amount: 0, hue: 265 },
  };

  let totalOutgoing = 0;
  // Spending by category is this calendar month's, like the totals beside it (#140).
  const thisMonth = monthKey(new Date());
  transactions.forEach(t => {
    const amt = typeof t.amount === 'number' ? t.amount : parseFloat(String(t.amount)) || 0;
    // A move between my own wallets is not spending (#142).
    if (monthKey(new Date(t.createdAt)) === thisMonth && txFlow(t, myWalletIds) === 'out') {
      totalOutgoing += amt;
      // Whole-word matching, shared with Analytics (#140).
      const { cat } = categorize(t.description);
      catSums[cat].amount += amt;
    }
  });

  const spendByCat: SpendCat[] = Object.entries(catSums)
    .map(([cat, val]) => ({ cat, ...val }))
    .filter(c => c.amount > 0);

  if (spendByCat.length === 0) {
    spendByCat.push({ cat: 'other', label: 'Other', amount: 0, hue: 265 });
  }

  // 3. Monthly cash flow (in vs out), keyed by year-month; own-account moves left out (#142).
  const monthly: MonthlyBar[] = monthlyCashflow(transactions, myWalletIds, new Date());

  // 4. Balance Trend — deterministic, reconstructed from monthly cashflow
  const currentBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const balanceTrend: number[] = [Math.max(0, Math.round(currentBalance))];
  let runBal = currentBalance;
  for (let i = monthly.length - 1; i >= 0; i--) {
    runBal -= monthly[i].in - monthly[i].out;
    balanceTrend.unshift(Math.max(0, Math.round(runBal)));
  }

  // Elevated goals state passed down

  return {
    user: { firstName, lastName, email, initials, plan: `FinVault ${plan}`, memberSince },
    wallets, transactions, cards, goals, spendByCat, monthly, balanceTrend,
  };
}

// ---- Plan upgrade bottom sheet ----
// Display copy only: the server owns the prices and decides what is charged
// (services/account-service/src/billing.ts, #119).
const PLANS = [
  { name: 'Standard', price: '€0',     tag: 'Free',       feats: ['1 card', '€200/mo free ATM', 'P2P transfers'] },
  { name: 'Metal',    price: '€9.99',  tag: 'Popular',    feats: ['3 cards', '€2,000/mo free ATM', 'Priority support'] },
  { name: 'Metal+',   price: '€16.99', tag: 'Best value', feats: ['Unlimited cards', 'Unlimited ATM', 'Travel insurance', '3% savings APY'] },
];

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function UpgradePlanSheet({ open, onClose, currentPlan, renewsAt, onUpgrade }: {
  open: boolean;
  onClose: () => void;
  currentPlan: string;
  renewsAt?: string | null;
  onUpgrade: (p: string) => Promise<boolean>;
}) {
  const [sel, setSel] = React.useState(currentPlan);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => { if (open) { setSel(currentPlan); setBusy(false); } }, [open, currentPlan]);

  const selPlan = PLANS.find(p => p.name === sel);
  const curPlan = PLANS.find(p => p.name === currentPlan);
  const isPaid = (n: string) => n !== 'Standard';
  let note = '';
  if (sel === currentPlan) {
    note = isPaid(currentPlan) && renewsAt
      ? `Renews on ${shortDate(renewsAt)} for ${curPlan?.price}, charged to your Everyday account.`
      : isPaid(currentPlan) ? 'You are not being billed for this plan.' : 'Free, no monthly charge.';
  } else if (sel === 'Standard') {
    note = 'Switches now and stops monthly charges. The rest of this month is not refunded.';
  } else if (isPaid(currentPlan) && renewsAt && new Date(renewsAt).getTime() > Date.now()) {
    note = `You pay only the difference until ${shortDate(renewsAt)}, then ${selPlan?.price} a month.`;
  } else {
    note = `${selPlan?.price} is charged today from your Everyday account, then every month. Cancel anytime by switching to Standard.`;
  }

  const confirm = async () => {
    if (sel === currentPlan) { onClose(); return; }
    setBusy(true);
    const ok = await onUpgrade(sel);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <MobileSheet open={open} onClose={onClose} title="Choose your plan">
      <View style={{ gap: 10 }}>
        {PLANS.map(p => {
          const active = sel === p.name;
          const isCurrent = p.name === currentPlan;
          return (
            <TouchableOpacity
              key={p.name}
              onPress={() => { if (sel !== p.name) haptic.select(); setSel(p.name); }}
              style={[upgStyles.planCard, active ? upgStyles.planCardActive : null]}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${p.name} plan, ${p.price} per month${isCurrent ? ', current plan' : ''}`}
            >
              <View style={upgStyles.planHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[upgStyles.planName, active ? upgStyles.planNameActive : null]}>{p.name}</Text>
                  {isCurrent && <View style={upgStyles.chip}><Text style={upgStyles.chipTxt}>Current</Text></View>}
                </View>
                <Text style={[upgStyles.planPrice, active ? upgStyles.planNameActive : null]}>{p.price}<Text style={upgStyles.planPer}>/mo</Text></Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {p.feats.map(f => (
                  <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Icon name="check" size={11} color={active ? THEME.colors.accent : THEME.colors.text3} />
                    <Text style={upgStyles.feat}>{f}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>
          );
        })}
        <View style={upgStyles.noteRow} accessibilityLiveRegion="polite">
          <Icon name="info" size={14} color={THEME.colors.text2} />
          <Text style={upgStyles.note}>{note}</Text>
        </View>
        <TouchableOpacity
          style={[upgStyles.confirmBtn, sel === currentPlan ? upgStyles.confirmBtnMuted : null, busy && { opacity: 0.6 }]}
          onPress={confirm}
          disabled={busy}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
        >
          <Text style={[upgStyles.confirmTxt, sel === currentPlan && upgStyles.confirmTxtMuted]}>
            {busy ? 'Processing…' : sel === currentPlan ? 'Keep current plan' : isPaid(sel) ? `Pay & switch to ${sel}` : 'Switch to Standard'}
          </Text>
        </TouchableOpacity>
      </View>
    </MobileSheet>
  );
}

const upgStyles = themedSheet(() => StyleSheet.create({
  planCard: {
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: 14,
    padding: 14,
  },
  planCardActive: {
    borderColor: THEME.colors.accentLine,
    backgroundColor: THEME.colors.accentSoft,
  },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planName: { fontSize: 16, fontWeight: 'bold', color: THEME.colors.text2 },
  planNameActive: { color: THEME.colors.accent },
  planPrice: { fontSize: 16, fontWeight: 'bold', color: THEME.colors.text2 },
  planPer: { fontSize: 11, fontWeight: '400', color: THEME.colors.text3 },
  feat: { fontSize: 12, color: THEME.colors.text2 },
  noteRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: 2, marginTop: 2 },
  note: { flex: 1, fontSize: 13, lineHeight: 18, color: THEME.colors.text2 },
  chip: { backgroundColor: THEME.colors.surface, borderWidth: 1, borderColor: THEME.colors.line, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  chipTxt: { fontSize: 11, color: THEME.colors.text3, fontWeight: '600' },
  confirmBtn: { backgroundColor: THEME.colors.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  confirmBtnMuted: { backgroundColor: THEME.colors.surface2, borderWidth: 1, borderColor: THEME.colors.line },
  confirmTxt: { fontSize: 15, fontWeight: 'bold', color: THEME.colors.onAccent },
  confirmTxtMuted: { color: THEME.colors.text2 },
}));

// Root: safe-area insets (Android draws edge-to-edge since SDK 54, so the
// status and navigation bars overlap the app unless we pad for them) and the
// crash boundary.
export default function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AppContent />
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

function AppContent() {
  const insets = useSafeAreaInsets();
  // --- Auth State ---
  const [token, setToken] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(true); // true while loading the stored session
  const [rawUser, setRawUser] = useState<any>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cards, setCards] = useState<CardItem[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  // False until the first wallet fetch settles: Overview shows skeletons, not €0 (#125).
  const [walletsLoaded, setWalletsLoaded] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [pending2FA, setPending2FA] = useState<{ tempToken: string; email: string } | null>(null);
  // Saved accounts + biometric linking (#121)
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [activeEmail, setActiveEmail] = useState<string | null>(null);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioLabel, setBioLabel] = useState('Biometrics');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  // Privacy mode (#129): money() reads the module flag; this state re-renders
  // (and remounts, via the root key) the tree when it flips.
  const [hideAmounts, setHideAmounts] = useState(false);
  const [privacyLoaded, setPrivacyLoaded] = useState(false);
  useEffect(() => { loadAmountsHidden().then(v => { setHideAmounts(v); setPrivacyLoaded(true); }); }, []);
  const toggleHideAmounts = useCallback(() => {
    setHideAmounts(prev => {
      const next = !prev;
      setAmountsHidden(next);
      haptic.select();
      return next;
    });
  }, []);
  // Full-screen success moment for money moved from App-level flows (#127).
  const [success, setSuccess] = useState<{ title: string; amount: number; currency: string; detail?: string } | null>(null);
  // Remounts the sign-in screen in a given starting state (switch / add account).
  const [authEntry, setAuthEntry] = useState<{ n: number; prefillEmail?: string; startWithForm?: boolean }>({ n: 0 });
  const activeAccount = findAccount(accounts, activeEmail);
  // This phone's server-side link id for the active account (Security Center, #124).
  const [thisDeviceId, setThisDeviceId] = useState<string | null>(null);
  useEffect(() => {
    if (!activeEmail) { setThisDeviceId(null); return; }
    biometricDeviceId(activeEmail).then(setThisDeviceId);
  }, [activeEmail, accounts]);

  // The server unlinked this phone (revoked here, or every phone after a
  // password change): drop the local credential so the UI tells the truth.
  const forgetLocalBiometricLink = async () => {
    if (!activeEmail) return;
    await clearBiometricCredential(activeEmail);
    setAccounts(await patchAccount(activeEmail, { biometric: false }));
  };
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [bioPromptOpen, setBioPromptOpen] = useState(false);

  const initializeGoals = useCallback(() => {
    setGoals([
      { id: 'g-japan', name: 'Japan Trip',     target: 4000,  saved: 2680, hue: 12,  icon: 'plane',  due: 'Oct 2026' },
      { id: 'g-emerg', name: 'Emergency Fund', target: 10000, saved: 8200, hue: 158, icon: 'shield', due: 'No date' },
      { id: 'g-mac',   name: 'New MacBook',    target: 2500,  saved: 900,  hue: 265, icon: 'laptop', due: 'Mar 2026' },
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

  // --- Navigation & Overlays ---
  // Route history (#144): back follows where you came from (lib/routes.ts).
  const [history, setHistory] = useState<string[]>(['overview']);
  const route = history[history.length - 1];
  const setRoute = useCallback((next: string) => setHistory(h => pushRoute(h, next)), []);
  const goBack = useCallback(() => setHistory(h => popRoute(h) ?? h), []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositWalletId, setDepositWalletId] = useState('');
  const [depositAmt, setDepositAmt] = useState('');
  const [depositLoading, setDepositLoading] = useState(false);
  const [theme, setTheme] = useState<ThemeConfig>({
    mode: 'dark', accent: 'emerald', font: 'grotesk', radius: 'soft', density: 'regular', card: 'elevated'
  });

  // Apply the palette mutation *before* the state update so the very next
  // render (and the themedSheet rebuilds) already see the new colors.
  const applyAndSetTheme = useCallback((t: ThemeConfig) => {
    setAppTheme({ mode: t.mode, accent: t.accent });
    persistThemeConfig(t as any);
    setTheme(t);
  }, []);

  // Restore the persisted theme on boot.
  useEffect(() => {
    loadPersistedThemeConfig<ThemeConfig>().then(cfg => {
      if (cfg) {
        setAppTheme({ mode: cfg.mode, accent: cfg.accent });
        setTheme(prev => ({ ...prev, ...cfg }));
      }
    });
  }, []);

  // Home-screen widgets (#160, #161): redrawn when their figures, privacy mode
  // or the theme change, and emptied whenever nobody is signed in. Waits for the
  // saved privacy choice, so hidden amounts are never drawn in the clear.
  useEffect(() => {
    if (restoring || !privacyLoaded) return;
    if (!token) { clearWidgets(); return; }
    if (!wallets.length) return;
    const t = setTimeout(() => updateWidgets(buildSnapshot({
      wallets, transactions, colors: widgetColors(), now: new Date(), title: txTitle,
      money: (value, currency, signed) => money(value, currency, { signed }),
    })), 500);
    return () => clearTimeout(t);
  }, [restoring, privacyLoaded, token, wallets, transactions, hideAmounts, theme]);

  // A widget button opens its screen, after signing in when needed.
  const [link, setLink] = useState<string | null>(null);
  const [linkCount, setLinkCount] = useState(0); // remounts Send, so Scan opens the camera again
  useEffect(() => {
    const receive = (url: string | null) => { const to = linkRoute(url); if (to) setLink(to); };
    Linking.getInitialURL().then(receive).catch(() => {});
    const sub = Linking.addEventListener('url', e => receive(e.url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!link || !token) return;
    setLink(null);
    setLinkCount(n => n + 1);
    setSearchOpen(false);
    setDepositOpen(link === 'topup');
    setRoute(link === 'topup' ? 'overview' : link);
  }, [link, token, setRoute]);

  // Non-blocking toast feedback (Alert is reserved for destructive confirms).
  const { toasts, fire, dismiss } = useToasts();

  // Android hardware back: one step back through the history; on Home with
  // nothing behind it, let the OS leave the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const prev = popRoute(history);
      if (!prev) return false;
      setHistory(prev);
      return true;
    });
    return () => sub.remove();
  }, [history]);

  const setupMockSession = useCallback(() => {
    setRawUser({ id: 'mock-u', email: 'tom@finvault.com', profile: { firstName: 'Tom', lastName: 'Bomeke' } });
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
  }, [initializeCards, initializeGoals]);

  // Backend base URL + demo-mode switch live in src/config.ts (EXPO_PUBLIC_API_URL).

  // Restore the persisted session once on launch (keystore-backed). When the
  // user enabled biometric sign-in, the auto-login is gated behind the system
  // biometric prompt (#7); declining lands on the auth screen where the
  // Face ID button offers a retry.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, active, avail, label] = await Promise.all([loadAccounts(), getActiveEmail(), isBiometricAvailable(), biometricLabel()]);
        if (cancelled) return;
        setAccounts(list); setActiveEmail(active); setBioAvailable(avail); setBioLabel(label);
        const { accessToken } = await loadSession();
        if (!accessToken || cancelled) return;
        // An account with biometrics linked is locked behind the OS prompt on launch.
        if (findAccount(list, active)?.biometric) {
          if (!avail || !(await authenticateBiometric(`Unlock FinVault`))) return;
        }
        if (!cancelled) setToken(accessToken);
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const fetchWallets = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    try {
      const res = await authFetch(`${API_URL}/api/wallets`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setWallets(await res.json());
    } catch {} finally {
      setWalletsLoaded(true);
    }
  }, [token]);

  const fetchTransactions = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    try {
      const res = await authFetch(`${API_URL}/api/transactions`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setTransactions(await res.json());
    } catch {}
  }, [token]);

  // Live updates (#107): the gateway's WebSocket hub, as the web dashboard uses
  // it. Open while signed in to the backend (never in demo mode), reconnect
  // after a drop, and reload on returning to the foreground — events sent while
  // the app was in the background are not replayed.
  useEffect(() => {
    if (!token || token === 'mock-token') return;
    const url = liveSocketUrl(API_URL, token);
    if (!url) return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let stopped = false;

    const connect = () => {
      retry = null;
      if (stopped) return;
      socket = new WebSocket(url);
      socket.onopen = () => { attempt = 0; };
      socket.onmessage = (e) => {
        const action = liveAction(e.data);
        if (!action) return;
        if (action.kind === 'balance') {
          setWallets(prev => withBalance(prev, action.walletId, action.balance));
          fetchTransactions();
        } else {
          fetchWallets();
          fetchTransactions();
        }
      };
      socket.onclose = () => {
        socket = null;
        if (stopped || AppState.currentState !== 'active') return;
        retry = setTimeout(connect, reconnectDelayMs(attempt++));
      };
    };

    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      fetchWallets();
      fetchTransactions();
      if (!socket && !retry) { attempt = 0; connect(); }
    });

    connect();
    return () => {
      stopped = true;
      appState.remove();
      if (retry) clearTimeout(retry);
      socket?.close();
    };
  }, [token, fetchWallets, fetchTransactions]);

  const fetchCards = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    try {
      const res = await authFetch(`${API_URL}/api/cards`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setCards(await res.json());
    } catch {}
  }, [token]);

  const fetchGoals = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    try {
      const res = await authFetch(`${API_URL}/api/goals`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setGoals(await res.json());
    } catch {}
  }, [token]);

  const fetchBeneficiaries = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    try {
      const res = await authFetch(`${API_URL}/api/beneficiaries`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setBeneficiaries(await res.json());
    } catch {}
  }, [token]);

  const fetchNotificationCount = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    try {
      const res = await authFetch(`${API_URL}/api/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const notifs = await res.json();
        setUnreadNotifications(notifs.filter((n: any) => !n.read).length);
      }
    } catch {}
  }, [token]);

  const fetchProfile = useCallback(async () => {
    if (!token || token === 'mock-token') {
      if (token === 'mock-token' && !DEMO_MODE_ENABLED) {
        // A demo session persisted by an older build — don't show fake data in release.
        await clearSession();
        setToken(null);
        return;
      }
      setupMockSession();
      return;
    }
    try {
      const res = await authFetch(`${API_URL}/api/users/profile`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setRawUser(data);
        fetchWallets();
        fetchTransactions();
        fetchCards();
        fetchGoals();
        fetchBeneficiaries();
        fetchNotificationCount();
        loadPushEnabled().then(on => (on ? registerForPushNotifications() : null)).then(pt => { if (pt && token) sendTokenToServer(API_URL, token, pt); });
      } else {
        // Access token expired/invalid — try one silent refresh before signing out.
        const refreshed = await tryRefreshSession(API_URL);
        if (refreshed) {
          setToken(refreshed);
        } else if (refreshed === null) {
          await clearSession();
          setToken(null);
        } else if (!DEMO_MODE_ENABLED) {
          fire('Offline', UNREACHABLE_MESSAGE, 'error');
        }
      }
    } catch {
      // Network failure: keep the session (the server may be back shortly) but
      // never swap in mock data outside demo mode — it would look like real money.
      if (DEMO_MODE_ENABLED) setupMockSession();
      else fire('Offline', UNREACHABLE_MESSAGE, 'error');
    }
  }, [token, fire, fetchWallets, fetchTransactions, fetchCards, fetchGoals, fetchBeneficiaries, fetchNotificationCount]);

  useEffect(() => {
    if (token) {
      fetchProfile();
    }
  }, [token, fetchProfile]);

  // ── Signing in (#121) ────────────────────────────────────────────────────
  // Every successful sign-in goes through here: persist the session, put the
  // account on top of this phone's saved accounts, and offer to link biometrics.
  const completeSignIn = async (data: any, email: string) => {
    await saveSession(data.accessToken, data.refreshToken);
    const p = data.user?.profile;
    const name = p?.firstName ? `${p.firstName} ${p.lastName || ''}`.trim() : undefined;
    const list = await rememberAccount({ email: data.user?.email || email, name, initials: name ? initialsOf(name, email) : undefined });
    setAccounts(list);
    setActiveEmail(data.user?.email || email);
    setToken(data.accessToken);
    setAuthSuccess('Welcome back!');
    const acct = findAccount(list, data.user?.email || email);
    if (bioAvailable && acct && !acct.biometric && !acct.bioDismissed) setBioPromptOpen(true);
  };

  const handleLogin = async (email: string, pw: string) => {
    setAuthError('');
    setAuthSuccess('');
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pw })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.requires2FA) {
          setPending2FA({ tempToken: data.tempToken, email });
          setAuthSuccess('Enter your 2FA code');
          return;
        }
        await completeSignIn(data, email);
      } else {
        const errorData = await res.json().catch(() => ({}));
        setAuthError(errorData.error || errorData.message || 'Invalid credentials.');
      }
    } catch {
      // Network failure. Demo mode (dev builds) falls back to mock data;
      // release builds report the real problem instead of faking a login.
      if (!DEMO_MODE_ENABLED) {
        setAuthError(UNREACHABLE_MESSAGE);
      } else if (email === 'admin@finvault.com' || email === 'tom@finvault.com') {
        await saveSession('mock-token');
        setToken('mock-token');
        setupMockSession();
        setAuthSuccess('Welcome back (Demo mode)!');
      } else {
        setAuthError('Offline — use admin@finvault.com to log in as demo.');
      }
    }
  };

  // Biometric sign-in for one saved account: the OS prompt unlocks that
  // account's device credential from the keystore, the server trades it for a
  // session. Nothing here falls back to a stored session or demo data.
  const handleBiometricLogin = async (email: string) => {
    setAuthError('');
    setAuthSuccess('');
    const read = await readBiometricCredential(email, `Sign in as ${email}`);
    if (!read.ok) {
      if (read.reason === 'missing') {
        await clearBiometricCredential(email);
        setAccounts(await patchAccount(email, { biometric: false }));
        setAuthError(`${bioLabel} is no longer linked to ${email} on this phone (for example after adding a new fingerprint). Sign in with your password to link it again.`);
      }
      return; // cancelled: stay on the account list
    }
    try {
      const res = await fetch(`${API_URL}/api/auth/biometric/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(read.cred),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) { await completeSignIn(body, email); return; }
      if (res.status === 401) {
        // Revoked on the server (password changed, removed from another device).
        await clearBiometricCredential(email);
        setAccounts(await patchAccount(email, { biometric: false }));
      }
      setAuthError(body.error || 'Biometric sign-in failed.');
    } catch {
      setAuthError(UNREACHABLE_MESSAGE);
    }
  };

  // Links the signed-in account to this phone: server issues a device secret,
  // the keystore stores it behind the OS prompt (the "scan to link" step).
  const linkBiometric = async (): Promise<boolean> => {
    if (!token || token === 'mock-token' || !activeEmail) return false;
    try {
      const res = await authFetch(`${API_URL}/api/auth/biometric/enroll`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: thisDeviceName() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { fire(`${bioLabel} not linked`, body.error || 'Please try again.', 'warn'); return false; }
      const stored = await storeBiometricCredential(activeEmail, body, `Scan to link ${bioLabel.toLowerCase()} to ${activeEmail}`);
      if (!stored) {
        // Cancelled the scan: withdraw the credential the server just issued.
        authFetch(`${API_URL}/api/users/biometric-devices/${body.deviceId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
        fire(`${bioLabel} not linked`, 'The scan was cancelled.', 'info');
        return false;
      }
      setAccounts(await patchAccount(activeEmail, { biometric: true, bioDismissed: false }));
      fire(`${bioLabel} linked`, `Next time, sign in to ${activeEmail} with ${bioLabel.toLowerCase()}.`, 'success');
      return true;
    } catch {
      fire(`${bioLabel} not linked`, UNREACHABLE_MESSAGE, 'error');
      return false;
    }
  };

  const unlinkBiometric = async () => {
    if (!activeEmail) return;
    const deviceId = await biometricDeviceId(activeEmail);
    if (deviceId && token && token !== 'mock-token') {
      await authFetch(`${API_URL}/api/users/biometric-devices/${deviceId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    await clearBiometricCredential(activeEmail);
    setAccounts(await patchAccount(activeEmail, { biometric: false }));
    fire(`${bioLabel} unlinked`, `${activeEmail} now signs in with its password on this phone.`, 'success');
  };

  const handleToggleBiometric = async (enable: boolean) => {
    if (enable) await linkBiometric(); else await unlinkBiometric();
  };

  const handle2FAVerify = async (code: string) => {
    if (!pending2FA) return;
    setAuthError('');
    try {
      const res = await fetch(`${API_URL}/api/auth/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken: pending2FA.tempToken, code })
      });
      if (res.ok) {
        const data = await res.json();
        const email = pending2FA.email;
        setPending2FA(null);
        await completeSignIn(data, email);
      } else {
        const err = await res.json();
        setAuthError(err.error || 'Invalid 2FA code');
      }
    } catch {
      setAuthError('Verification failed — try again');
    }
  };

  const handleRegister = async (firstName: string, lastName: string, email: string, pw: string) => {
    try {
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email, password: pw })
      });
      if (res.ok) {
        setAuthSuccess('Account created successfully! Please log in.');
      } else {
        const err = await res.json();
        setAuthError(err.message || 'Registration failed.');
      }
    } catch {
      if (DEMO_MODE_ENABLED) setAuthSuccess('Account created successfully (Demo mode)!');
      else setAuthError(UNREACHABLE_MESSAGE);
    }
  };

  // Signing out ends the session; the account stays in this phone's list
  // (and keeps its biometric link) so it can be picked again.
  const handleLogout = async (entry: { prefillEmail?: string; startWithForm?: boolean } = {}) => {
    if (token && token !== 'mock-token') {
      await revokeSession(API_URL); // best-effort server-side revocation
    }
    await clearSession();
    setToken(null);
    setRawUser(null);
    setCards([]);
    setGoals([]);
    setWallets([]);
    setTransactions([]);
    setAgenda({ requests: [], scheduled: [], budgets: [] });
    setBeneficiaries([]);
    setUnreadNotifications(0);
    setWalletsLoaded(false);
    setSearchOpen(false);
    setRoute('overview');
    setAuthError('');
    setAuthSuccess('');
    setAuthEntry(e => ({ n: e.n + 1, ...entry }));
  };

  // A refreshed token replaces the old one everywhere; a refused refresh signs
  // out with a message instead of leaving a frozen app (#138).
  const logoutRef = useRef(handleLogout);
  logoutRef.current = handleLogout;
  useEffect(() => {
    setAuthHandlers({
      onToken: t => setToken(t),
      onExpired: () => {
        logoutRef.current();
        fire('Signed out', 'Your session ended. Sign in again to continue.', 'info');
      },
    });
  }, [fire]);

  // What needs attention (#154) and the Budgets screen's limits (#140): loaded
  // on Home, Hub and Insights, so a paid request or a new budget shows on return.
  const [agenda, setAgenda] = useState<Agenda>({ requests: [], scheduled: [], budgets: [] });
  const fetchAgenda = useCallback(async () => {
    if (!token || token === 'mock-token') return;
    const list = async (path: string) => {
      try {
        const res = await authFetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
        return res.ok ? await res.json() : null;
      } catch { return null; }
    };
    const [requests, scheduled, budgets] = await Promise.all([
      list('/api/invoices/payment-requests'), list('/api/scheduled-payments'), list(`/api/budgets?month=${monthKey(new Date())}`),
    ]);
    // A list that failed to load keeps what was known.
    setAgenda(prev => ({ requests: requests ?? prev.requests, scheduled: scheduled ?? prev.scheduled, budgets: budgets ?? prev.budgets }));
  }, [token]);
  useEffect(() => {
    if (route === 'overview' || route === 'hub' || route === 'analytics') fetchAgenda();
  }, [route, fetchAgenda]);

  // Account switcher (#121): one active session at a time, so switching signs
  // out of the current account and into the other — with its own biometrics
  // when linked, otherwise its password.
  const switchToAccount = async (a: SavedAccount) => {
    setSwitcherOpen(false);
    if (a.email.toLowerCase() === activeEmail?.toLowerCase()) return;
    await handleLogout(a.biometric ? {} : { prefillEmail: a.email });
    if (a.biometric) await handleBiometricLogin(a.email);
  };

  const addAnotherAccount = async () => {
    setSwitcherOpen(false);
    await handleLogout({ startWithForm: true });
  };

  const handleForgetAccount = async (email: string) => {
    setAccounts(await forgetAccount(email));
  };

  // The server charges the checking account (#119): a declined charge (402)
  // keeps the old plan and the sheet open with the reason.
  const handleUpgradePlan = async (newPlan: string): Promise<boolean> => {
    if (!token || token === 'mock-token') {
      if (!DEMO_MODE_ENABLED) return false;
      setRawUser((prev: any) => prev ? { ...prev, plan: newPlan } : null);
      fire('Plan updated (Demo)', `Welcome to FinVault ${newPlan}!`, 'success');
      return true;
    }
    try {
      const res = await authFetch(`${API_URL}/api/users/plan`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: newPlan })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        fire('Plan not changed', body.error || 'Your plan could not be changed.', 'warn');
        return false;
      }
      setRawUser((prev: any) => ({ ...prev, ...body }));
      fire(
        newPlan === 'Standard' ? 'Switched to Standard' : `Welcome to FinVault ${newPlan}`,
        body.charged > 0 ? `${money(body.charged)} was charged to your Everyday account.` : 'No charge today.',
        'success',
      );
      if (body.charged > 0) { fetchWallets(); fetchTransactions(); fetchNotificationCount(); }
      return true;
    } catch {
      fire('Plan not changed', UNREACHABLE_MESSAGE, 'error');
      return false;
    }
  };

  // Returns true on success so the screen only resets the form for real
  // transfers (#11); failures surface the backend reason as a warn toast.
  const handleTransfer = async (target: { email?: string; iban?: string }, amount: number, desc: string, walletId: string, name = ''): Promise<boolean> => {
    const wallet = wallets.find(w => w.id === walletId) || wallets[0];
    if (!wallet) return false;
    const label = name || target.email || target.iban || '';
    const cur = wallet.currency || 'EUR';

    const applyLocalDebit = () => {
      setWallets(prev => prev.map(w => w.id === walletId ? { ...w, balance: w.balance - amount } : w));
    };

    if (token && token !== 'mock-token') {
      try {
        const res = await authFetch(`${API_URL}/api/transactions/transfer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ receiverEmail: target.email, receiverIban: target.iban, amount, description: desc, senderWalletId: walletId, receiverName: name || undefined })
        });
        if (res.ok) {
          // Immediate balance feedback, then reconcile with the server (#12).
          applyLocalDebit();
          fire('Transfer completed', `${money(amount, cur)} sent to ${label}.`, 'success');
          fetchBeneficiaries(); // backend auto-upserts the payee (#25)
          await Promise.all([fetchWallets(), fetchTransactions()]);
          return true;
        } else {
          const err = await res.json();
          fire('Transfer failed', err.error || err.message || 'Could not complete transfer.', 'warn');
          return false;
        }
      } catch {
        // Network unreachable — only demo mode may simulate the transfer.
        if (!DEMO_MODE_ENABLED) {
          fire('Transfer not sent', UNREACHABLE_MESSAGE, 'error');
          return false;
        }
      }
    }

    applyLocalDebit();
    setTransactions(prev => [{
      id: Math.random().toString(), senderWalletId: walletId, receiverWalletId: null,
      amount, currency: wallet.currency, status: 'confirmed', type: 'transfer',
      description: desc, createdAt: new Date().toISOString()
    }, ...prev]);
    fire('Transfer completed (Demo)', `${money(amount, cur)} sent to ${label}.`, 'success');
    return true;
  };

  // True when the request went out. `quiet` leaves the toast to a caller that
  // sends several at once (splitting a bill, #155).
  const handleRequest = async (email: string, amount: number, desc: string, quiet = false): Promise<boolean> => {
    const say = (title: string, body: string, type: 'success' | 'error') => { if (!quiet) fire(title, body, type); };
    if (token && token !== 'mock-token') {
      try {
        const res = await authFetch(`${API_URL}/api/invoices/payment-requests`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ recipientEmail: email, amount, description: desc || 'Payment request', currency: 'EUR' }),
        });
        if (res.ok) { say('Request sent', `${email} was asked for ${money(amount)}.`, 'success'); return true; }
        say('Request not sent', await errorText(res, 'Please try again.'), 'error');
        return false;
      } catch { /* unreachable */ }
    }
    if (DEMO_MODE_ENABLED) { say('Request sent (Demo)', `${email} was asked for ${money(amount)}.`, 'success'); return true; }
    say('Request not sent', UNREACHABLE_MESSAGE, 'error');
    return false;
  };

  // The saved payee a transfer went to, for "Send again" (#155). Null when it
  // went to someone no longer saved, or the lookup failed.
  const payeeOf = useCallback(async (txId: string): Promise<Beneficiary | null> => {
    if (!token || token === 'mock-token') return null;
    try {
      const res = await authFetch(`${API_URL}/api/transactions/${encodeURIComponent(txId)}/payee`, { headers: { Authorization: `Bearer ${token}` } });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }, [token]);

  // A scanned QR whose creditor reference names an open payment request — a
  // NexusInfra top-up — pays that request, not a plain transfer (#436). Never
  // simulated in demo mode: a fake "paid" would be a fake balance change.
  const lookupReference = async (reference: string): Promise<ReferenceRequest | null> => {
    if (!token || token === 'mock-token') return null;
    try {
      const res = await authFetch(`${API_URL}/api/invoices/payment-requests/by-reference/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };

  // Verification of Payee before a send (#141); null = the check could not be made.
  const checkPayee = async (target: { email?: string; iban?: string }, name: string): Promise<PayeeCheck | null> => {
    if (!token || token === 'mock-token') return null;
    const q = new URLSearchParams({ name, ...(target.iban ? { iban: target.iban } : { email: target.email || '' }) });
    try {
      const res = await authFetch(`${API_URL}/api/transactions/payee-check?${q}`, { headers: { Authorization: `Bearer ${token}` } });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };

  const payReference = async (reference: string, amount: number): Promise<boolean> => {
    try {
      const res = await authFetch(`${API_URL}/api/invoices/payment-requests/by-reference/${encodeURIComponent(reference)}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        fire('Payment failed', body.error || 'Please try again.', 'error');
        return false;
      }
      fire('Request paid', `${money(amount)} paid.`, 'success');
      fetchWallets();
      fetchTransactions();
      return true;
    } catch {
      fire('Payment not sent', UNREACHABLE_MESSAGE, 'error');
      return false;
    }
  };

  const handleDeposit = () => {
    const val = parseFloat(depositAmt);
    if (!val || val <= 0) return;

    setDepositLoading(true);
    const selectedId = depositWalletId || wallets[0]?.id;
    const wallet = wallets.find(w => w.id === selectedId) || wallets[0];

    if (token && token !== 'mock-token') {
      authFetch(`${API_URL}/api/wallets/deposit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ amount: val, walletId: wallet.id })
      }).then(async res => {
        if (!res.ok) {
          // Real server answer (validation, limits, …) — surface it, never fake a deposit.
          const err = await res.json().catch(() => ({}));
          setDepositLoading(false);
          fire('Deposit failed', err.error || err.message || 'Could not complete the deposit.', 'warn');
          return;
        }
        if (res.ok) {
          const wName = walletLabel(wallet);
          fire('Deposit added', `${money(val, wallet.currency)} deposited into your ${wName} account.`, 'success');
          // After the sheet has closed: iOS drops a modal opened while another is dismissing.
          setTimeout(() => setSuccess({ title: 'Money added', amount: val, currency: wallet.currency || 'EUR', detail: `to ${wName}` }), 320);
          fetchWallets();
          fetchTransactions();
          setDepositLoading(false);
          setDepositAmt('');
          setDepositOpen(false);
        }
      }).catch(() => {
        if (!DEMO_MODE_ENABLED) {
          setDepositLoading(false);
          fire('Deposit failed', UNREACHABLE_MESSAGE, 'error');
          return;
        }
        // Demo fallback
        setWallets(prev => prev.map(w => w.id === wallet.id ? { ...w, balance: w.balance + val } : w));
        setTransactions(prev => [{
          id: Math.random().toString(), senderWalletId: null, receiverWalletId: wallet.id,
          amount: val, currency: wallet.currency || 'EUR', status: 'confirmed', type: 'deposit',
          description: 'Cash deposit', createdAt: new Date().toISOString()
        } as any, ...prev]);
        setDepositLoading(false);
        setDepositAmt('');
        setDepositOpen(false);
        const wName = walletLabel(wallet);
        fire('Deposit added (Demo)', `${money(val, wallet.currency)} deposited into your ${wName} account.`, 'success');
      });
      return;
    }

    setTimeout(() => {
      setWallets(prev => prev.map(w => w.id === wallet.id ? { ...w, balance: w.balance + val } : w));
      setTransactions(prev => [{
        id: Math.random().toString(), senderWalletId: null, receiverWalletId: wallet.id,
        amount: val, currency: wallet.currency || 'EUR', status: 'confirmed', type: 'deposit',
        description: 'Cash deposit', createdAt: new Date().toISOString()
      } as any, ...prev]);
      setDepositLoading(false);
      setDepositAmt('');
      setDepositOpen(false);
      const wName = walletLabel(wallet);
      fire('Deposit added (Demo)', `${money(val, wallet.currency)} deposited into your ${wName} account.`, 'success');
    }, 800);
  };

  const handleOwnTransfer = async (fromWalletId: string, toWalletId: string, amount: number, description: string): Promise<boolean> => {
    const fromWallet = wallets.find(w => w.id === fromWalletId);
    const toWallet   = wallets.find(w => w.id === toWalletId);
    if (!fromWallet || !toWallet) { fire('Account not found', 'Refresh and try again.', 'error'); return false; }

    if (token && token !== 'mock-token') {
      try {
        const res = await authFetch(`${API_URL}/api/transactions/own-transfer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ fromWalletId, toWalletId, amount, description })
        });
        if (res.ok) {
          const result = await res.json();
          setWallets(prev => prev.map(w => {
            if (w.id === fromWalletId) return { ...w, balance: result.fromBalance };
            if (w.id === toWalletId)   return { ...w, balance: result.toBalance };
            return w;
          }));
          setTransactions(prev => [result.transaction, ...prev]);
          fire('Transfer complete', `${money(amount, fromWallet.currency)} moved to ${walletLabel(toWallet)}.`, 'success');
          setTimeout(() => setSuccess({ title: 'Money moved', amount, currency: fromWallet.currency || 'EUR', detail: `to ${walletLabel(toWallet)}` }), 320);
          return true;
        } else {
          fire('Transfer failed', await errorText(res, 'Could not complete the transfer.'), 'error');
          return false;
        }
      } catch {
        if (!DEMO_MODE_ENABLED) {
          fire('Transfer not sent', UNREACHABLE_MESSAGE, 'error');
          return false;
        }
        /* demo mode: fall through to local simulation */
      }
    }

    // Local demo fallback
    setWallets(prev => prev.map(w => {
      if (w.id === fromWalletId) return { ...w, balance: w.balance - amount };
      if (w.id === toWalletId)   return { ...w, balance: w.balance + amount };
      return w;
    }));
    setTransactions(prev => [{
      id: `own-${Date.now()}`,
      senderWalletId: fromWalletId,
      receiverWalletId: toWalletId,
      amount, currency: fromWallet.currency,
      status: 'confirmed', type: 'transfer',
      description: description || `Transfer: ${walletLabel(fromWallet)} → ${walletLabel(toWallet)}`,
      createdAt: new Date().toISOString()
    } as Transaction, ...prev]);
    fire('Transfer complete (Demo)', `${money(amount, fromWallet.currency)} moved to ${walletLabel(toWallet)}.`, 'success');
    return true;
  };

  // Never someone else's name: without a profile name, use the email's local part (#140).
  const email     = rawUser?.email || activeEmail || '';
  const emailName = email.split('@')[0] ? email.split('@')[0].charAt(0).toUpperCase() + email.split('@')[0].slice(1) : 'You';
  const firstName = rawUser?.profile?.firstName || rawUser?.firstName || emailName;
  const lastName  = rawUser?.profile?.lastName  || rawUser?.lastName  || '';
  const memberSince = rawUser?.createdAt ? String(new Date(rawUser.createdAt).getFullYear()) : '';
  const appData   = buildMockData(firstName, lastName, email, wallets, transactions, cards, goals, rawUser?.plan || 'Standard', memberSince);

  const refreshHome = async () => { await Promise.all([fetchWallets(), fetchTransactions(), fetchCards(), fetchGoals(), fetchNotificationCount(), fetchAgenda()]); };
  const openTopup = (walletId?: string) => { if (walletId) setDepositWalletId(walletId); setDepositOpen(true); };

  // Draws any entry of the history, not only the current one: the stack keeps
  // the pages underneath mounted (#153).
  const renderScreen = (route: string) => {
    // Transaction detail routing: 'tx:transactionId'
    if (route.startsWith('tx:')) {
      const txId = route.replace('tx:', '');
      const tx = transactions.find(t => t.id === txId);
      if (tx) {
        return (
          <ScreenTransactionDetail
            transaction={tx}
            wallets={wallets}
            payees={beneficiaries}
            onBack={goBack}
            navigate={setRoute}
            loadPayee={payeeOf}
            onRequest={handleRequest}
            fire={fire}
          />
        );
      }
    }
    // Account dashboard routing: 'account:walletId'
    if (route.startsWith('account:')) {
      const walletId = route.replace('account:', '');
      return (
        <ScreenAccountDashboard
          walletId={walletId}
          data={appData}
          navigate={setRoute}
          onBack={goBack}
          onTopup={() => openTopup(walletId)}
          onOwnTransfer={handleOwnTransfer}
          fire={fire}
        />
      );
    }
    // `page:argument` routes (#144): `disputes:<txId>` opens the report for that
    // transaction, `transfer:request` opens Send on its Request tab.
    const routeArg = route.includes(':') ? route.slice(route.indexOf(':') + 1) : undefined;
    switch (routeBase(route)) {
      case 'hub':
        return <ScreenHub navigate={setRoute} badges={{ notifications: unreadNotifications, invoices: agenda.requests.filter(r => r.direction === 'incoming' && r.status === 'pending').length }} />;
      case 'transactions':
        return <ScreenTransactions key={route} walletId={routeArg} onBack={routeArg ? goBack : undefined} data={appData} onExport={() => fire('Export complete', 'Your transactions CSV was shared.', 'success')} navigate={setRoute} onRefresh={async () => { await Promise.all([fetchWallets(), fetchTransactions()]); }} />;
      case 'transfer': {
        const arg = parseSendArg(routeArg);
        const payee = arg.to ? beneficiaries.find(b => b.id === arg.to) : undefined;
        const again = arg.again ? transactions.find(t => t.id === arg.again) : undefined;
        return <ScreenTransfer key={`${route}#${linkCount}`} initialMode={arg.mode} openScanner={arg.scan} onBack={routeArg ? goBack : undefined}
          prefill={{
            walletId: arg.from || again?.senderWalletId || undefined,
            recipient: payee?.email || payee?.iban || undefined,
            name: payee?.name,
            amount: again ? Number(again.amount) : undefined,
            description: again?.description,
          }}
          data={appData} beneficiaries={beneficiaries} onTransfer={handleTransfer} onRequest={handleRequest} lookupReference={lookupReference} payReference={payReference} checkPayee={checkPayee} />;
      }
      case 'cards':
        return <ScreenCards data={appData} fire={fire} cards={cards} setCards={setCards} token={token} apiUrl={API_URL} navigate={setRoute} />;
      case 'analytics':
        return <ScreenAnalytics data={appData} budgets={agenda.budgets} navigate={setRoute} onBack={goBack} />;
      case 'savings':
        return <ScreenSavings onBack={goBack} data={appData} fire={fire} goals={goals} setGoals={setGoals} wallets={wallets} setWallets={setWallets} setTransactions={setTransactions} token={token} apiUrl={API_URL} />;
      case 'settings':
        return <ScreenSettings onBack={goBack} data={appData} theme={theme} setTheme={applyAndSetTheme} onLogout={() => handleLogout()} fire={fire} openUpgrade={() => setUpgradeOpen(true)} token={token} apiUrl={API_URL} navigate={setRoute}
          biometric={{ enabled: !!activeAccount?.biometric, available: bioAvailable, label: bioLabel }}
          onToggleBiometric={handleToggleBiometric}
          onSwitchAccount={() => setSwitcherOpen(true)}
          savedAccountCount={accounts.length} />;
      case 'scheduled-payments':
        return <ScreenScheduledPayments token={token} apiUrl={API_URL} wallets={wallets} fire={fire} onBack={goBack} />;
      case 'budgets':
        return <ScreenBudgets token={token} apiUrl={API_URL} fire={fire} onBack={goBack} />;
      case 'notifications':
        return <ScreenNotifications token={token} apiUrl={API_URL} fire={fire} onBack={goBack} onUnreadChange={setUnreadNotifications} />;
      case 'security':
        return <ScreenSecurityCenter token={token} apiUrl={API_URL} fire={fire} onBack={goBack} onPasswordChanged={(at, rt) => { setToken(at); saveSession(at, rt); forgetLocalBiometricLink(); }}
          thisDeviceId={thisDeviceId} onThisDeviceRevoked={forgetLocalBiometricLink} bioLabel={bioLabel} />;
      case 'mandates':
        return <ScreenMandates token={token} apiUrl={API_URL} fire={fire} onBack={goBack} />;
      case 'fx-exchange':
        return <ScreenFxExchange token={token} apiUrl={API_URL} wallets={wallets} initialWalletId={routeArg} fire={fire} onBack={goBack} onRefresh={async () => { await Promise.all([fetchWallets(), fetchTransactions()]); }} />;
      case 'invoices':
        return <ScreenInvoices token={token} apiUrl={API_URL} fire={fire} onBack={goBack} initialTab={routeArg === 'requests' ? 'requests' : 'receipts'} onPaid={() => { fetchWallets(); fetchTransactions(); fetchAgenda(); }} />;
      case 'disputes':
        return <ScreenDisputes token={token} apiUrl={API_URL} transactions={transactions} fire={fire} onBack={goBack} reportTxId={routeArg} />;
      default:
        return <ScreenOverview amountsHidden={hideAmounts} onToggleAmounts={toggleHideAmounts} loading={!walletsLoaded && !!token && token !== 'mock-token'} navigate={setRoute} data={appData} agenda={agenda} onTopup={openTopup} onRefresh={refreshHome} />;
    }
  };

  return (
    // Key forces a clean remount on theme switch so every component re-reads
    // the mutated THEME object (inline styles + themedSheet proxies).
    <View key={`${theme.mode}-${theme.accent}-${hideAmounts ? 'h' : 'v'}`} style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle={THEME.statusBarStyle} backgroundColor={THEME.colors.bg} />

      {/* Session restore splash, Auth screen, or Main application shell.
          SheetDepthView lets it recede while a bottom sheet is open. */}
      <SheetDepthView>
      {restoring ? (
        <View style={styles.splash}>
          <View style={styles.splashLogo}>
            <Icon name="shield" size={26} color={THEME.colors.onAccent} />
          </View>
          <Text style={styles.splashText}>FinVault</Text>
        </View>
      ) : !token ? (
        <ScreenAuth
          key={authEntry.n}
          onLogin={handleLogin}
          onRegister={handleRegister}
          authError={authError}
          authSuccess={authSuccess}
          accounts={accounts}
          onBiometricLogin={handleBiometricLogin}
          onForgetAccount={handleForgetAccount}
          bioLabel={bioLabel}
          prefillEmail={authEntry.prefillEmail}
          startWithForm={authEntry.startWithForm}
          pending2FA={!!pending2FA}
          on2FAVerify={handle2FAVerify}
          onCancel2FA={() => { setPending2FA(null); setAuthError(''); setAuthSuccess(''); }}
        />
      ) : (
        <Shell history={history} setRoute={setRoute} onBack={goBack} onSearch={() => setSearchOpen(true)} user={appData.user} render={renderScreen} unreadNotifications={unreadNotifications} />
      )}
      </SheetDepthView>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} navigate={setRoute} data={appData} payees={beneficiaries} />

      {/* Plan upgrade sheet */}
      <UpgradePlanSheet
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        currentPlan={rawUser?.plan || 'Standard'}
        renewsAt={rawUser?.planRenewsAt}
        onUpgrade={handleUpgradePlan}
      />

      {/* Link biometrics to the account that just signed in (#121) */}
      <MobileSheet
        open={bioPromptOpen}
        onClose={async () => { setBioPromptOpen(false); if (activeEmail) setAccounts(await patchAccount(activeEmail, { bioDismissed: true })); }}
        title={`Link ${bioLabel}?`}
      >
        <View style={{ gap: 14, paddingVertical: 4 }}>
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: THEME.colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={bioLabel.startsWith('Face') ? 'faceId' : 'fingerprint'} size={28} color={THEME.colors.accent} />
            </View>
            <Text style={{ color: THEME.colors.text, fontSize: 15, fontWeight: '700', textAlign: 'center' }}>{activeEmail}</Text>
            <Text style={{ color: THEME.colors.text2, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>
              Scan once to link {bioLabel.toLowerCase()} to this account on this phone. Next time you sign in with a scan instead of your password.
            </Text>
            <Text style={{ color: THEME.colors.text2, fontSize: 12, textAlign: 'center', lineHeight: 17 }}>
              Your {bioLabel.toLowerCase()} never leaves your phone. FinVault only receives a key that your phone unlocks after the scan.
            </Text>
          </View>
          <TouchableOpacity
            style={{ backgroundColor: THEME.colors.accent, paddingVertical: 14, minHeight: 48, borderRadius: THEME.radius.regular, alignItems: 'center', justifyContent: 'center' }}
            onPress={async () => { setBioPromptOpen(false); await linkBiometric(); }}
            accessibilityRole="button"
          >
            <Text style={{ color: THEME.colors.onAccent, fontWeight: '700', fontSize: 15 }}>Scan to link</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={{ paddingVertical: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
            onPress={async () => { setBioPromptOpen(false); if (activeEmail) setAccounts(await patchAccount(activeEmail, { bioDismissed: true })); }}
            accessibilityRole="button"
          >
            <Text style={{ color: THEME.colors.text2, fontSize: 14 }}>Not now</Text>
          </TouchableOpacity>
        </View>
      </MobileSheet>

      {/* Account switcher (#121) */}
      <MobileSheet open={switcherOpen} onClose={() => setSwitcherOpen(false)} title="Accounts on this phone">
        <View style={{ gap: 8 }}>
          {accounts.map(a => {
            const current = a.email.toLowerCase() === activeEmail?.toLowerCase();
            return (
              <TouchableOpacity
                key={a.email}
                onPress={() => switchToAccount(a)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64, borderRadius: THEME.radius.regular, borderWidth: 1, borderColor: current ? THEME.colors.accentLine : THEME.colors.line, backgroundColor: current ? THEME.colors.accentSoft : THEME.colors.surface2 }}
                accessibilityRole="button"
                accessibilityState={{ selected: current }}
                accessibilityLabel={`${a.name}, ${a.email}${current ? ', signed in' : a.biometric ? `, switch with ${bioLabel}` : ', switch with password'}`}
              >
                <Avatar initials={a.initials} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: THEME.colors.text, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{a.name}</Text>
                  <Text style={{ color: THEME.colors.text2, fontSize: 13 }} numberOfLines={1}>{a.email}</Text>
                </View>
                {current ? (
                  <Text style={{ color: THEME.colors.accent, fontSize: 12, fontWeight: '700' }}>Signed in</Text>
                ) : a.biometric ? (
                  <Icon name={bioLabel.startsWith('Face') ? 'faceId' : 'fingerprint'} size={18} color={THEME.colors.accent} />
                ) : (
                  <Icon name="lock" size={16} color={THEME.colors.text2} />
                )}
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            onPress={addAnotherAccount}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, minHeight: 48, marginTop: 4 }}
            accessibilityRole="button"
          >
            <Icon name="plus" size={18} color={THEME.colors.accent} />
            <Text style={{ color: THEME.colors.accent, fontSize: 15, fontWeight: '700' }}>Add another account</Text>
          </TouchableOpacity>
        </View>
      </MobileSheet>

      {/* Dynamic topup modal sheet */}
      <MobileSheet open={depositOpen} onClose={() => setDepositOpen(false)} title="Top up account">
        <View style={styles.sheetForm}>
          <Text style={styles.sheetDesc}>Top up your account balance instantly.</Text>
          
          <Text style={styles.label}>Destination Account</Text>
          <View style={{ gap: 6, marginBottom: 12 }}>
            {/* Pockets are filled on the Exchange screen, at the day's rate. */}
            {wallets.filter(w => w.currency === 'EUR').map(w => {
              const selected = (depositWalletId || wallets[0]?.id) === w.id;
              return (
                <TouchableOpacity 
                  key={w.id} 
                  onPress={() => setDepositWalletId(w.id)}
                  style={{
                    padding: 10,
                    borderRadius: THEME.radius.sm,
                    backgroundColor: THEME.colors.surface2,
                    borderWidth: selected ? 1.5 : 1,
                    borderColor: selected ? THEME.colors.accent : THEME.colors.line,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: THEME.colors.text, fontWeight: '700', fontSize: 13 }}>
                    {walletLabel(w)}
                  </Text>
                  <Text style={{ color: THEME.colors.text3, fontSize: 11 }}>
                    {w.iban ? `${w.iban.substring(w.iban.length - 4)}` : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Amount to deposit</Text>
          <TextInput
            style={styles.amountInput}
            value={depositAmt}
            onChangeText={v => setDepositAmt(sanitizeAmountInput(v))}
            placeholder="0.00"
            placeholderTextColor={THEME.colors.text3}
            keyboardType="decimal-pad"
          />

          <View style={styles.quickChips}>
            {[50, 100, 250, 500].map(v => (
              <TouchableOpacity key={v} style={styles.chip} onPress={() => setDepositAmt(String(v))}>
                <Text style={styles.chipText}>+€{v}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, (depositLoading || !depositAmt) && { opacity: 0.5 }]}
            onPress={handleDeposit}
            disabled={depositLoading || !depositAmt}
            accessibilityRole="button"
            accessibilityLabel="Deposit"
            accessibilityState={{ disabled: depositLoading || !depositAmt, busy: depositLoading }}
          >
            <Text style={styles.submitText}>{depositLoading ? 'Processing…' : 'Deposit'}</Text>
          </TouchableOpacity>
        </View>
      </MobileSheet>

      <SuccessOverlay
        open={!!success}
        title={success?.title ?? ''}
        amount={success?.amount ?? 0}
        currency={success?.currency}
        detail={success?.detail}
        onDone={() => setSuccess(null)}
      />

      {/* Toast notifications overlay */}
      <ToastHost toasts={toasts} onDismiss={dismiss} />
    </View>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
  splash: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
  },
  splashLogo: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: THEME.colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
  },
  splashText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: THEME.colors.text,
    letterSpacing: -0.4,
  },
  sheetForm: {
    gap: 16,
  },
  sheetDesc: {
    fontSize: 13,
    color: THEME.colors.text2,
    lineHeight: 18,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.text2,
  },
  amountInput: {
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 14,
    color: THEME.colors.text,
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  quickChips: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    flex: 1,
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: 'bold',
    color: THEME.colors.text,
  },
  submitBtn: {
    backgroundColor: THEME.colors.accent,
    borderRadius: THEME.radius.regular,
    paddingVertical: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitText: {
    color: THEME.colors.onAccent,
    fontSize: 15,
    fontWeight: 'bold',
  },
}));
