# FinVault Architecture

> Last updated: 2026-06-21 · v2.0.0

FinVault is a fintech banking platform built as an npm workspaces monorepo with two frontends and an event-driven microservices backend.

---

## System Overview

```mermaid
graph TB
    subgraph Clients
        MOB["📱 Mobile App<br/><small>Expo SDK 54 · React Native</small>"]
        WEB["🖥️ Website + demo<br/><small>Vite · React 18 · no API calls</small>"]
    end

    subgraph Gateway["API Gateway :8000"]
        PROXY["REST Proxy"]
        WS["WebSocket Hub"]
        RL["Rate Limiter<br/><small>Redis / in-memory</small>"]
        EH["Event Hub"]
    end

    subgraph Services
        ACC["Account Service :8001<br/><small>Auth · Users · Sessions</small>"]
        WAL["Wallet Service :8002<br/><small>Ledger · Transfers · Cards</small>"]
        INV["Invoice Service :8003<br/><small>Receipts · Mandates</small>"]
    end

    subgraph Data
        DB1["SQLite<br/><small>account.db</small>"]
        DB2["SQLite<br/><small>wallet.db</small>"]
        DB3["SQLite<br/><small>invoice.db</small>"]
        RMQ["RabbitMQ<br/><small>Topic Exchange + DLQ</small>"]
    end

    MOB -->|"HTTPS /api/*"| PROXY
    MOB -.->|"WS ?token=JWT"| WS
    WEB -.->|"WS ?token=JWT"| WS

    PROXY --> ACC
    PROXY --> WAL
    PROXY --> INV

    ACC --> DB1
    WAL --> DB2
    INV --> DB3

    EH --> RMQ
    RMQ --> WAL
    RMQ --> INV

    ACC -->|"events"| EH
    WAL -->|"events"| EH

    style Gateway fill:#1a1a2e,stroke:#34d399,color:#f7f7f9
    style Services fill:#1a1a2e,stroke:#60a5fa,color:#f7f7f9
    style Data fill:#1a1a2e,stroke:#a78bfa,color:#f7f7f9
    style Clients fill:#1a1a2e,stroke:#fbbf24,color:#f7f7f9
```

---

## Request Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant A as Account Service
    participant W as Wallet Service
    participant R as RabbitMQ
    participant WS as WebSocket Hub

    C->>G: POST /api/auth/login
    G->>A: proxy → POST /auth/login
    A-->>G: { accessToken, refreshToken }
    G-->>C: 200 OK + tokens

    C->>G: POST /api/transactions/transfer
    G->>W: proxy → POST /transactions/transfer
    W->>W: validate, debit/credit in $transaction
    W->>G: POST /api/events/publish
    G->>R: events.payment.confirmed
    G->>WS: push to sender + receiver
    W-->>G: 200 OK + transaction
    G-->>C: 200 OK
```

---

## Gateway Routes

```mermaid
graph LR
    subgraph "/api"
        AUTH["/auth/*"] --> ACC["Account :8001"]
        USERS["/users/*"] --> ACC
        WALLETS["/wallets/*"] --> WAL["Wallet :8002"]
        TX["/transactions/*"] --> WAL
        CARDS["/cards/*"] --> WAL
        GOALS["/goals/*"] --> WAL
        BENEF["/beneficiaries/*"] --> WAL
        SCHED["/scheduled-payments/*"] --> WAL
        BUDG["/budgets/*"] --> WAL
        NOTIF["/notifications/*"] --> WAL
        DISP["/disputes/*"] --> WAL
        FX["/fx/*"] --> WAL
        INV["/invoices/*"] --> INVSVC["Invoice :8003"]
    end

    style ACC fill:#3b82f6,color:#fff
    style WAL fill:#34d399,color:#000
    style INVSVC fill:#a78bfa,color:#fff
```

---

## Data Models

### Account Service

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o{ RefreshToken : owns
    User ||--o{ AuditLog : generates
    User ||--o{ BiometricDevice : enrolls

    User {
        string id PK
        string email UK
        string passwordHash
        string accountType
        string status
        string plan
        datetime planRenewsAt
    }
    UserProfile {
        string userId PK
        string firstName
        string lastName
    }
    RefreshToken {
        string id PK
        string tokenHash
        boolean revoked
        datetime expiresAt
    }
    AuditLog {
        string id PK
        string action
        string ipAddress
        datetime timestamp
    }
```

### Wallet Service

