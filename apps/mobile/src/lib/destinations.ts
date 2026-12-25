// Every place in the app, once (#153). The Hub lists it and search looks
// through it, so a new screen added here can always be found.
export interface Destination { route: string; label: string; hint: string; icon: string; hue: 'accent' | 'violet' | 'sky' | 'info' | 'warn' | 'pink' | 'orange' | 'cyan' | 'neg' | 'green'; keywords: string }
export interface DestinationGroup { title: string; items: Destination[] }

export const DESTINATIONS: DestinationGroup[] = [
  { title: 'Plan', items: [
    { route: 'analytics', label: 'Insights', hint: 'Where your money goes', icon: 'chart', hue: 'accent', keywords: 'analytics spending categories cash flow statistics subscriptions' },
    { route: 'savings', label: 'Goals', hint: 'Save for something', icon: 'targetRing', hue: 'violet', keywords: 'savings vault pot target' },
    { route: 'budgets', label: 'Budgets', hint: 'Limits per category', icon: 'percent', hue: 'orange', keywords: 'limit spending month' },
  ] },
  { title: 'Payments', items: [
    { route: 'transfer:request', label: 'Request', hint: 'Ask with a link or QR', icon: 'qr', hue: 'accent', keywords: 'ask receive money iban qr' },
    { route: 'transfer:scan', label: 'Scan to pay', hint: 'Any SEPA QR code', icon: 'scan', hue: 'cyan', keywords: 'camera qr code pay' },
    { route: 'scheduled-payments', label: 'Scheduled', hint: 'Rent, standing orders', icon: 'calendar', hue: 'info', keywords: 'recurring standing order bills automatic' },
    { route: 'fx-exchange', label: 'Exchange', hint: 'Other currencies', icon: 'globe', hue: 'sky', keywords: 'currency fx dollar pound convert travel' },
    { route: 'invoices', label: 'Invoices', hint: 'Receipts and requests', icon: 'file', hue: 'warn', keywords: 'receipt payment request pdf bill' },
    { route: 'mandates', label: 'Direct debits', hint: 'Who may collect', icon: 'repeat', hue: 'pink', keywords: 'mandate sepa collect automatic' },
  ] },
  { title: 'Help and safety', items: [
    { route: 'security', label: 'Security', hint: 'Password, 2FA, devices', icon: 'shield', hue: 'green', keywords: 'password two factor 2fa sessions biometric' },
    { route: 'disputes', label: 'Disputes', hint: 'Report a payment', icon: 'alertTriangle', hue: 'neg', keywords: 'report fraud refund problem' },
    { route: 'notifications', label: 'Notifications', hint: 'Alerts and updates', icon: 'bell', hue: 'violet', keywords: 'alerts messages inbox' },
    { route: 'settings', label: 'Settings', hint: 'Theme, plan, profile', icon: 'settings', hue: 'info', keywords: 'theme dark light accent plan profile account sign out logout' },
  ] },
];

/** The bottom tabs: in search, but not in the Hub, which sits next to them. */
export const TAB_DESTINATIONS: Destination[] = [
  { route: 'cards', label: 'Cards', hint: 'Freeze, limits, details', icon: 'card', hue: 'accent', keywords: 'freeze pin limit cvv number virtual' },
  { route: 'transfer', label: 'Send money', hint: 'To an email or IBAN', icon: 'send', hue: 'accent', keywords: 'pay transfer' },
  { route: 'transactions', label: 'Activity', hint: 'Every payment', icon: 'list', hue: 'accent', keywords: 'transactions history export csv' },
];

export const allDestinations = (): Destination[] => [...TAB_DESTINATIONS, ...DESTINATIONS.flatMap(g => g.items)];
