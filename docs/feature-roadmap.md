# Feature Roadmap

> Last updated: 2026-12-02 · v2.0.0 (UX audit added)

FinVault vs. a real retail banking app (Revolut / N26 / KBC-class).

---

## Feature Matrix

```mermaid
pie title Feature Completion (v2.0.0)
    "Shipped" : 17
    "Planned" : 4
    "Out of Scope" : 5
```

### Shipped Features

| # | Feature | Status | PR |
|---|---|---|---|
| 1 | Multi-wallet banking (checking/savings/travel) | ✅ Shipped | Core |
| 2 | P2P transfers (email + IBAN) | ✅ Shipped | Core |
| 3 | SEPA transfers with XML validation | ✅ Shipped | Core |
| 4 | Card management (freeze, limits, controls) | ✅ Shipped | #65 |
| 5 | Savings goals with funding + progress | ✅ Shipped | Core |
| 6 | Spend analytics (categories, trends, charts) | ✅ Shipped | Core |
| 7 | QR scan-to-pay (EPC069-12 SEPA standard) | ✅ Shipped | #44 |
| 8 | Biometric sign-in bound per account to this phone (Face ID / fingerprint) | ✅ Shipped | #45, #120, #121 |
| 22 | Multiple accounts on one phone with a switcher | ✅ Shipped | #121 |
| 9 | CSV statement export (mobile share) | ✅ Shipped | #36 |
| 10 | Beneficiary management (auto-save on transfer) | ✅ Shipped | #42 |
| 11 | Scheduled & recurring payments | ✅ Shipped | #68 |
| 12 | Budgets with category limits + alerts | ✅ Shipped | #68 |
| 13 | FX currency exchange (10 currencies) | ✅ Shipped | #68 |
| 14 | Notification center with persistence | ✅ Shipped | #68 |
| 15 | Security center (password, sessions) | ✅ Shipped | #68 |
| 16 | Dispute flow (report transactions) | ✅ Shipped | #68 |
| 21 | Paid plans billed monthly from the checking account | ✅ Shipped | #119 |
| 23 | Review before sending, with a Verification of Payee name check and hold-to-send (F1) | ✅ Shipped | #141 |
| 24 | Home-screen widgets: balance, quick actions, trend, spending, goals, budgets, coming payments and a QR code to get paid | ✅ Shipped | #160, #161, #172–#174 |
| 25 | Marketing website with an in-browser demo; banking is mobile-only | ✅ Shipped | #165 |
| 26 | Paid plans that give something: more cards and designs, higher card limits, savings interest paid monthly, a fee-free exchange allowance | ✅ Shipped | #166–#169 |

### Planned

| # | Feature | Priority | Status |
|---|---|---|---|
| 17 | TOTP 2FA | P2 | Placeholder in Security Center |
| 18 | Scheduled payment executor (cron) | P2 | Backend model ready |
| 19 | Push notifications (FCM) | P3 | Notification center ready |
| 20 | iOS App Store build | P3 | EAS config ready |

### Intentionally Out of Scope

| Feature | Reason |
|---|---|
| Real payment rails (SWIFT, SEPA SCT) | Demo project — mock transactions |
| Joint accounts | Complexity without demo value |
| Lending products / mortgages | Different domain |
| Investment / trading | Different domain |
| KYC identity verification | Would need real ID providers |

---

## Architecture Quality

```mermaid
graph LR
    subgraph "Security Layers"
        A["bcrypt<br/>cost 12"] --> B["JWT rotation<br/>+ replay detection"]
        B --> C["Rate limiting<br/>Redis / memory"]
        C --> D["HMAC<br/>integrity hashes"]
        D --> E["Audit<br/>logging"]
    end

    subgraph "Dev Quality"
        F["TypeScript<br/>strict"] --> G["13 test files<br/>71+ tests"]
        G --> H["CI/CD<br/>GitHub Actions"]
        H --> I["3-tier branching<br/>dev → staging → main"]
    end

    style A fill:#34d399,color:#000
    style F fill:#60a5fa,color:#fff
```

---

## Comparison vs. Banking Apps

