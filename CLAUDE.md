# FinVault — CLAUDE.md

Fintech banking demo: Expo mobile app + Node microservices + a Vite marketing site with an in-browser demo.
This file is **context + rules only** — all tasks and progress live in [TODO.md](TODO.md).

---

## 1. Language policy

**Everything is written in English** so the project is uniform end to end:

- UI copy, labels, toasts, error messages (both apps)
- Code comments, identifiers, log output
- Documentation (`docs/`, README, this file), commit messages, PR titles/bodies, test names
- Exceptions: locale *data* stays authentic (`money()` formats nl-NL, seed addresses like
  "België", IBANs) — that's content, not interface language.
- Found a leftover Dutch string? Translate it as a small `fix(...)` cleanup commit when
  you're touching that area anyway.

## 2. Branch strategy — three tiers

```
feature/<topic>  →  dev  →  staging  →  main
```

| Branch | Purpose | Who merges into it |
|---|---|---|
| `feature/<topic>` | Active development — one logical topic per branch | You, via PR |
| `dev` | Integration — always CI-green, shared ground truth | PRs from feature branches |
| `staging` | Production preparation — env hardening, migration dry-run, smoke tests | PR from `dev` once a milestone is complete |
| `main` | Production — only ever updated from `staging` | PR from `staging` after sign-off |

**Rules:**
- A feature branch **never** targets `main` or `staging` directly.
- `staging` only receives merges from `dev` — never individual feature branches.
- `main` only receives merges from `staging` — never from `dev` or feature branches.
- **`main` and `staging` are permanent branches — never delete them.** The repo
  setting *Automatically delete head branches* applies to feature branches only;
  if a promotion PR accidentally deletes staging, recreate it immediately from main
  (`git push origin origin/main:refs/heads/staging`).
- A red CI on `dev` is everyone's problem — fix it before opening new PRs.
- The GitHub **default branch is `dev`** (since 2026-06-12): new PRs target it by
  default, fresh clones check it out, and issue auto-close fires on merges into it.
  This changes nothing about the release flow above — `main` stays the production tier.

## 2a. GitHub issues — every task is a trackable issue

Tasks live in two places that must stay in sync:

- **TODO.md** — the working checklist, grouped per branch (single source of truth for *progress*)
- **GitHub issues** — the trackable mirror of every open TODO item (single source of truth for *linking*: PRs, commits, discussion)

**Trigger table — when X happens, the agent does Y, immediately and unprompted:**

| Moment | Action |
|---|---|
| You add an actionable item to TODO.md | Create its GitHub issue (rule 1) and put the `(#N)` ref on the TODO line |
| You promote a backlog group to `feature/<topic>` | Verify every item in it has an issue; create any missing ones first |
| You discover a bug while working | Issue immediately (`type:bug`), then decide: fix now or backlog |
| You open a PR | One `Closes #N` line per completed issue in the PR body |
| The PR merges | Verify the issues auto-closed; move the group to Done in TODO.md; `git fetch --prune` (GitHub deletes the head branch automatically) |

**Rules:**

1. **Every actionable TODO item gets a GitHub issue** — at the latest when its backlog
   group is promoted to an active `feature/<topic>` group; bugs get one immediately.
   Create with `gh issue create --title "..." --body "..." --label scope:<x> --label type:<y>`.
2. **Title** = the TODO line, imperative. **Body** = context, acceptance criteria,
   affected files, links to the relevant doc (§5).
3. **Labels:** one `scope:*` label (mobile/web/gateway/account/wallet/invoice/shared/
   security/docs/ci) + one `type:*` label (bug/feature/refactor/test/docs). Keep the
   label set in sync with the commit scopes in §3.
4. **TODO.md items carry their issue ref:** `- [ ] Fix X (#12)` — add the ref the
   moment the issue exists.
5. **PR bodies close their issues:** list every completed issue as `Closes #N` (one per
   line) in the PR description. GitHub closes them natively when the PR merges —
   auto-close fires on default-branch merges, and the default branch is `dev` (§2).
   The issue's Development sidebar shows the linked PR automatically.
