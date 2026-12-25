# FinVault

**A full-stack fintech banking platform** — Expo mobile app, event-driven Node.js microservices, and a marketing website with an in-browser demo of the app.

[![Architecture](assets/badges/architecture.svg)](docs/architecture.md)
[![Language](assets/badges/language.svg)](docs/architecture.md)
[![Database](assets/badges/database.svg)](docs/architecture.md)
[![CI/CD](assets/badges/pipeline.svg)](docs/ci-cd.md)
[![Deploy](assets/badges/deploy.svg)](docs/deployment-strategy.md)

---

## Architecture

```mermaid
graph TB
    subgraph Frontend
        MOB["📱 Expo Mobile"]
        WEB["🖥️ Vite Web"]
    end

    GW["🔀 API Gateway<br/><small>:8000 · REST + WebSocket</small>"]

    subgraph Backend
        ACC["👤 Account<br/><small>:8001</small>"]
        WAL["💰 Wallet<br/><small>:8002</small>"]
        INV["📄 Invoice<br/><small>:8003</small>"]
    end

    RMQ["🐇 RabbitMQ"]

    MOB & WEB --> GW
    GW --> ACC & WAL & INV
    ACC & WAL -.-> RMQ
    RMQ -.-> WAL & INV
```

---

## Features

| Category | What's included |
|---|---|
| **Banking** | Multi-wallet (checking/savings/travel), P2P transfers (email + IBAN), SEPA transfers, deposits |
| **Cards** | Physical + virtual cards, freeze/unfreeze, spending limits, contactless/foreign/ATM controls |
| **Payments** | Scheduled & recurring payments, QR scan-to-pay (EPC069-12), payment requests, direct debits |
| **Savings** | Goals with funding + progress, round-up savings, date-based targets |
| **Insights** | Spend by category, monthly cash flow, balance trends, monthly budgets with alerts |
| **FX** | Currency exchange across 10 currencies with live rate display |
| **Security** | Biometric login, JWT rotation with replay detection, password management, session control, audit logs |
| **Notifications** | Persistent notification center with unread badges and read state |
| **Disputes** | Report transactions, track dispute status |
| **Export** | CSV download (web) and native share sheet (mobile) |
| **Theming** | Dark/light modes, 6 accent palettes, 7 presets, full theme engines on both apps |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Mobile | Expo SDK 54 · React Native 0.81 · TypeScript |
| Web | Vite · React 18 · React Router · TypeScript |
| Backend | Express · Prisma · SQLite · TypeScript (ESM) |
| Auth | JWT · bcrypt · sha256 refresh tokens |
| Messaging | RabbitMQ (AMQP) · WebSocket |
| Rate Limiting | Redis (ioredis) with in-memory fallback |
| Testing | Vitest · 71+ tests across 13 files |
| CI/CD | GitHub Actions · EAS Build |

---

## Quick Start

### Prerequisites

- Node.js v18+
- (Optional) Docker for RabbitMQ

### Install & Run

```bash
# Install all workspaces
npm install

# Start everything (gateway + 3 services + marketing site)
npm run dev

# Or include the mobile app
npm run dev:all
```

`npm run dev` prepares a fresh clone by itself: it creates `.env` from `.env.example`
when there is none (every service is started with `node --env-file=../../.env`, and Node
refuses to start without that file), and each service pushes its database schema before
it starts. The example's secrets are empty, so the services use their development
fallbacks and say so in the log — set real values before deploying.

### Demo Accounts

On first start the account service seeds two demo accounts (a business/admin and a
personal one) so the apps have data to show. They exist for local development only:
see `seedAccounts()` in `services/account-service/src/app.ts` for the details, and
change or disable them before running FinVault anywhere other people can reach.

> When the backend is unreachable, *dev* mobile bundles (Expo Go) fall back to a client-side demo mode.
> Mobile release builds (EAS) show a connection error instead. Mobile backend URL: `EXPO_PUBLIC_API_URL` (`apps/mobile/src/config.ts`).

### Website download links

The marketing site's download buttons come from build-time variables; without them the
page tells visitors to ask the team instead of linking nowhere:

| Variable | What to put in it |
|---|---|
| `VITE_ANDROID_APK_URL` | The EAS build page or direct link of the latest Android APK |
| `VITE_IPHONE_BETA_URL` | A TestFlight public link, once there is one ([docs/iphone-testing.md](docs/iphone-testing.md)) |

Set them in the shell for `npm run build --workspace=apps/web-dashboard`, or pass them as
Docker build args (`--build-arg VITE_ANDROID_APK_URL=…`).

### Run Tests

```bash
npx vitest run       # 71+ tests across 13 files
npm run build        # Typecheck + build all workspaces
```

---

## Service URLs

| Service | URL | Purpose |
|---|---|---|
| Website | http://localhost:3000 | Marketing page + in-browser demo (`/demo`), no API calls |
| API Gateway | http://localhost:8000 | REST + WebSocket entry point |
| Account Service | http://localhost:8001 | Auth, users, sessions |
| Wallet Service | http://localhost:8002 | Ledger, transfers, cards, goals |
| Invoice Service | http://localhost:8003 | Receipts, payment requests, mandates |
| RabbitMQ | http://localhost:15672 | Management UI (Docker only) |

---

## Mobile App