| Category | Revolut | N26 | FinVault |
|---|---|---|---|
| Multi-currency wallets | ✅ | ✅ | ✅ |
| P2P transfers | ✅ | ✅ | ✅ (email + IBAN) |
| QR payments | ✅ | ❌ | ✅ (EPC069-12) |
| Card controls | ✅ | ✅ | ✅ |
| Savings goals | ✅ | ✅ | ✅ |
| Round-up savings | ✅ | ✅ | ✅ |
| Budgets | ✅ | ✅ | ✅ |
| FX exchange | ✅ | ❌ | ✅ (mock rates) |
| Scheduled payments | ✅ | ✅ | ✅ |
| Biometric login | ✅ | ✅ | ✅ |
| Disputes | ✅ | ✅ | ✅ |
| Notifications | ✅ | ✅ | ✅ |
| CSV export | ✅ | ✅ | ✅ |
| 2FA (TOTP) | ✅ | ✅ | 🔜 Planned |
| Push notifications | ✅ | ✅ | 🔜 Planned |
| Real payment rails | ✅ | ✅ | ❌ Demo only |
| Crypto trading | ✅ | ❌ | ❌ Out of scope |

---

## UX audit (December 2026)

A walk through every customer flow in the mobile app (`apps/mobile/App.tsx` and
`apps/mobile/src/screens/*`) against the backend it calls, done the way a customer
would use it. The goal is the Revolut bar: every tap does something real and gives
feedback, and nothing on screen is invented. Line numbers are from `dev` at
`14e6849`. Neobank comparisons come from general product knowledge plus a web
check of the EU Verification of Payee rule and Revolut's split-bill and request
features (sources at the end of this section).

Effort: **S** is under half a day, **M** is one or two days, **L** is more than that.
**BE** means the item needs backend changes.

### Do next (top 5)

| # | Item | Why first | Effort | BE |
|---|---|---|---|---|
| 1 | Stop the savings and goals money bugs (B1, B2, B3) | Balances are wrong for every user, and you can create money by deleting goals | M | yes |
| 2 | Refresh the session on any 401, not only at launch (B4) | After one hour the whole app quietly stops working | S | no |
| 3 | Show real account names everywhere (B5) | The Send screen's source-wallet picker is blank and Home shows "Account" three times | S | no |
| 4 | Review-before-send screen with the payee's name (F1) | Revolut's core payment moment; it also mirrors the EU Verification of Payee rule | M | yes (name lookup) |
| 5 | Remove fake data and dead controls in real builds (B6–B11) | Fake security events, fake merchants, switches that save nothing, €0 spend that never moves | M | partly |

### A. Bugs and dead ends found

These matter more than new features: each one either shows the customer
something untrue or offers a control that does nothing.

#### Money and balances (critical)

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| B1 | `GET /wallets` overwrites the savings wallet balance with the sum of all goals' `saved` on every call. Money moved into Savings with an own-account transfer disappears at the next refresh, and money moved out comes back. | `services/wallet-transaction-service/src/index.ts:497-513` | Choose one model. The simplest is that goals are allocations *inside* the savings wallet: drop the overwrite, and have `/goals/:id/fund` move money checking → savings and raise `saved`, with "available in Savings" = balance − Σ saved. Add a ledger test. | M | yes |
| B2 | `GET /goals` seeds four demo goals with €13,280 "saved" for any user who has none. No money was ever debited, and combined with B1 it inflates the savings balance to €13,280. Two of the due dates ("Oct 2026", "Mar 2026") are already in the past. | `index.ts:1950-1975` | Seed demo goals only in `seedAccounts()` for the demo users, and with saved = 0, or back them with real transfers. Never seed on read. | S | yes |
| B3 | Deleting a goal refunds its `saved` amount to checking. For a seeded goal that is money from nowhere, and once all goals are deleted, `GET /goals` seeds them again, so delete → refund → reseed repeats without limit. | `index.ts:2153-2195` + B2 | Fixing B2 closes the loop. Also refund only what was actually funded, inside one `$transaction` with a ledger row. | S | yes |
| B12 | Own-account transfers count as income: `getDisplayAmt` treats any transaction whose *receiver* is one of my wallets as +amount. Moving €100 to Savings shows "+€100" and raises "Money in". Filtered to Everyday, the outgoing move still shows as positive. `buildMockData` also counts it as both in and out, and as "Other" spending. | `ScreenTransactions.tsx:33-36`, `ScreenOverview.tsx:267`, `App.tsx:178-200, 226-232` | Classify as `internal` when sender and receiver are both mine. Show it neutral with a ⇄ icon and exclude it from in/out/spend totals. With a wallet filter, take the sign from that wallet. Put the helper in `src/lib/` with tests. | S | no |
| B13 | Monthly cash flow is keyed by month *name* only, so a transaction from 12 months ago lands in this month's bar. | `App.tsx:213-233` | Key by `YYYY-MM`. | S | no |
| B14 | Every user's cards are seeded with the same number (`4182 7771 0377 4182`), CVV and holder name "Tom Bomeke". | `index.ts:1729-1766` | Use the user's profile name (the service already has the user id; pass the name in the JWT or fetch it), and generate a Luhn-valid number per card. | S | yes |