```mermaid
erDiagram
    Wallet ||--o{ BalanceHistory : tracks
    Wallet ||--o| CreditLine : extends
    Wallet ||--o{ Card : has

    Wallet {
        string id PK
        string userId
        string iban UK
        string currency
        string type
        float balance
    }
    Transaction {
        string id PK
        string reference UK
        string senderWalletId FK
        string receiverWalletId FK
        float amount
        string status
        string integrityHash
    }
    SavingsGoal {
        string id PK
        string userId
        string name
        float target
        float saved
    }
    ScheduledPayment {
        string id PK
        string userId
        string frequency
        datetime nextRunAt
        string status
    }
    Budget {
        string id PK
        string userId
        string category
        float monthlyLimit
        float currentSpend
    }
    Notification {
        string id PK
        string userId
        string title
        boolean read
    }
    Dispute {
        string id PK
        string transactionId
        string reason
        string status
    }
```

---

## Service Responsibilities

### Account Service `:8001`

| Endpoint | Method | Purpose |
|---|---|---|
| `/auth/register` | POST | User registration with Zod validation |
| `/auth/login` | POST | Login with bcrypt (cost 12) + JWT pair |
| `/auth/refresh` | POST | Token rotation; replay revokes all sessions |
| `/auth/logout` | POST | Refresh token revocation |
| `/users/profile` | GET | Authenticated user profile |
| `/users/plans` | GET | Plan price list (public; prices live in `src/billing.ts`) |
| `/users/plan` | PUT | Change plan: charges via wallet `internal-fee`, 402 when declined (#119) |
| `/users/change-password` | POST | Password change + session revocation |
| `/users/sessions` | GET | List active refresh tokens |
| `/users/sessions/:id` | DELETE | Revoke a specific session |
| `/users/audit-logs` | GET | Security activity log |
| `/users/profile-by-email` | GET | Internal (X-Service-Secret) |
| `/users/profile-by-id` | GET | Internal (X-Service-Secret): the holder behind a wallet's `userId` (name and email), for the payee check (#141) and Send again (#155) |
| `/auth/biometric/enroll` | POST | Bind this phone for biometric sign-in; returns a device secret once (#120) |
| `/auth/biometric/login` | POST | `{deviceId, secret}` → token pair; rate-limited |
| `/users/biometric-devices` | GET | Enrolled phones |
| `/users/biometric-devices/:id` | DELETE | Revoke one phone |

### Wallet Service `:8002`

| Endpoint | Method | Purpose |
|---|---|---|
| `/wallets` | GET/POST | Multi-wallet management. `POST {currency}` opens a pocket in that currency (409 if it exists, 400 if unsupported, #152) |
| `/transactions` | GET | Filterable (date, amount, wallet) |
| `/transactions/payee-check` | GET | Verification of Payee (#141): `?name=` plus `email=` or `iban=` → `match` / `close` (+ the holder's `name`) / `none` / `unavailable` (no FinVault account or no name on file). 30 checks / 10 min / user |
| `/transactions/transfer` | POST | P2P by email or IBAN |
| `/transactions/own-transfer` | POST | Between own wallets |
| `/transactions/sepa-transfer` | POST | SEPA XML transfer |
| `/cards` | GET/POST | Card management. Each new card gets its own Luhn-valid number, CVV and a four-year expiry, printed with the customer's profile name (`cards.ts`, #143). Cards created before #143 keep their old shared number |
| `/cards/:id/freeze` | PUT | Freeze/unfreeze |
| `/cards/:id/controls` | PUT | Contactless/foreign/ATM toggles |
| `/goals` | CRUD | Savings goals: earmarks inside the savings wallet. The savings balance is never recomputed from goal totals, no demo goals are seeded, and deleting a goal refunds at most what savings holds (`goals.ts`, #137) |
| `/goals/:id/fund` | POST | Fund a goal |
| `/goals/:id/round-up` | POST | Round-up savings |
| `/scheduled-payments` | CRUD | Standing orders. `PUT /:id` sets `status`: `active`, `paused`, `completed` (it ran) or `cancelled` (the customer stopped it, #146). Due payments run hourly (and 30 s after boot) through `runScheduledPayments()` → `executeTransfer()`, the same money path as a manual send; each is claimed with a conditional update first so overlapping runs never pay twice. Success and failure both leave a notification (failure also pushes); a recurring payment that fails tries again next period, a one-time one becomes `failed` (#140) |
| `/budgets` | GET/POST/DELETE | Monthly category budgets. `currentSpend` (and every card's `monthSpend`) is computed on read from the month's outgoing transactions — own-account moves and failed payments excluded, category by whole-word rules (`spend.ts`, #140); the stored columns are not used |
| `/notifications` | GET | User notifications |
| `/notifications/:id/read` | PUT | Mark as read |
| `/notifications/read-all` | PUT | Mark all as read |
| `/disputes` | GET/POST | Transaction disputes |
| `/fx/rates` | GET | Exchange rate table, all derived from one euro table so a round trip never gains (`fx.ts`, #150) |
| `/fx/quote` | GET | What an exchange would cost and buy on the user's plan: `rate`, `fee`, `netAmount`, `toAmount`, `freeLeftEur`, `plan` (#168) |
| `/fx/exchange` | POST | Exchange `amount` from one of the user's wallets to another. The wallets decide the currencies; a request that claims others is refused. Rounded down to the cent (#150). Above the plan's fee-free allowance a fee comes out of `amount` and is booked as its own payment (#168) |
| `/transactions/:id/payee` | GET | The saved payee a payment of yours went to, for Send again (#155); 404 when it is not a saved one. Never reveals a holder who isn't saved |
| `/beneficiaries` | CRUD | Saved payees |
| `/transactions/internal-fee` | POST | Internal (X-Service-Secret): debit a subscription fee, idempotent on `reference`; 402 on insufficient funds |

### Subscription billing (#119)

Prices are server-side (`services/account-service/src/billing.ts`: Standard €0, Metal
€9.99, Metal+ €16.99 a month); the client only sends a plan name.

| Change | Charged now | Renewal date |
|---|---|---|
| Standard → paid plan (or a legacy free plan with no `planRenewsAt`) | full month | today + 1 month |
| Paid → dearer paid, inside the period | the price difference | unchanged |
| Paid → cheaper paid, inside the period | nothing (no refund) | unchanged; next renewal bills the new price |
| Any → Standard | nothing | cleared, so no more charges |

The charge goes account-service → wallet-service `POST /transactions/internal-fee`
(X-Service-Secret), which debits the EUR checking wallet as a `payment` with no
receiver wallet and leaves a notification. The ledger's unique `reference`
(`chargeReference()`) makes every charge idempotent.

`runRenewals()` runs hourly from `index.ts`. Every user whose `planRenewsAt` has
passed is billed; a declined charge (no funds, no account) moves them to Standard,
while an unreachable wallet service (503) leaves the subscription for the next run.
New users start on Standard. Users who were on Metal before billing existed
(`planRenewsAt` null) are never billed until they change plan.

### What each plan gives (#166–#168)

`shared/src/plans.ts` holds the rules (`PLAN_PERKS`); the wallet service enforces them, and the
mobile app (`src/lib/plans.ts`) and the website demo (`src/lib/plans.ts`) import that same file by
relative path to show them. The plan sheets' lines come from `perkLines()`, so they can't promise
more than the code does.

| | Standard | Metal | Metal+ |
|---|---|---|---|
| Cards (physical + virtual) | 3 | 6 | 12 |
| Card designs | violet, cyan, accent | + metal | + metal, gold |
| Highest monthly card limit | €2,000 | €5,000 | €10,000 |
| Savings interest a year, paid monthly | 1.5% | 2.5% | 3% |
| Fee-free currency exchange a month | €1,000, then 0.5% | €5,000, then 0.5% | no fee |

The wallet service asks the account service for the plan (`GET /users/profile-by-id`, which returns
`plan`, X-Service-Secret) through `planOf()`, cached for 30 s; when it can't ask, the request is
refused with 503 rather than guessing a plan. `POST /cards` checks the allowance, the design and the
starting limit (`newCardProblem`), `PUT /cards/:id/limit` the limit (`cardLimitProblem`); refusals are
403 and name the plan that allows it. A downgrade takes nothing away: cards and limits already set stay
as they are, the rules only apply to the next card or the next limit change. New customers' starter
cards (violet and cyan, €2,000) fit Standard.

**Savings interest (#167).** `runMonthlyInterest()` (`src/interest.ts`, I/O injected, tested) runs
hourly from `index.ts` and pays last month's interest into every active savings wallet once: the
ledger reference `INT-<YYYYMM>-<wallet>` (`interestReference`) is unique, so a second run finds it
and pays nothing. The amount is `monthlyInterest()`: a twelfth of the plan's yearly rate on the
balance at payout time, pro rata for a wallet opened during that month, rounded down to the cent.
It's booked as a `deposit` with no sender wallet, plus a balance-history line and a notification.
A wallet whose plan can't be looked up is left for the next hour. `GET /wallets` writes the plan's
rate into the savings wallet's `interestRate`, so the apps show the rate that is paid (and the
time-travel demo, `POST /wallets/simulate-time`, pays it too).

**Exchange fee (#168).** `fxQuote()` (`src/fx.ts`, tested) works out an exchange on the plan: this
month's volume so far is the EUR value of the user's `FX-…` and `FXFEE-…` payments since the 1st
(UTC, `exchangedEur`), and only the part above the plan's free allowance pays the fee
(`fxFee` in shared). The fee is taken out of the amount, rounded down to the cent in the source
currency; what's left is exchanged. `POST /fx/exchange` books the exchange (`FX-…`, the net amount)
and the fee as its own `payment` (`FXFEE-…`, no receiver), so the customer sees it in their activity.
`GET /fx/quote?fromWalletId&amount&(toWalletId|toCurrency)` returns the same numbers before the
customer confirms (`toCurrency` for a pocket that the first exchange opens); the mobile Exchange
screen shows the fee line from it and keeps the button off until the quote is in.

### Invoice Service `:8003`

| Endpoint | Method | Purpose |
|---|---|---|
| `/receipts` | GET/POST | Transaction receipts + PDF (`GET /receipts/:id/pdf` — relayed by the gateway as the PDF it is, #95) |
| `/payment-requests` | GET/POST | Payment requests; each one says whether it is `incoming` or `outgoing` for the caller |
| `/payment-requests/:id/pay` | POST | Pay a request |
| `/payment-requests/:id/decline` | POST | Decline a request |
| `/payment-requests/by-reference/:reference` | GET | What an external request's reference would pay — shown before paying a scanned QR (#112) |
| `/payment-requests/by-reference/:reference/pay` | POST | Pay an external request by its reference, by whoever scanned it; body may carry the QR's amount, which must match (#112) |
| `/mandates` | GET/POST | SEPA direct debit mandates |
| `/mandates/:id/cancel` | POST | Cancel a mandate |

---

## Event System

```mermaid
graph LR
    subgraph Publishers
        A["Account Service"]
        W["Wallet Service"]
    end

    subgraph "Event Hub (Gateway)"
        HUB["POST /api/events/publish"]
    end

    subgraph Consumers
        WH["Webhook Subscribers"]
        WSC["WebSocket Clients"]
        RMQ["RabbitMQ Queue"]
    end

    A -->|"account.created<br/>account.frozen"| HUB
    W -->|"balance.updated<br/>payment.confirmed"| HUB

    HUB --> WH
    HUB --> WSC
    HUB --> RMQ

    RMQ -->|"events.account.created"| W
    RMQ -->|"events.account.frozen"| W

    style HUB fill:#34d399,color:#000
```

| Event | Publisher | Payload | Consumers |
|---|---|---|---|
| `account.created` | Account | userId, email, accountType | Wallet (creates default wallets + cards) |
| `account.frozen` | Account | userId, reason | Wallet (freezes all wallets) |
| `balance.updated` | Wallet | walletId, userId, balance | WebSocket → that user's client |
| `payment.confirmed` | Wallet | transaction details + `senderUserId`/`receiverUserId` | WebSocket → sender + receiver only (#108, `services/gateway/src/ws-routing.ts`) |
| `payment.request` *(external, on `bank.payment.request`)* | NexusInfra | reference, customerEmail, amount, currency | Invoice (creates a payment request for the customer) |
| `payment.confirmed` / `payment.failed` | Invoice | the requester's reference, amount / reason | NexusInfra (credits or fails the top-up) |
| `invoice.generate` *(external)* | NexusInfra | reference, customerEmail, period, amount | Invoice (records a monthly hosting statement for the customer) |

**The hub sends an event only to the users it names (#108).** `balance.updated`/`balance.low` go to `payload.userId`, `payment.confirmed`/`payment.failed` to `senderUserId` and `receiverUserId`; any other type, or one that names nobody, goes to nobody. Until #108 every payment — amount, reference, wallet ids — reached every connected user. A new event type reaches no client until it is added to `recipientsOf`.

**Both apps listen to the WebSocket hub** (`ws(s)://<gateway>/?token=<JWT>`). On `balance.updated` they set that wallet's balance; on `payment.confirmed` they fetch wallets and transactions again. The mobile app joined in #107 (`apps/mobile/src/lib/live.ts`): it reconnects after a drop (1 s, doubling to 30 s) and reloads when it returns to the foreground, since events sent while it was in the background are not replayed. The hub is a convenience, not the source of truth: paying a payment request also reloads balances directly in both apps, so a dead socket never leaves an old balance on screen.

### External payment requests (NexusInfra top-ups)

NexusInfra's hosted edition sells server hosting on prepaid credit and collects the money through
FinVault. It shares this broker and `FINVAULT_MESSAGE_KEY`, and the two systems only ever talk over
events:

```mermaid
sequenceDiagram
    participant N as NexusInfra (billing bridge)
    participant R as RabbitMQ
    participant I as Invoice Service
    participant C as Customer (web / mobile)
    participant W as Wallet Service

    N->>R: payment.request on bank.payment.request (reference, customerEmail, amount)
    R->>I: finvault.invoice.external-requests
    I->>I: create a payment request for customerEmail, payable to the merchant account
    C->>I: Pay (or Decline) under Invoices → Payment Requests
    I->>W: transfer customer → merchant
    I->>R: payment.confirmed (NexusInfra's reference + amount) via the Event Hub
    R->>N: credit is added
```

- **Or scan its QR (#112).** NexusInfra also shows the top-up as an EPC QR: the merchant's name and IBAN, the
  amount, and the request's reference as an ISO 11649 RF creditor reference in the structured-reference field.
  Scanning it in the mobile app looks the reference up and offers "Pay €X" for that request — through the same
  claim → transfer → paid → `payment.confirmed` path as Invoices — instead of filling in a plain transfer. Anyone
  signed in may pay an **external** request this way, so a customer whose FinVault address differs from their
  NexusInfra one can still pay; a request between two FinVault users still needs its recipient. A QR whose amount
  differs from the request is refused.
- **Scan-only requests (#117).** A `payment.request` without `customerEmail` is created addressed to nobody: it
  is in no account's Payment Requests and is paid only by scanning its QR. NexusInfra sends one when its customer
  chose "pay by QR", because the address NexusInfra knows may belong to nobody — or to somebody else — here. The
  per-recipient open-request cap protects an inbox, so it does not apply; the requester caps its own open top-ups.
  An address that is present but malformed is still refused.
- **Off unless `NEXUSINFRA_MERCHANT_EMAIL` is set** to an existing FinVault account, and `RABBITMQ_URL`
  is configured. That account receives the money; a request never names its own payee.
- **Who pays is an email**, because a NexusInfra user id means nothing here. FinVault does not check
  that an account with that email exists — the request simply waits for one — so a requester learns
  nothing about who banks here.
- **Delivered twice is created once**: a reference that already has a request creates nothing. One
  consumer takes requests one at a time, so looking first is enough.
- **A request FinVault cannot honour is answered**, with `payment.failed` and the reason (no customer
  email, a non-EUR currency, an amount over the limit, no merchant account, or five requests already
  open for that customer from the same requester — the email is unverified on the other side, and
  without a cap anyone could fill a stranger's list).
- **The answer is sent at least once.** It is marked as sent only when the Event Hub accepted it and
  retried every minute otherwise: by then the customer's money has moved.
- **A monthly statement closes the loop (#94).** When a billing month closes NexusInfra publishes
  `invoice.generate`; the Invoice Service records it for the FinVault account with that address, where
  it appears under Invoices → Receipts with a PDF: *Server hosting — usage for September 2026, paid from
  your prepaid credit*. It is a statement, not a payment — the money moved when the top-up was paid.
  Filed under a reference of its own (`HOST-<month>-<digest>`), because the requester's contains
  characters a file name cannot. Delivered twice is recorded once; an address with no account here is
  skipped.
- **Paying claims the request first** (`pending → processing`) and releases the claim if the transfer
  does not happen, so two taps on Pay cannot transfer twice. This applies to every payment request,
  not only external ones.

---

## Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Mobile** | Expo SDK 54, React Native 0.81 | Cross-platform mobile app |
| **Web** | Vite, React 18, React Router | Marketing site with an in-browser demo of the app on built-in data (#165). Not an API client: no sign-in, no `/api` requests |
| **Backend** | Express.js, TypeScript, ESM | REST API services |
| **ORM** | Prisma 5 | Type-safe database access |
| **Database** | SQLite (dev), PostgreSQL-ready | Per-service data store |
| **Auth** | JWT + bcrypt + sha256 | Token-based authentication |
| **Messaging** | RabbitMQ (AMQP) | Async event streaming |
| **Rate Limiting** | ioredis / in-memory | Request throttling |
| **Validation** | Zod | Runtime schema validation |
| **Testing** | Vitest | Unit + integration tests |
| **CI/CD** | GitHub Actions | Validation + Docker builds |
| **Build** | EAS Build | Android APK/AAB |

---

## Conventions

- Both frontends implement the same screen set in parallel — a change in one usually needs a sibling change in the other.
- Mobile uses `THEME` object tokens (hex); web uses OKLCH CSS custom properties.
- Money formatting differs per app — see [CLAUDE.md](../CLAUDE.md) gotchas.
- `shared/` is consumed from `dist/` — rebuild after edits (`npm run build --workspace=shared`).
