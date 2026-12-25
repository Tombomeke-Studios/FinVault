// Shapes the demo screens render (#165). The web app no longer talks to the
// API, so these describe the built-in demo data in src/demo/demoData.ts.

export interface ToastData {
  title: string;
  body?: string;
  type: 'success' | 'warn' | 'info';
  id?: number;
}

export interface Wallet {
  id: string;
  iban: string;
  currency: string;
  type: string;
  balance: number;
  interestRate?: number;
  name?: string;
  reservedBalance?: number;
  status?: string;
}

export interface Transaction {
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
  /** Spending category key (see CATS_META in components/UI.tsx). */
  category?: string;
  /** Display name of the merchant or counterparty. */
  merchant?: string;
}

export interface CardItem {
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

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  hue: number;
  icon: string;
  due: string;
}

export interface SpendCat {
  cat: string;
  label: string;
  amount: number;
  hue: number;
}

export interface MonthlyBar {
  m: string;
  in: number;
  out: number;
}

export interface Merchant {
  name: string;
  cat: string;
  amount: number;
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
  /** This month's spending per category. */
  spendByCat: SpendCat[];
  /** Money in/out per month, oldest first, moves between own accounts excluded. */
  monthly: MonthlyBar[];
  balanceTrend: number[];
  /** This month's biggest merchants, largest first. */
  topMerchants: Merchant[];
}