#### Session and navigation

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| B4 | The access token lives one hour (`account-service/src/app.ts:28`), but the app only refreshes when the profile fetch fails at launch. After an hour, every fetch (wallets, transactions, cards, goals, notifications) returns 401 and is ignored, and the WebSocket reconnect uses the dead token. Balances freeze with no message, and transfers fail with "Invalid token". | `App.tsx:568-670, 594-640` | Add one `authFetch()` in `App.tsx` (or `src/api.ts`) that retries once after `tryRefreshSession()` on 401 and signs out if that fails. Pass it to screens instead of `token` + `apiUrl`. Also refresh on returning to the foreground. | S | no |
| B15 | Hardware back always jumps to Home, even from Transaction detail, Security Center or Disputes. Transaction detail's own back always goes to Activity, even when it was opened elsewhere. Invoices, Mandates and Disputes "back" go to Settings even when opened from Home. | `App.tsx:513-522, 1230, 1272-1283` | Keep a small route stack (`history: string[]`) and have `goBack()` pop it. Use it for both BackHandler and the on-screen arrows. | S | no |
| B16 | Budgets and Scheduled Payments have no back arrow. On iOS, which has no hardware back, the only way out is a tab. | `ScreenBudgets.tsx:76-84`, `ScreenScheduledPayments.tsx:99-106` | Add the shared header with `onBack` used by the other sub-screens. | S | no |
| B17 | "Report" on a transaction (swipe action and detail button) opens Disputes without that transaction, so the customer has to find it again in a list of 20. | `ScreenTransactions.tsx:83`, `App.tsx:1231`, `ScreenDisputes.tsx:80` | Route `disputes:<txId>` and open the report sheet with it preselected. | S | no |
| B18 | The Home quick actions "Request" and "Bills" both open the Send tab in send mode. Request should open the request tab, and Bills has no bills flow behind it. | `ScreenOverview.tsx:61-66` | Pass an initial mode (`transfer:request`). Point Bills at Scheduled Payments or Direct Debits, or remove it. | S | no |

#### Wrong or missing labels

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| B5 | Wallets from the API have no `name` (no column), but Home shows `wl.name \|\| 'Account'` (three cards labelled "Account") and the Send screen's source-wallet picker renders `{w.name}`, which is **blank**. | `ScreenOverview.tsx:230, 235`; `ScreenTransfer.tsx:211`; `App.tsx:1179` | Add one `walletLabel(w)` in `src/lib/` (mirroring the server's `walletLabel`) and use it everywhere. Five screens currently inline the same ternary. Or return `name` from `GET /wallets`. | S | no |
| B19 | The "Scan QR to pay" button uses the `card` icon. | `ScreenTransfer.tsx:255` | Use the `qr` icon (already in the Icon map, used on Home). | S | no |
| B20 | Cancelling a scheduled payment sets `status: 'completed'`, so the list shows "COMPLETED" for something that never ran. | `ScreenScheduledPayments.tsx:83-93` | Use `cancelled`, and confirm before cancelling. | S | yes (accept status) |
| B21 | A failed goal funding always says "Could not stash funds." because the screen reads `err.message` while the API sends `error`. The sheet also closes and clears the amount on failure. | `ScreenSavings.tsx:197-205` | Read `err.error`, and keep the sheet open on failure. | S | no |