6. An issue is only ever closed by a merged PR — or manually with a comment explaining
   why (duplicate, obsolete, won't fix). Never silently.
7. Open issues are the **backlog**, not a failure signal: an issue stays open until its
   feature branch ships. Don't close issues to "clean up" — close them by shipping.

## 2b. The iteration loop (follow for every unit of work)

A "unit" = one function, feature, fix, or refactor — the smallest shippable slice.

1. **Pick** the next unticked item from the active branch group in TODO.md.
   No active group? Promote backlog items into a new `feature/<topic>` group first —
   and create the GitHub issues for them (§2a) as part of that promotion.
2. **Read context** before touching code: the codebase map below + the matching doc
   (§5). Don't rediscover what's already documented.
3. **Implement** the slice. Match surrounding style; reuse the shared primitives
   (Motion/Toast/Icon on mobile, tokens/`.btn`/`.field` on web, shared/ on backend).
4. **Test it** (§4): write or extend tests for new behavior, then run the targeted
   tests and typecheck the workspace(s) you touched.
5. **Document it** (§5): update the affected doc(s); new files or moved responsibilities
   also update the codebase map in this file.
6. **Tick TODO.md** for the item (add follow-up items you discovered to the backlog).
7. **Commit** — one small commit containing the code + tests + docs + TODO tick (§3).
8. **Push** — `git push` after every commit (set upstream on the first push). Work
   that only exists locally doesn't count as saved; the remote must always mirror
   progress so nothing is lost between sessions.
9. Repeat 1–8 until the branch group is fully ticked.

**Branch finish protocol** (after the last item on a feature branch):
1. Mirror CI locally from the repo root: `npm run build && npm test` — both must pass.
2. Push the final state and open a PR **targeting `dev`**: summary per commit, what was
   tested, link the relevant docs, and a `Closes #N` line per completed issue (§2a).
   Never open a PR with failing local checks.
3. CI is `.github/workflows/validate.yml` (install → prisma generate → shared build →
   workspace builds → `vitest run`) and runs on every PR — see [docs/ci-cd.md](docs/ci-cd.md)
   for the full pipeline reference and how to maintain the workflow files.
   **A red PR is not done** — keep fixing (and pushing) on the branch until it's green.
4. After the feature PR merges into `dev` and CI is green: move the branch group in
   TODO.md to the Done section and verify the linked issues were auto-closed.
5. The remote head branch is deleted automatically on merge (repo setting
   *Automatically delete head branches*). Locally run `git fetch --prune` and
   `git branch -d feature/<topic>` — merged branches never linger.

**Promoting `dev` → `staging` → `main`:**
1. Open a PR `dev → staging` only when a full milestone is complete.
   **Wait for `validate.yml` CI to pass on the PR** before merging — never merge a
   red promotion PR. Use the PR body to list: what changed, migrations needed, env
   var changes.
2. After the PR merges into `staging`, **wait for `validate.yml` CI on the staging
   push** to go green. Then verify `.env` values for production, run
   `npm run build && npm test` locally, do a manual smoke test against a staging DB
   if available.
3. Open a PR `staging → main` only after step 2 is fully signed off. **Again wait
   for CI to pass on this PR** — the same `validate.yml` pipeline runs on every PR
   and on pushes to `dev`, `staging`, and `main`.
4. After merging to `main`: tag the release (`git tag vX.Y.Z`) and push the tag.
   CI will also trigger the Docker build workflows (`build-*.yml`) and the EAS
   mobile build (`build-mobile.yml`) automatically on main pushes.
5. After merging to `main`: recreate the staging branch if auto-delete removed it
   (`git push origin origin/main:refs/heads/staging`). Staging must always exist.

## 3. Commit rules

- **One logical change per commit.** If the message needs "and", split it.
  Code + its tests + its docs + its TODO tick belong *together* in that commit.
- Never mix refactoring with behavior changes; never mix dependency bumps with code
  (deps get their own `chore(...)` commit, like expo-clipboard/secure-store did).
- Format: `type(scope): imperative summary` — body explains *why* when non-obvious.
  - **Types:** `feat` `fix` `docs` `chore` `refactor` `test` `ci`
  - **Scopes:** `mobile` `web` `gateway` `account` `wallet` `invoice` `shared` `security` `docs`
  - Examples from this repo's history:
    `fix(security): require X-Service-Secret on /users/profile-by-email`,
    `feat(mobile): persistent sessions via expo-secure-store`.
- Docs-only and test-only commits are fine (`docs:`/`test:` prefix).
- Before every commit: `npx tsc --noEmit` in each touched workspace
  (web: `npm run build` since that includes tsc). Don't commit red.

## 4. Testing rules

- Runner: **vitest**, colocated `*.test.ts` next to the source. Root `npm test` runs
  everything; `npx vitest run <file>` for a targeted run.
- Existing suites: `services/wallet-transaction-service/src/{ledger,sepa-validator}.test.ts`,
  `shared/src/events.test.ts`.
- **New backend logic ⇒ unit tests required** (validators, helpers, token logic).
  For endpoint tests, first refactor the service to export `app` without calling
  `listen()` (currently index.ts starts the server on import — known gap, see TODO).
- Pure helpers in `shared/` always get tests.
- Frontend changes: minimum bar is a clean typecheck of **both** apps when you touch a
  shared pattern (the apps mirror each other); add component tests when test infra for
  RN/React lands (not set up today — don't block on it, note it in TODO instead).
- Bug fixes: when feasible, write the test that would have caught the bug first.

## 5. Documentation rules — which doc owns what

| You changed… | Update |
|---|---|
| Services, endpoints, events, infra topology | [docs/architecture.md](docs/architecture.md) |
| Auth, sessions, secrets, rate limits, known gaps | [docs/security.md](docs/security.md) |
| Tokens, colors, typography, motion, components, a11y | [docs/design-system.md](docs/design-system.md) |
| Anything under `.github/workflows/` (triggers, steps, pinned actions) | [docs/ci-cd.md](docs/ci-cd.md) |
| Product feature set vs. real banking apps (gaps, priorities) | [docs/feature-roadmap.md](docs/feature-roadmap.md) |
| EAS Build/Submit/Update, VM hosting, Play Store, deployment options | [docs/deployment-strategy.md](docs/deployment-strategy.md) |
| How testers install the iPhone build (TestFlight), owner's Apple setup | [docs/iphone-testing.md](docs/iphone-testing.md) |
| New/moved/renamed files, new commands, new gotchas | **This file** (map in §7, gotchas in §8) |
| Setup / how-to-run instructions | README.md |
| Tasks, progress, follow-ups | [TODO.md](TODO.md) — and *only* there |

Rule of thumb: if a future session would have to read source code to learn it, it
belongs in a doc. Keep docs truthful — delete claims that stopped being true.

## 6. Commands

| What | Command (repo root) |
|---|---|
| Everything (services + web) | `npm run dev` (kills busy ports first) |
| Everything + mobile | `npm run dev:all` |
| One service | `npm run dev:gateway` / `dev:account` / `dev:wallet` / `dev:invoice` |
| Web only / Mobile only | `npm run dev:web` / `npm run dev:mobile` (Expo Go) |
| Build all workspaces | `npm run build` (`prebuild` builds `shared` first, #110; mobile has no build script — skipped) |
| All tests | `npm test` (= `vitest run`, picks up `*.test.ts` everywhere) |
| Targeted tests | `npx vitest run path/to/file.test.ts` |
| Typecheck one app | `npx tsc --noEmit` inside that workspace |
| Docker stack | `docker-compose up` (RabbitMQ + gateway + 3 services) |
| CI mirror | `npm run build && npm test` |

Demo logins: `admin@finvault.com` / `test@finvault.com` (seeded backend accounts), or
the same emails offline → client-side mock demo mode (mobile dev bundles only). The website's
demo (`/demo`) needs no login. Mobile API base: `EXPO_PUBLIC_API_URL` (`apps/mobile/src/config.ts`, per-profile in `eas.json`).

## 7. Codebase map — where is what

### apps/mobile (Expo SDK 54, RN 0.81, themed dark/light)
| File | Contents |
|---|---|
| `App.tsx` | All app state: auth/token, wallets/transactions/cards/goals, route string (`'overview'`, `'account:<walletId>'`, …), all API handlers (`handleLogin/Transfer/Deposit/OwnTransfer/UpgradePlan`), mock-data builder, deposit + plan-upgrade sheets, Android BackHandler, session restore + splash, the live WebSocket connection to the gateway hub (#107). `ErrorBoundary` class wraps the root to catch render-time crashes in production builds |
| `index.ts` | Entry point: `registerRootComponent` + global `ErrorUtils` handler for async crashes in standalone builds |
| `app.json` | Expo config: `android.package` / `ios.bundleIdentifier` (both `com.tombomekestudio.finvault`), `versionCode` / `ios.buildNumber`, `owner` (tombomekestudios), EAS `projectId`, plugins (`expo-local-authentication` + `expo-secure-store` + `expo-camera` + `expo-notifications` + `react-native-android-widget` + `@bacons/apple-targets`) — the plugins are required; missing one = instant crash. iOS: phone-only (`supportsTablet: false`), opaque `assets/ios-icon.png` (iOS fills `icon.png`'s transparent corners with white), dark launch screen, `ITSAppUsesNonExemptEncryption: false`; permission strings come from the plugin options (camera, microphone, Face ID) |
| `babel.config.js` | **Required for standalone builds** — `babel-preset-expo`; Expo Go provides this implicitly but EAS-built APKs crash without it |
| `eas.json` | EAS Build profiles: `development` (internal APK / ad-hoc iPhone build), `preview` (sideloadable APK / **iOS Simulator** build — no Apple account needed), `production` (signed AAB for Play Store / App Store build); all profiles set `EXPO_USE_METRO_WORKSPACE_ROOT=1` for monorepo support. iOS device builds need the Apple Developer Program (docs/deployment-strategy.md → iOS) |
| `metro.config.js` | **Critical for monorepo** — sets `watchFolders` to monorepo root and `nodeModulesPaths` to both workspace + root `node_modules`; without this, hoisted native packages are not compiled in and the standalone APK crashes instantly |
| `app.config.js` | Dynamic layer over `app.json`: only when the bundled `EXPO_PUBLIC_API_URL` is `http://`, adds `expo-build-properties` with Android `usesCleartextTraffic` = true and an iOS App Transport Security exception for that one host (`NSExceptionDomains` + `NSAllowsLocalNetworking`, arbitrary loads stay off). Check with `EXPO_PUBLIC_API_URL=… npx expo config --type public` |
| `src/config.ts` | `API_URL` (`EXPO_PUBLIC_API_URL`, default = home server `http://192.168.0.117:8000`), `DEMO_MODE_ENABLED` (dev bundles only unless `EXPO_PUBLIC_DEMO_MODE`), `UNREACHABLE_MESSAGE`. Tests: `config.test.ts` |
| `src/session.ts` | SecureStore token persistence: `saveSession/loadSession/clearSession/tryRefreshSession/revokeSession` (`tryRefreshSession`: token, `null` = refused, `undefined` = offline) |
| `src/api.ts` | `authFetch` — **use it for every signed-in request** (not bare `fetch`): on 401 it refreshes once and retries; `setAuthHandlers` (App.tsx) applies the new token or signs out. Logic in `lib/authFetch.ts` (tested), #138 |
| `src/biometrics.ts` | OS biometric prompt (expo-local-authentication): `isBiometricAvailable/authenticateBiometric` (device PIN not accepted), `biometricLabel()` ("Fingerprint"/"Face ID"/…) |
| `src/accounts.ts` | Saved accounts on this phone + one biometric device credential per account, stored with SecureStore `requireAuthentication` (`storeBiometricCredential/readBiometricCredential`, `rememberAccount/patchAccount/forgetAccount`, `hardwareBindingAvailable`). Pure list logic in `src/lib/accounts.ts` (tested). See docs/security.md → Mobile biometrics (#121) |
| `src/privacy.ts` | Privacy mode flag (`amountsHidden/loadAmountsHidden/setAmountsHidden`, SecureStore); `money()` masks with `lib/privacy.ts` `maskAmount` when on; toggled from the Overview balance (#129) |
| `src/push.ts` | Expo push registration (skipped in Expo Go), `sendTokenToServer`, and the Settings switch: `loadPushEnabled`/`setPushEnabled` (off = `DELETE /users/push-token`, kept in SecureStore; sign-in registers only while on, #140) |
| `src/widgets/` | Home-screen widgets, eight kinds (#160, #161, #172, #173). `index.ts`: `updateWidgets`/`clearWidgets`/`registerWidgets`/`pinWidget(kind)`, `widgetsAvailable`; `AndroidWidgets.tsx`: how the Android ones look. What they show and which links they may open is `src/lib/widget.ts` (tested) |
| `targets/widget/` | The iPhone widget extension: `FinVaultWidget.swift` + `expo-target.config.js`, added at prebuild by `@bacons/apple-targets` |
| `src/haptics.ts` | `haptic.tap/select/success/warning/error` (expo-haptics, #125); toasts trigger the outcome haptics, `PressableScale`/`Tappable` the tap; see docs/design-system.md → Haptics |
| `src/theme.ts` | Theme engine: mutable `THEME` tokens (hex), dark/light palettes × 6 accents, named hues (`info/violet/sky/orange/pink/cyan/green`, `onNeg`), `tint()` soft backgrounds, `hueColor()`, `contrastRatio()`, `setAppTheme`/`subscribeTheme`, `themedSheet` StyleSheet proxy, secure-store persistence. Tests: `theme.test.ts` (incl. WCAG AA for every mode × accent) |
| `src/components/Icon.tsx` | Name → Feather glyph map + `MCI_MAPPING` (MaterialCommunityIcons fallback: `flame`, `faceId`). Unmapped → help-circle |
| `src/components/Motion.tsx` | `PressableScale`, `Tappable` (drop-in `TouchableOpacity` with a size-aware spring press; use it for every row and button), `FadeSlideIn`, `StaggerIn`/`StaggerChildren` + `useListEntrance` (quick list entrance on first show only), `AnimatedProgressBar`, `CelebratePop` (goal-reached pop), `CountUp`, `Shimmer`, `ScaleIn`, `AnimatedCard` (glass + entrance + press), `BalanceDisplay` (CountUp + typography), `useSheetDepth`/`SheetDepthView` (app content recedes behind an open sheet; the view wraps the main content in App.tsx), `SwipeRow` (swipe-to-reveal row actions, #127), `RollingNumber` (odometer digits; `BalanceDisplay` uses it, #127), `HoldToConfirm` (press-and-hold send button, #141), `useReducedMotion` — use these, no ad-hoc Animated code |
| `src/components/Moments.tsx` | One-off animations for moments that mean something (#162): `LaunchSplash`, `Shake`, `RingBell`, `useArrivals` + `ArriveRow`, `SlidingPill` |
| `src/components/WidgetGallery.tsx` | Settings → Home-screen widgets: every kind with a picture, tap to add (#174) |
| `src/components/FVLogo.tsx` | SVG logo matching the web FVLogo — gradient brand mark + wordmark, theme-aware |
| `src/components/Toast.tsx` | `useToasts()` + `<ToastHost/>`; `fire(title, body, type)` success/info/warn/error; swipe up to dismiss |
| `src/components/MobileExtras.tsx` | `MobileSheet` (bottom sheet: spring, drag-dismiss, keyboard-aware, recedes the screen behind it via `useSheetDepth`), `MobileCardDetail` (reveal + clipboard copy), `LimitsSheet` (monthly limit only; `onSaveLimits` resolves true when saved — the card switches live on the Cards screen, #140) |
| `src/components/SuccessOverlay.tsx` | Full-screen success moment (burst + springing check + CountUp amount + Done), shown after a send (#125), a top-up and an own-account transfer (#127; App-level `success` state) |
| `src/components/QrScanSheet.tsx` | Scan-to-pay sheet: expo-camera + permission flow, accepts EPC069-12 SEPA QR only |
| `src/lib/` | `accounts.ts` (saved-accounts list logic, #121), `routes.ts` (tab order, `planTransition` for screen changes, `parseSendArg` for `transfer:…`, #153; route history `pushRoute`/`popRoute`/`routeBase`, #144), `odometer.ts` (rolling-number cells, #127), `wallets.ts` (`walletLabel(w)` — the only way to name a wallet on mobile, #139), `categories.ts` (`categorize(desc)`: spending category + merchant, whole-word rules, #140), `authFetch.ts` (401 → one shared refresh → retry, #138), `apiError.ts` (`errorText(res, fallback)`: the server's `error`/`message` for a toast, #145), `dayGroups.ts` (activity grouped by day, #129), `flow.ts` (`txFlow`/`signedAmount`: in, out or internal — own-account moves count as neither; `monthlyCashflow` keyed by `YYYY-MM`, #142), `privacy.ts` (`maskAmount`, #129), `payee.ts` (`payeeVerdict`: the review sheet's name-check line, #141), `epc.ts` (EPC QR build/parse, incl. the RF creditor reference + `isValidRfReference`, #112), `validate.ts` (email/IBAN), `csv.ts` (export), `live.ts` (WebSocket hub URL, message → action, reconnect backoff, #107), `motion.ts` (press scale, entrance timing and toast swipe thresholds), `goals.ts` (`goalPct`, `reachesGoal`), `destinations.ts` (every screen outside the tabs; add new ones here so the Hub and search find them) + `search.ts` (#153), `attention.ts` (Home's needs-you strip, #154), `chart.ts` (daily balances from transactions, #154), `split.ts` (cent-exact shares, #155), `recurring.ts` (subscriptions, #156), `plans.ts` (re-exports `shared/src/plans.ts`: what the user's plan allows, #166) — all unit-tested |
| `src/components/BankCard.tsx` | Card visual; `CARD_SCHEMES` (metal/cyan/violet/gold/accent); `BankCardBack` + `FlipCard` (3D flip to number/expiry/CVV, #127) |
| `src/components/UI.tsx` | `ScreenHeader` + `HeaderAction` (header of every pushed screen: round back button, title, right slot), `EmptyState` (icon + title + line + optional action, for every empty list), `ListStatus` + `LoadStatus` (shimmer rows while loading, error with Retry; render it while `list.length === 0 && status !== 'ready'`, #145), `walletColor(type)`, `money()` (nl-NL! use `{whole:true}`, never string-strip; masks amounts in privacy mode — never format money any other way, or it leaks past privacy mode), `relTime`, `walletIcon(type)`, `CategoryIcon`, `Delta`, `Avatar` |
| `src/components/Charts.tsx` | `BalanceChart` (draws in, scrubbable), `Ring`, `Donut`, `CashflowBars`; geometry in `lib/chart.ts` |
| `src/components/TxRow.tsx` | `TxRow` + `txCategory`/`txTitle`/`txAmount`: the one way a transaction is shown in a list |
| `src/components/ScreenStack.tsx` | Navigator behind the state routes: tabs stay mounted, pages slide in over them, iOS edge swipe-back, hidden pages frozen (#153) |
| `src/components/SearchOverlay.tsx` | Global search: screens, people, accounts, payments (#153) |
| `src/components/Shell.tsx` | Top bar (avatar→settings, search, bell) on tabs + bottom nav: Home, Cards, Send, Activity, Hub (pads the safe-area bottom inset, #122) |
| `src/screens/` | One file per screen: Hub (every screen outside the tabs), Overview, Transactions, Transfer (Send opens a review sheet: payee name check via `checkPayee` in App.tsx + hold-to-send, #141), Cards, Savings, Analytics, Settings (incl. Security-activity sheet, biometric link toggle, switch account), SecurityCenter (password, 2FA, sessions, linked biometric phones #124), Auth (saved-accounts list → biometric or password sign-in), AccountDashboard (`account:<id>` route) |

### apps/web-dashboard (Vite + React 18 + React Router) — marketing site, no API (#165)
| File | Contents |
|---|---|
| `src/App.tsx` | Routes: `/` landing page, `/demo` full-screen demo, anything else → `/`. Theme state (`loadTheme`/`applyTheme`/`saveTheme`). No sign-in, no `fetch` |
| `src/screens/ScreenLanding.tsx` | The marketing page: hero + live demo phone, features, safety, steps, download cards (`VITE_ANDROID_APK_URL` / `VITE_IPHONE_BETA_URL`), FAQ. **Claims must be true of the shipped app** (docs/design-system.md → Website) |
| `src/demo/` | `demoData.ts` (fictional customer, six months of transactions relative to now on `lib/flow` + `lib/categories`, `buildDemoData` → `AppData`, `demoBudgets`, `demoPayeeCheck` (stand-in for the server's name check), `demoCardNumber`; tested), `DemoApp.tsx` (`DemoApp`: the screens on demo state, all actions local, route arguments like `transfer?to=<id>` passed as the screens' `query` prop; `DemoFrame`: phone mockup or full screen) |
| `src/types.ts` | `AppData`, `Wallet`, `Transaction`, `CardItem`, `Goal`, `Beneficiary`, `SpendCat`, `MonthlyBar`, `ToastData` |
| `src/screens/` | Demo screens: Overview, Transactions, Transfer (review + payee name check, #147), Cards, Savings, Analytics, Settings, AccountDashboard — they take data + callbacks and never call the API |
| `src/lib/` | `validate.ts` (email/IBAN), `csv.ts`, `epc.ts` (EPC QR build/parse), `categories.ts`, `flow.ts`, `payee.ts` (same rules as mobile), `transactions.ts` (`txTitle`/`txCategory`/`txAmount`: the one way a transaction is shown), `wallets.ts` (`walletLabel`/`walletIcon`), `search.ts` (command palette; a new demo screen gets an entry in `DESTINATIONS`), `plans.ts` (re-exports `shared/src/plans.ts`, #166) — unit-tested |
| `src/theme.ts` | Theme engine: `ThemeConfig`, `ACCENTS`/`FONTS`/`PRESETS`, `applyTheme()` (data-attrs + accent vars on `<html>`, runtime cross-fade), `loadTheme()`/`saveTheme()` (localStorage `fv_theme`) |
| `src/index.css` | The only CSS entry — 7 layers with a token-contract header: primitives → mode palettes → style axes (`data-mode/radius/density/card`) → base → components (`.btn/.field/.chip/.card/.nav-item`) → motion (`fv*` keyframes + utilities, `.stagger`, theme cross-fade) → reduced-motion kill-switch. Accent-as-text uses `--accent-ink`, category hues use `--cat-l`/`--cat-soft-a` |
| `src/components/` | `Shell` (bottom tabs via `compact`, or sidebar; `FVLogo` theme-aware SVG lockup), `UI` (money en-US, Toast, Sheet), `CommandPalette` (search with ⌘K / Ctrl K, `/`, or the top bar, #157), `Icon` (SVG path registry + `ALIAS`; an unknown name silently shows the grid icon, so add the path first), `BankCard` + `SwipeableCards`, `IOSFrame` (`IOSDevice` mockup) |

### services (Express + Prisma/SQLite each, ESM)
| Service | Key routes (src/index.ts) |
|---|---|
| `gateway` :8000 | `ws-routing.ts` — `recipientsOf`: which users a hub event may reach (#108); unknown types and events naming nobody reach nobody. Tests: `ws-routing.test.ts`. `relay.ts` — `relayResponse`: JSON stays JSON, anything else (a receipt PDF, an empty 204) is passed on as its bytes; the proxy used to parse every answer as JSON and 502 on the rest (#95). Tests: `relay.test.ts`. `/api/*` proxy map, per-IP rate limit, CORS allowlist (`CORS_ORIGINS`), WebSocket hub (`?token=JWT`), Event Hub `POST /api/events/publish` (X-Service-Secret) |
| `account-service` :8001 | `billing.ts` — plan prices + `planChange`/`chargeReference` (pure, #119); `billingDeps.chargeFee` + `runRenewals` in `app.ts` (hourly from `index.ts`). Tests: `billing.test.ts`, `auth.test.ts`. `/auth/register|login|refresh|logout`, `/users/profile`, `/users/plans`, `/users/plan`, `/auth/biometric/enroll|login` + `/users/biometric-devices` (device-bound biometric sign-in, #120), `/users/audit-logs`, internal `/users/profile-by-email` + `/users/profile-by-id` (X-Service-Secret), `issueTokenPair()` + sha256 `hashToken()`, lockout + rate limits, `seedAccounts()` |
| `wallet-transaction-service` :8002 | `/wallets` (+deposit/history/credit-line/simulate-time), `/transactions` (+transfer/own-transfer/sepa-transfer/internal-transfer/internal-fee), `/cards` (+freeze/limit), `/goals` (+fund, PUT/DELETE), `walletLabel()`, webhook consumer, seed self-healing. `iban.ts` — `generateBelgianIban` (16 characters, valid national + mod-97 check digits; **never build an account number by hand** — the old prefix-plus-random-digits ones were 22 characters and failed FinVault's own validator, #98), `iban-repair.ts` — `repairInvalidIbans`, run at start-up, gives such wallets a valid IBAN and takes saved payees and scheduled payments along. `goals.ts` — `goalRefundAmount` (#137): goals are earmarks inside the savings wallet, whose balance is ledger truth, never recomputed from goal totals. `spend.ts` — `spendByWallet`/`spendByCategory`/`budgetCategoryOf`: card and budget spend computed on read from the ledger (#140). `scheduled.ts` — `nextRunAfter`/`nextFutureRun` (standing-order dates; missed periods are skipped, not paid twice); `runScheduledPayments()` in index.ts runs due ones hourly via `executeTransfer()` (#140). `payee.ts` — `matchPayeeName`/`payeeCheckResponse` (Verification of Payee: match/close/none; the holder's name is only returned on a close match) + `createWindowLimiter` (#141); route `GET /transactions/payee-check`. `cards.ts` — `newCardDetails` (Luhn-valid number per card, CVV, expiry) + `holderName` (#143); `cardHolderFor(email)` in index.ts looks up the profile name. `fx.ts` — rates and exchange rules; the wallets, never the request, decide the currencies (#150); `fxQuote`/`exchangedEur`: the plan's exchange fee, quoted by `GET /fx/quote` and charged as its own `FXFEE-…` payment (#168). `interest.ts` — `runMonthlyInterest` (#167): last month's savings interest at the plan's rate, once per wallet and month, hourly from index.ts; `planOf(userId)` in index.ts asks the account service for the plan (null = refuse with 503, never guess). Tests: `interest.test.ts`, `fx.test.ts`, `ledger.test.ts`, `sepa-validator.test.ts`, `iban.test.ts`, `goals.test.ts`, `cards.test.ts`, `spend.test.ts`, `scheduled.test.ts`, `payee.test.ts` |
| `invoice-service` :8003 | Invoices, payment requests, mandates, `pdf-generator.ts`. `external-requests.ts` — payment requests that arrive over the bus from NexusInfra (`bank.payment.request`): pure, dependency-injected, answered with `payment.confirmed`/`payment.failed` carrying the requester's reference; off unless `NEXUSINFRA_MERCHANT_EMAIL` is set. Scanning a top-up's QR pays it by reference (`/payment-requests/by-reference/:reference[/pay]`, `payByReferenceProblem`, #112); both pay routes go through `settlePaymentRequest`. A request without `customerEmail` is scan-only (#117): addressed to nobody, paid only by reference. Tests: `external-requests.test.ts`. `external-invoices.ts` — NexusInfra's monthly `invoice.generate` recorded as a hosting statement under the customer's receipts (no money moves; filed under a file-name-safe `HOST-…` reference). Tests: `external-invoices.test.ts` |

### shared/ (rebuild after edits: `npm run build --workspace=shared`!)
`auth.ts` (JWT_SECRET/SERVICE_SECRET + warnings, `verifyToken`, `requireAuth`,
`requireServiceSecret`) · `validation.ts` (zod schemas + `validateBody`) ·
`events.ts`/`rabbitmq.ts` (event envelopes, topic exchange + DLQ) ·
`integrity.ts` (HMAC tx hashing) · `types.ts` · `plans.ts` (what each plan gives: `PLAN_PERKS`, card/limit/exchange/interest rules,
`perkLines()` for the plan sheets; no imports, because the mobile app and the website import it by relative path through their
`src/lib/plans.ts`, #166–#169; tested).

## 8. Conventions & gotchas

- **Banking is mobile-only.** The website is marketing plus a demo on built-in data (#165): a
  new app feature needs no web counterpart. Mirror it in the demo only when it's worth showing
  off, and never add a `fetch`, a sign-in or a server dependency to `apps/web-dashboard`.
- **Mobile money():** nl-NL, `.` = thousands separator → `money(x,'EUR',{whole:true})`
  for round amounts. **Web money():** en-US, `.replace('.00','')` is safe there.
- Mobile is **state-routed** (no nav lib): `setRoute('cards')`, `route === 'account:<id>'`. Routes form a history
  (`pushRoute`/`popRoute` in `src/lib/routes.ts`, #144): opening a tab starts a fresh history, other pages push.
  Sub-screens take `onBack={goBack}` — never a hard-coded `setRoute('overview')`. Arguments ride on the route:
  `disputes:<txId>` (report sheet preselected), `transfer:request`, `transfer:scan`, `transfer:from=<walletId>`,
  `transfer:again=<txId>=<payeeId>`, `transactions:<walletId>`, `fx-exchange:<walletId>`.
- `shared/` is consumed from `dist/` — rebuild it or service imports go stale.
- **Every service starts with `node --env-file=../../.env`, and Node exits (code 9) when that file is
  missing.** `scripts/ensure-env.js` creates it from `.env.example` before `npm run dev` and before each
  service's own `dev` script; keep it in front of any new dev script. The services' `dev` scripts also run
  `prisma db push`, so a fresh clone has its tables — Docker images do the same in their `CMD`.
- Wallet model has **no `name` column**; display names derive from `type`
  (`walletLabel()` server-side; `walletLabel(w)` from `src/lib/wallets.ts` on mobile — never read `w.name` directly, it is blank for API wallets, #139).
- Services run on Node ESM + tsx; Prisma clients are generated into `generated/prisma`.
- Mobile screens use `paddingBottom: 88` in scroll content (breathing room above the bottom nav).
- **Mobile safe areas:** Android is edge-to-edge (SDK 54); RN's `SafeAreaView` is iOS-only.
  Use `useSafeAreaInsets()` from `react-native-safe-area-context` for anything touching a
  screen edge; see docs/design-system.md → Safe areas.
- **Mobile theming:** module-level StyleSheets that use THEME colors must be wrapped in
  `themedSheet(() => StyleSheet.create({...}))`; theme changes go through
  `applyAndSetTheme` in App.tsx (mutate first, then setState) — never call
  `setTheme` with a new palette directly.
- **No inline hex in mobile screens:** use `THEME.colors` (incl. the named hues) and `tint(color)` for
  soft backgrounds; light mode needs the deep-ink variants. Theme-dependent values must be read at
  render time, never stored in a module-level constant (that freezes the dark palette).
- **No shadow on a translucent background** (`accentSoft`, `tint()`): Android draws the `elevation` shadow behind the
  view, so it shows through as a dark box. Set `elevation: 0` and `shadowOpacity: 0`, also when overriding a card style (#170).
- Alerts (`Alert.alert`) only for destructive confirmations — all other feedback via toasts.
- **Every mutation handles a non-OK response:** `else fire("Couldn't …", await errorText(res, 'Please try again.'), 'error')`.
  A bare `if (res.ok) { … }` makes the button silently do nothing (#145).
- **Only the offline demo simulates money:** on mobile that is `DEMO_MODE_ENABLED` (the website is all demo, #165).
  Every other failure is shown as a failure, and no success toast before `res.ok` (#158).
- **Web overlays go through `Sheet`** (`UI.tsx`), which renders in `<body>`: `position: fixed` inside a page is
  measured from the page (its entrance animation is a containing block), not from the window.
- **Mobile amount inputs go through `sanitizeAmountInput()`** (`src/lib/validate.ts`): Belgian/Dutch
  keypads type a decimal *comma*. A filter like `replace(/[^0-9.]/g, '')` turns "12,50" into 1250 and
  `parseFloat("12,50")` gives 12 (#130).
- **Keyboard on iOS:** iOS does not resize the window for the keyboard, and `decimal-pad` has no
  return key. A screen-level `ScrollView` holding a `TextInput` sets `automaticallyAdjustKeyboardInsets`
  and `keyboardDismissMode="on-drag"` (Transfer, FX, Analytics); inputs in `MobileSheet` are covered
  by its `KeyboardAvoidingView`.
- **Sign-ins go through `completeSignIn()` in App.tsx** (password, 2FA, biometric): it saves the
  session, records the account in the saved-accounts list and offers to link biometrics.
  One session is active at a time; switching accounts signs out first.
- Expo SDK is **54** (`apps/mobile/AGENTS.md` mentions v56 docs — installed SDK wins).
- **EAS monorepo crash:** `apps/mobile/metro.config.js` MUST stay in sync with the
  monorepo structure. Without `watchFolders` + `nodeModulesPaths` pointing to the repo
  root, hoisted native packages (expo-local-authentication, react-native-svg, …) are
  not compiled into the standalone APK → instant crash on launch. Never delete it.
- **EAS standalone builds require three configs** that Expo Go provides implicitly:
  `babel.config.js` (with `babel-preset-expo`), `metro.config.js` (monorepo roots),
  and `EXPO_USE_METRO_WORKSPACE_ROOT=1` in `eas.json` env. Missing any one → crash.
- **EAS plugins:** every native Expo package used by the mobile app MUST appear in the
  `plugins` array in `app.json` (currently: expo-local-authentication, expo-secure-store,
  expo-camera). Adding a native package without its plugin → crash on standalone build.
- **Widgets are native code:** Expo Go has none, and importing `react-native-android-widget` there throws —
  go through `src/widgets/index.ts`. A change to `app.json` → widgets, `scheme` or `targets/` needs a new build.
  `npx expo prebuild` also rewrites the `android`/`ios` scripts in `package.json`; put them back.
- **Mobile demo fallback is dev-only:** every network `catch` in `App.tsx` must check
  `DEMO_MODE_ENABLED` before simulating anything; release builds show `UNREACHABLE_MESSAGE`.
  Never fake a balance change on a failed request.
- **Plain-HTTP backend:** Android and iOS release builds block cleartext unless `app.config.js` turns
  it on (it does when the API URL is `http://`: Android cleartext, an iOS ATS exception for that host).
  Expo Go allows HTTP, so "works in Expo Go, fails in the APK/IPA" means cleartext/ATS or a wrong
  `EXPO_PUBLIC_API_URL`. (`expo config --type introspect` shows a stale base ATS dict; the real SDK 54
  template has arbitrary loads off.) Keep `DEFAULT_API_URL`
  in `app.config.js` and `src/config.ts` in sync.
- **Android launcher icon ≠ `icon.png`:** Android uses `android.adaptiveIcon`
  (foreground/monochrome PNGs + `backgroundColor`), which takes precedence over
  `icon.png`. Rebrand = regenerate the `android-icon-*.png` assets too
  (see docs/design-system.md → Logo).