The app talks to the API gateway at `EXPO_PUBLIC_API_URL`. Every build profile in
`apps/mobile/eas.json` points it at the home server, `http://192.168.0.117:8000`. That is a
**LAN address**, so the phone must be on the same Wi-Fi as the server. Off-LAN use needs a public
HTTPS hostname (#105).

### Expo Go (development)

```bash
npm run dev:mobile              # or: cd apps/mobile && npx expo start -c
```

Scan the QR code with Expo Go. A local `apps/mobile/.env` with `EXPO_PUBLIC_API_URL=...`
overrides the default; delete it, or point it at the server. Use `-c` after changing it,
because Metro caches inlined env values. Remote push notifications don't work in Expo Go;
use an EAS build for those.
Running the backend on your own computer (`npm run dev`) instead of the server? Put
`EXPO_PUBLIC_API_URL=http://<that-computer's-LAN-IP>:8000` in `apps/mobile/.env`.

### Getting the latest installable build (EAS)

The plain-HTTP setting and the API URL are baked into the native build, so **every config
change needs a new build**. An installed APK never picks up a new URL by itself.

**Option A: from your own machine** (needs `npx eas-cli login` once, with the `tombomekestudios` Expo account):

```bash
git checkout dev && git pull
cd apps/mobile
npx eas-cli build --platform android --profile preview      # sideloadable APK
```

When it finishes (about 10–20 min on the free tier), EAS prints a link and a QR code. Open
it on the phone, download the APK and install it (allow "install unknown apps" once).
Every build is also listed at expo.dev → tombomekestudios → FinVault → Builds.

**Option B: from GitHub** (needs the `EXPO_TOKEN` repository secret, see TODO.md):
Actions → **Build Mobile (EAS)** → *Run workflow* → pick the branch (`dev`) and profile
`preview`. Pushes to `main` build the installable `preview` APK automatically (#133); pick `production` on a manual run for a Play Store AAB. The build itself runs
on expo.dev, where the download link appears.

| Profile | Output | Use |
|---|---|---|
| `preview` | APK | Install directly on your phone (this is what you want for testing) |
| `development` | dev-client APK | Like Expo Go, but with all native modules |
| `production` | signed AAB | Play Store upload only; can't be installed directly |

**iOS:** `npx eas-cli build --platform ios --profile preview` makes an **iOS Simulator** build
(no Apple account needed; run it in the Simulator on a Mac with Xcode). A build for a real
iPhone or TestFlight needs the Apple Developer Program first; see
[docs/deployment-strategy.md → iOS](docs/deployment-strategy.md#10-ios-iphone).
Teammates testing on an iPhone: [docs/iphone-testing.md](docs/iphone-testing.md) (TestFlight, no Mac needed).

If the app says *"Can't reach the FinVault server (http://192.168.0.117:8000)"*: check that the
phone is on the home Wi-Fi, then open `http://192.168.0.117:8000/api/wallets` in the phone's
browser. A JSON "unauthorized" answer means the server is reachable and the build is at fault
(rebuild). A timeout means the network or server is at fault. On the server, run `./nexus ps`.

See [docs/deployment-strategy.md](docs/deployment-strategy.md) for the full deployment guide.

---

## Docker

```bash
docker-compose up --build -d    # RabbitMQ + all services
```

---

## Documentation

| Document | Contents |
|---|---|
| [docs/architecture.md](docs/architecture.md) | System design, data models, API endpoints, event flow |
| [docs/security.md](docs/security.md) | Auth flows, token lifecycle, rate limiting, threat model |
| [docs/design-system.md](docs/design-system.md) | Tokens, components, motion library, theming, a11y |
| [docs/ci-cd.md](docs/ci-cd.md) | GitHub Actions pipelines, branch protection |
| [docs/feature-roadmap.md](docs/feature-roadmap.md) | Feature matrix, comparison vs. Revolut/N26 |
| [docs/deployment-strategy.md](docs/deployment-strategy.md) | EAS Build, Docker, Play Store |
| [CLAUDE.md](CLAUDE.md) | Agent rules, codebase map, conventions |
| [TODO.md](TODO.md) | Task tracking & progress |

---

## Project Structure

```
FinVault/
├── apps/
│   ├── mobile/                     # Expo (React Native) mobile app
│   │   ├── src/components/         # UI primitives, Motion, Shell, FVLogo
│   │   ├── src/screens/            # 17 screens (Overview → Disputes)
│   │   └── src/lib/                # EPC QR, CSV, validation
│   └── web-dashboard/              # Vite + React 18 marketing site + demo
│       ├── src/components/         # Shell, UI, Icons, BankCard
│       ├── src/screens/            # 18 screens (Landing → SecurityCenter)
│       └── src/lib/                # Session, EPC, CSV, validation
├── services/
│   ├── gateway/                    # API proxy + WebSocket + Event Hub
│   ├── account-service/            # Auth, users, sessions, audit
│   ├── wallet-transaction-service/ # Wallets, transactions, cards, goals, FX
│   └── invoice-service/            # Receipts, payment requests, mandates
├── shared/                         # Auth, validation, events, integrity
├── docs/                           # Architecture, security, design, CI/CD
└── .github/workflows/              # 6 CI/CD pipelines
```

---

<p align="center">
  <strong>Built by <a href="https://github.com/Tombomeke-Studios">Tombomeke Studios</a></strong>
</p>