#### Fake data and controls that do nothing

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| B6 | Security activity falls back to `MOCK_AUDIT` on *any* server error or offline state, in release builds too. That shows a made-up "Failed login attempt" from 84.198.33.7, an invented security event, and it breaks the rule that demo data is for dev builds only. | `ScreenSettings.tsx:34-41, 88-90` | Use the mock only when `DEMO_MODE_ENABLED`. Otherwise show an error row with Retry. | S | no |
| B7 | Analytics "Top merchants" shows three invented merchants (Albert Heijn €142, Brussels Airlines €214, Bol.com €145) when there is no spending. The merchant matcher also maps any description containing "ah" (Sarah, Noah) to Albert Heijn. | `ScreenAnalytics.tsx:46, 57-61` | Use an empty state. Match on word boundaries, or better, categorise on the server (F6). | S | no |
| B8 | The "Push transaction notifications" switch is local state: it saves nothing, resets on every visit, and tells the user notifications are muted. | `ScreenSettings.tsx:72, 221-233` | Persist a `pushEnabled` preference (account-service profile) that the sender checks, or unregister the Expo push token when it is off. | S | yes |
| B9 | The "Card controls" sheet has its own Contactless and Foreign switches that are local state, never saved, and can contradict the real switches on the Cards screen. Saving always toasts "Settings saved" (plus a second toast from the screen) even when the request fails. A limit of €0 is accepted. | `components/MobileExtras.tsx:210-211, 263-291` | Remove the duplicate switches (the real ones live on the Cards screen) and make the sheet a limit editor. Await `onSaveLimits` and toast once on the real result. Validate limit > 0. | S | no |
| B10 | Card "Spent this month" is always €0: `monthSpend` is set to 0 when a card is created and never written again. Budget `currentSpend` is likewise never updated, so every budget reads "€0 spent" and the 80 % alert never fires. | `index.ts:1747, 1764, 1807`; Prisma `Budget.currentSpend`; `ScreenCards.tsx:262-273`; `ScreenBudgets.tsx:97-113` | Compute both on read from the month's outgoing transactions (by card wallet, and by category via F6) rather than storing counters. | M | yes |
| B11 | Scheduled payments never run. There is no executor (TODO "Scheduled payment executor"), but the screen accepts and lists them as ACTIVE. | `ScreenScheduledPayments.tsx`, `index.ts:2262-2310` | An hourly runner in `index.ts`, like `runRenewals` in account-service: pay what is due through the transfer path, advance `nextRunAt`, and notify. Until then, label them "Not yet executed". | M | yes |
| B22 | ✅ Shipped (#150, #152, mobile). Currency Exchange is a dead end. Every user's wallets are EUR (including the "Travel Multi-Currency" one, `index.ts:479`), so the "To" wallet for USD/GBP/… never exists. The Exchange button stays disabled with no explanation, and `exchange()` returns silently. | `ScreenFxExchange.tsx:37-44, 101-123` | Let the customer open a currency pocket (`POST /wallets` with a currency) from this screen, or make the travel wallet hold per-currency balances. Show "You don't have a USD account yet → Open one". | M | yes |
| B23 | The Analytics "Monthly budget" is a third budget concept, held in local state (resets to €2,000 each visit). The stats compare *all-time* spend with last month: "Total spent", "vs budget" and "Avg / day" divide lifetime spend by today's day of the month. | `ScreenAnalytics.tsx:14-31, 140-180` | Filter to the current month. Replace the local budget with the sum of the Budgets screen's limits plus a link to it. | S | no |
| B24 | The Budgets progress bars barely move: the screen passes a 0–1 fraction to `AnimatedProgressBar`, which expects 0–100. | `ScreenBudgets.tsx:98, 109` | Multiply by 100. | S | no |
| B25 | Settings claims "Deposits protected · ISO 27001 certified", which is not true of a demo. The profile shows "Since 2024" for everyone, and the name falls back to "Tom Bomeke / tom@finvault.com" when the profile has no name. | `ScreenSettings.tsx:248-253`; `App.tsx:251, 1214-1216` | Remove the claim. Use `createdAt` from the profile. Fall back to the email local-part. | S | no |

#### Error handling and feedback

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| B26 | A non-OK response does nothing at all in: card freeze/controls/order/limit, goal create, budget create/delete, scheduled-payment create/cancel, mandate cancel, notification read and session revoke. The button just doesn't work. | `ScreenCards.tsx:97-101, 124-128, 178-185, 206-210`; `ScreenSavings.tsx:246-253`; `ScreenBudgets.tsx:56-61, 66-72`; `ScreenScheduledPayments.tsx:73-93`; `ScreenMandates.tsx:51-54`; `ScreenSecurityCenter.tsx:119-128` | With `authFetch` (B4), add a `apiCall(fire, label)` helper that toasts `body.error` on non-OK. | S | no |
| B27 | `Alert.alert` is used for validation and server errors, against the toast-only convention, in own-account transfer, Savings, and the account page. | `App.tsx:1162, 1184`; `ScreenSavings.tsx:91-94, 126-129, 139, 198-201, 255`; `ScreenAccountDashboard.tsx:75-78` | Replace with inline errors or `fire(...)`. | S | no |
| B28 | The sub-screens (Budgets, Scheduled, Notifications, Invoices, Mandates, Disputes, Security) show their *empty* state while loading and when offline, so "No budgets set" flashes, and offline looks like "you have nothing". | each screen's `fetch*` + `length === 0` branch | Add a `loading` / `error` state with `Shimmer` rows and a Retry. | S | no |
| B29 | Reading notifications never lowers the bell badge. It only updates on the next full refresh. | `ScreenNotifications.tsx:35-54`; `App.tsx:672-683` | Pass `onUnreadChange` (or `fetchNotificationCount`) into the screen. | S | no |
| B30 | The crash screen shows the raw error message and stack to customers, with no way to recover. | `App.tsx:51-59` | A friendly message with a "Restart" button (reset state) in release builds, and the stack only in `__DEV__`. | S | no |

#### Accessibility gaps

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| B31 | Missing roles, labels or selected state: the Send source-wallet picker, Budgets category chips and frequency chips, FX currency chips, Invoices tabs, the "New Card"/"New Goal" buttons, theme preset buttons, and Home service tiles. The Home "Recent activity" rows are not tappable at all, unlike Activity. | `ScreenTransfer.tsx:207`; `ScreenBudgets.tsx:125`; `ScreenScheduledPayments.tsx:150`; `ScreenFxExchange.tsx:80, 104`; `ScreenInvoices.tsx:102-107`; `ScreenOverview.tsx:210, 269` | Add `accessibilityRole` / `accessibilityState` and make the rows navigate to `tx:<id>`. | S | no |

### B. Friction worth fixing (not broken, but slow or unclear)

| ID | Problem | Where | Fix sketch | Effort | BE |
|---|---|---|---|---|---|
| X1 | Send gives double feedback: a toast *and* the full-screen success overlay. Paying a scanned request gets only a toast, and from the first wallet regardless of choice. | `App.tsx:1003, 1077`; `ScreenTransfer.tsx:89-97` | Overlay only (it already plays the success haptic). Use the overlay for scanned requests and Invoices "Pay" as well. | S | no |
| X2 | Paying an incoming payment request in Invoices is one tap with no confirmation. Incoming requests are buried under Home → Invoices → Payment Requests. | `ScreenInvoices.tsx:153-161` | A pending-request banner on Home (count from `/payment-requests?direction=incoming&status=pending`), and a review sheet before paying. | S | no |
| X3 | ✅ Shipped (#154). The account page's "Send" doesn't preselect that account, and "Activity" / "See all" lose the wallet filter. The IBAN can't be copied or shared. | `ScreenAccountDashboard.tsx:186-205, 144` | Routes `transfer?from=<id>` and `transactions?wallet=<id>`. Tap IBAN to copy (expo-clipboard is already installed), plus a "Share details" action. | S | no |
| X4 | ✅ Shipped without the receipt PDF (#155). Transaction detail has no counterparty, from/to account, copyable reference, receipt PDF, or "Send again". | `ScreenTransactionDetail.tsx:66-74` | Add these rows. "Send again" prefills Send. The receipt goes through `/api/invoices/receipts/:id/pdf` (#95) and the share sheet. | M | maybe (counterparty name) |
| X5 | Receipts on mobile are a plain list with no PDF download. | `ScreenInvoices.tsx:120-130` | Make the row tappable to open the PDF and share it. | S | no |
| X6 | Registering doesn't sign you in. The user has to retype the password. There is no "Forgot password" (the `forgotRow` style is still there, unused). The 2FA field lacks `textContentType="oneTimeCode"` / `autoComplete="sms-otp"` and does not auto-submit at 6 digits. | `App.tsx:887-904`; `ScreenAuth.tsx:248-258, 487-500` | Sign in with the register response (issue tokens on register). Add one-time-code autofill and auto-submit. Add a reset-by-email flow. | S / M | reset: yes |
| X7 | Revealing the card number or CVV (flip or details sheet) needs no re-authentication. | `ScreenCards.tsx:247-256, 320` | Gate it with `authenticateBiometric()` when available, as Revolut does. | S | no |
| X8 | Security Center lists every session as just "Session", with no device, "this phone" marker or last-used time. You can revoke your own current session without warning. | `ScreenSecurityCenter.tsx:179-190` | Store user-agent/device name with the refresh token, show it, and mark the current one. | S | yes |
| X9 | ✅ Shipped (#153). Cards has no bottom tab. It is reachable only from the Home card preview's "Manage" link. | `components/Shell.tsx:23-27`; `ScreenOverview.tsx:326` | Swap Goals for Cards in the tabs (Goals is also on Home), or add Cards to the services grid. | S | no |
| X10 | Scheduled payments are always "tomorrow" (no date picker), always from checking, and the recipient isn't validated. The list doesn't show the next run date. | `ScreenScheduledPayments.tsx:51-66, 119-137` | Reuse `classifyRecipient`, add a date field like the goal due date, a wallet picker, and show `nextRunAt`. | S | no |
| X11 | Goals: there is no "withdraw" (money goes in, never out, except by deleting the goal). The due date is a free-text `YYYY-MM-DD` field when editing and absent when creating. Past-due goals aren't flagged. Round-ups (#33) exist on web but not on mobile. | `ScreenSavings.tsx:137-207, 394-395, 417-470` | `POST /goals/:id/withdraw`, a date picker in both sheets, an "Overdue" chip, and a round-up toggle per goal. | M | yes (withdraw) |
| X12 | Activity search matches the description only. The filters are just "Deposits / Transfers", and there is no date or amount filter on mobile (#27 shipped on web). | `ScreenTransactions.tsx:38-46, 155-170` | Also match on amount and reference. Add merchant categories (F6) and a month picker. | S | no |

### C. New features (ranked)

| ID | Feature | User benefit | Implementation sketch | Effort | BE |
|---|---|---|---|---|---|
| F1 | ✅ Shipped (#141, mobile). **Review screen before money leaves** (amount, from, to, the recipient's *verified name*, fee €0, arrival "instantly"), with slide- or hold-to-send | Fewer wrong-recipient mistakes, and the "Revolut moment". In the euro area, banks have had to show a Verification of Payee name check (match / close match / no match) before every SEPA transfer since 9 Oct 2025. | `ScreenTransfer.tsx`: a `review` step rendered in a `MobileSheet`, with hold-to-confirm built on `Animated` and `haptic.success`. Add `GET /api/transactions/payee-check?email=|iban=` in the wallet service, which resolves a FinVault IBAN/email to the holder's name (through the existing internal `profile-by-email` with `X-Service-Secret`) and returns `match` / `close` / `none` against the typed name. | M | yes |
| F2 | ✅ Shipped (#154). **Home "needs you" strip**: pending payment requests, upcoming scheduled payments (next 7 days), budgets over 80 %, and a goal reached | You see what needs action without digging through Settings | `ScreenOverview.tsx` card fed from existing endpoints (`payment-requests`, `scheduled-payments`, `budgets`). Swipe away to dismiss. | S | no |
| F3 | ✅ Shipped, even split only (#155). **Split a transaction / request from a payment** | Splitting a bill is one of Revolut's signature social flows | "Split" on transaction detail opens a sheet that picks payees (beneficiaries) and an even or custom split, then posts N `payment-requests` with the transaction reference. Shows the status of each share. | M | no (reuses invoice-service) |
| F4 | **Shareable payment link + QR for requests** | Get paid by people who are not on FinVault | invoice-service already supports scan-only requests (#117). Add `GET /pay/:reference` on the gateway (a small HTML page with the EPC QR and IBAN), and use the share sheet on the Request tab. | M | yes |
| F5 | **Instant card actions**: freeze from Home with a long-press on the card, "Report lost / replace", and single-use virtual cards | Security in one tap, which Revolut, N26 and bunq all offer | `POST /cards/:id/replace` (terminate and issue a new number), and a `singleUse` flag that auto-terminates after the first payment. The Home card preview gets a freeze chip. | M | yes |
| F6 | **Server-side categories + editable category per transaction** | Insights, budgets and search all become trustworthy (fixes B7, B10, B12 at the root) | Add a `category` column on Transaction, set at creation by a rules table (merchant keywords, word-boundary matching), with `PUT /transactions/:id/category`. The client stops guessing in `buildMockData`. Add tests for the rules. | M | yes |
| F7 | ✅ Shipped (#156). **Recurring-payment detection ("Subscriptions")** | Monzo/Revolut-style overview of what renews and when | A pure helper that groups outgoing transactions by normalised description and a roughly 30-day interval (tested in `src/lib/`), plus an Insights card "€37/mo in subscriptions". | S | no |
| F8 | **Spending notifications with context** ("€32.50 at Uber · €412 left in Transport") | Instant, useful pushes are a big part of why neobanks feel live | Push already exists (expo-server-sdk). Enrich the transfer/payment push with the remaining budget from F6/B10. Respect the B8 preference. | S | yes |
| F9 | **Statements by month (PDF)** | Needed for landlords and loans; N26/bunq offer monthly statements | Reuse `pdf-generator.ts` in invoice-service: `GET /invoices/statements/:yyyy-mm`. Add a month list under Activity → Export. | M | yes |
| F10 | **Haptic + visual pull-to-refresh / balance-change pulse** when a live WebSocket update arrives | Makes the live hub (#107) visible: the balance rolls and a toast says "+€250 from Client XYZ" | `App.tsx` `socket.onmessage` (618) fires a toast with the counterparty. `RollingNumber` already animates the balance. | S | no |
| F11 | **Onboarding checklist** for new accounts (add money, link biometrics, set a budget, create a goal) | Clear first-run path instead of an empty app | Overview card driven by local flags plus existing data. Dismissable. | S | no |
| F12 | **Accessibility pass**: Dynamic Type scaling caps, contrast check of `text3` on `surface2`, screen-reader order of the hero card | Revolut-level polish includes VoiceOver/TalkBack | `maxFontSizeMultiplier` on dense rows, and a contrast test for the theme tokens in `theme.test.ts`. | M | no |

Intentionally not proposed: Apple/Google Pay provisioning (needs real issuer
rails), crypto/stocks, and joint accounts (see *Intentionally Out of Scope*).
New heavy dependencies are not needed for any item above: every animation
builds on `Animated` and the existing `Motion.tsx` primitives.

### Suggested order

1. **Integrity first:** B1–B3, B12, B13, B14 (one `fix/` branch, ledger tests).
2. **App plumbing:** B4 + B26 + B28 (`authFetch`/`apiCall` helpers), then B15–B18.
3. **Truthful UI:** B5–B11, B19–B25, B29–B31.
4. **Payments polish:** F1, X1, X2, F2, then F3/F4.
5. **Insight quality:** F6 → B10 → F7 → F8.

### Sources

- ECB, [Instant Payments Regulation: Verification of Payee](https://www.ecb.europa.eu/paym/retail/instant_payments/html/instant_payments_regulation.so.html) (deadline 9 Oct 2025, outcomes match / close match / no match)
- KPMG, [Verification of Payee](https://kpmg.com/de/en/home/insights/2025/10/verification-of-payee.html)
- Revolut Help, [Splitting a bill](https://help.revolut.com/help/adding-money/with-money-from-friends-or-relatives/splitting-bill)
- Revolut, [App Store listing](https://apps.apple.com/gb/app/id932493382) (request money in a tap, group bills)
