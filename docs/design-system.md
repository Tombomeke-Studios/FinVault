# FinVault Design System

Dark-first fintech look: emerald accent, soft-radius surfaces, spring-physics motion.

## Tokens

### Color (dark, default)
| Token | Mobile (`THEME.colors`) | Web (CSS var) | Use |
|---|---|---|---|
| Background | `#16161c` | `--bg` (oklch 0.165) | App canvas |
| Surface | `#1f1f28` | `--surface` | Cards |
| Surface 2 | `#272733` | `--surface-2` | Inputs, nested chips |
| Surface hi | `#343444` | `--surface-hi` | Progress tracks, hover |
| Line | `rgba(255,255,255,.085)` | `--line` | Hairline borders |
| Accent | `#34d399` | `--accent` (oklch h158) | Primary actions, positive |
| On-accent | `#0a0a0f` | `--on-accent` | Text on accent fills |
| Text / 2 / 3 | `#f7f7f9 / #b8b8c2 / #9494a6` | `--text/-2/-3` | Hierarchy |
| Negative | `#f87171` | `--neg` | Outflows, destructive |
| Warn | `#fbbf24` | `--warn` | Caution states |

Wallet-type accents (both apps): checking = accent, savings = violet (`#a78bfa`),
travel = sky (`#38bdf8`). Mobile: `walletColor(type)` in `UI.tsx`.

**Named hues (mobile `THEME.colors`)** — for categories, service tiles, wallet types,
status chips and toasts. Never write a hex inline in a screen; pick a token:

| Token | Dark | Light | Used for |
|---|---|---|---|
| `info` | `#60a5fa` | `#2563eb` | Info toasts, scheduled payments, transport |
| `violet` | `#a78bfa` | `#6d28d9` | Savings wallets, transfers, avatar |
| `sky` | `#38bdf8` | `#0369a1` | Travel wallets, bills, exchange |
| `orange` / `pink` / `cyan` / `green` | pastels | deep inks | Spending categories |
| `onNeg` | `#0a0a0f` | `#ffffff` | Text on a `neg` fill (notification badge) |

Soft backgrounds come from `tint(color, alpha = 0.16)` (`theme.ts`), which lightens
the wash by a quarter in light mode. Goal colours stored as an HSL hue go through
`catColor(hue)` → `hueColor()`: 65 % lightness on dark, 36 % on light. All hues are
tested at ≥ 4.5:1 on the card surface in both modes. Colours that depend on the
theme must be read at render time — a module-level `const X = { color: THEME.colors.pos }`
freezes the dark palette (the toast icons did this until it was fixed).

### Logo
- **Web:** `FVLogo` (`components/Shell.tsx`) — inline SVG lockup: gradient brand mark
  (`#19f5c3 → #00bfa0`, two skewed bars) + wordmark in `currentColor`, so it adapts to
  every mode/accent. Pass `mono` on accent or gradient surfaces (e.g. the auth brand
  panel) to render the mark in `currentColor` too.
- Never reintroduce raster lockups with a baked-in text color — the old
  `logo-lockup.png` had a white wordmark that disappeared on light themes.
- `public/favicon.png` is the mark-only raster for the browser tab.
- **Mobile app icon** (`apps/mobile/assets/`): `icon.png` (2000×2000, teal F on navy
  `#062437`, iOS + fallback) plus Android adaptive-icon layers derived from it:
  `android-icon-foreground.png` (full-bleed F on opaque navy, 1024×1024) and
  `android-icon-monochrome.png` (white silhouette for Android 13+ themed icons);
  the background layer is the solid `adaptiveIcon.backgroundColor: "#062437"` in
  `app.json`. **Android launchers use the adaptive icon, not `icon.png`** — when the
  brand mark changes, regenerate all three together or the launcher keeps the old art.

- **Mobile light palette:** text `#23222c / #4b4a55 / #696873`, pos `#0a7a53`, neg `#bb3636`,
  warn `#8a5d00`; light accents are deep inks (emerald `#087f59`, azure `#0271ad`, …) so white
  on-accent text reaches 4.5:1. `theme.test.ts` checks every mode × accent against WCAG AA
  (`contrastRatio()` in `theme.ts`): on-accent on accent, text/text2/text3 on bg/surface/surface2,
  pos/neg/warn on surface. Retune a colour and the test tells you if it broke contrast.

- Web colors are **OKLCH** and derive accent variants from `--accent-h/c/l`.

### Mobile theming engine
- **`src/theme.ts`** exports a mutable `THEME` singleton (original shape, ~500 call
  sites untouched). `setAppTheme({ mode, accent })` swaps the dark/light palette and
  one of six accents (same hues as web), flips `THEME.statusBarStyle`, and bumps a
  version counter.
- Module-level StyleSheets that reference THEME colors **must** be wrapped:
  `const styles = themedSheet(() => StyleSheet.create({...}))` — plain
  `StyleSheet.create` freezes colors at import time.
- App.tsx calls `setAppTheme` *before* `setTheme` state updates (next render sees new
  colors) and remounts the subtree via a mode+accent key. Choice persists through
  `persistThemeConfig`/`loadPersistedThemeConfig` (expo-secure-store, lazy import).
- Settings: presets (web parity, 7) + Appearance card (mode toggle, accent dots).
- The engine module has no react-native imports — palette logic is vitest-tested
  (`src/theme.test.ts`).

### Web theming engine
- **`src/theme.ts`** owns the JS side: `ThemeConfig` (mode/accent/font/radius/density/card),
  `ACCENTS` (6), `FONTS` (4), `PRESETS` (7: Vault, Daylight, Aurora, Carbon, Sand,
  Midnight, Mint), `applyTheme()` and `loadTheme()/saveTheme()` (localStorage `fv_theme`,
  validated on read; runtime switches get a 350ms color cross-fade via `.theme-anim`).
- **`src/index.css`** owns the tokens, organized in 7 layers with a token-contract
  header: primitives → mode palettes → style axes → base → components → motion →
  accessibility. JS only writes `--accent-h/c/l`, `--on-accent`, fonts, and the
  `data-*` attributes — every other token is derived in CSS.
- **Light-mode contrast rules:** accent *fill* lightness is clamped to 0.66;
  accent-as-*text* must use `--accent-ink` (darker per mode), never raw `--accent`.
  Category hues read `--cat-l` / `--cat-soft-a` so charts/icons stay readable in light.

### Typography
- Web: **Space Grotesk** (display + numerals, `.display`/`.num` with tabular figures),
  **Hanken Grotesque** (body). Alternate presets: Bricolage Grotesque, Instrument
  Serif, JetBrains Mono.
- Mobile: system font; monospace (`Menlo`/`monospace`) for stat numerals.
- Mobile type scale `THEME.type` — spread it and add a colour
  (`{ ...THEME.type.title, color: THEME.colors.text }`):

  | Token | Size / weight | Use |
  |---|---|---|
  | `title` | 24 / 700, −0.5 tracking | Screen titles (all screens, via `ScreenHeader` on sub-screens) |
  | `section` | 18 / 700 | Section headings inside a screen |
  | `cardTitle` | 15 / 700 | Card and row titles |
  | `body` | 14 / 400 | Body copy |
  | `caption` | 13 / 400 | Screen subtitles, secondary lines |
  | `overline` | 12 / 700, uppercase, 1 tracking | Group labels |
- Numbers in data contexts always use tabular figures to avoid layout shift.

### Text that can grow (mobile)
- Names, descriptions and payees in list rows: `numberOfLines` (1 for names/IBANs,
  2 for descriptions) with the text column `flex: 1` and a 12 px gap before the amount
  or trailing control, so long text never pushes an amount or a `Switch` off the card.
- Large balances (account cards, account hero): `numberOfLines={1} adjustsFontSizeToFit
  minimumFontScale={0.6}` so a seven-figure balance shrinks instead of clipping.
- Amount columns use `fontVariant: ['tabular-nums']`.
- Carousels with `snapToInterval`: the card width must be the same constant the interval
  uses (`ACCOUNT_CARD_W` on Overview), or each swipe drifts.

### Radius & spacing
- Mobile `THEME.radius`: xs 4 · sm 8 · regular 12 · lg 16 · xl 22 · pill 999.
- 4/8-pt spacing rhythm; screens use 16px padding, 88px bottom padding to clear nav.

## Motion

One rhythm everywhere — spring physics, enter slower than exit, reduced-motion aware.

| Pattern | Mobile | Web |
|---|---|---|
| Press feedback | `PressableScale` (spring to 0.91–0.95) | `.btn:active`, `.qaction:active` scale |
| Row & button press | `Tappable` (`Motion.tsx`): drop-in `TouchableOpacity` replacement used by every screen and sheet. Same props and single-view layout; while pressed it eases down by ~10 px whatever its size (`lib/motion.ts` `pressScaleFor`, clamped 0.94–0.985) and dims to `activeOpacity` (default 0.85), then springs back with a little overshoot. Don't add new `TouchableOpacity`s | `.btn:active` |
| Entrance | `FadeSlideIn` (springs, 40–80ms stagger steps) | `.rise`/`.rise-d1…d6`, `.page-enter` |
| List entrance | `StaggerIn` / `StaggerChildren` + `useListEntrance(ready)`: rows rise 10 px and fade in, 220 ms each, 35 ms apart, capped after 8 rows (`lib/motion.ts` `entranceDelay`). The clock starts when the list first has content (so a list that loads late still gets it); rows that mount more than 450 ms later — scrolling a virtualised list, changing a filter — appear at rest. Used by Activity rows, Savings goals, Notifications and the Settings sections | `.stagger` |
| Progress | `AnimatedProgressBar` (spring translateX, starting once the track is measured so it is seen filling from empty) | CSS `transition: width .6s ease` |
| Goal reached | `CelebratePop`: when a savings goal goes from unfinished to done (`lib/goals.ts` `reachesGoal`, the same rounding as the card's "Done"), its card swells to 1.045 and springs back, 260 ms after the funding sheet starts closing; "Done" pops in (`ScaleIn`); the "Goal reached" success toast replaces "Savings updated" and brings the haptic | — |
| Sheets/modals | `MobileSheet`: near-critically-damped spring slide-up (tension 100, friction 19: quick, no bounce past its edge), accelerating 200 ms exit, fading scrim, drag-to-dismiss. While any sheet is open the app behind recedes to 0.94 and drops 8 px (`useSheetDepth` + `SheetDepthView` around the main content in `App.tsx`; one shared, counted value, still under reduced motion) | `fvSheetUp` keyframes |
| Screen change | `ScreenStack` (#153): the tabs stay mounted (scroll and filters survive) and glide left/right like a pager; every other page slides over the page below, which shifts a third and dims. On iOS a drag from the left edge follows the finger back. Pages below the top one are frozen, not re-rendered. Which move to make: `lib/routes.ts` `planTransition`. Entrances (`FadeSlideIn`, `StaggerIn`) skip themselves when they mount with a sliding page, so nothing moves twice | `.page-enter` |
| Balance chart | `BalanceChart` (`Charts.tsx`): the line draws itself in, and a finger on it scrubs through the days with a tick per day (#154). `Ring` and `Donut` sweep in, `CashflowBars` grow from the baseline and show a month's figures when tapped | — |
| Tab bar | One `accentSoft` pill springs between tabs; the newly active icon springs from 0.78 (`TabIcon`) | — |
| First load | `OverviewSkeleton`: `Shimmer` shapes in the real layout until the first wallet fetch settles, so the screen never shows €0 first | `.shimmer` |
| Card stack | `CardStackItem` (`ScreenCards.tsx`): the selected card eases up 4 px to full size on a slightly underdamped spring; the others recede to 0.94 and 50 % opacity; every card gives to 0.97 under the finger before the selection moves. `FlipCard` inside keeps its own transform | — |
| Card details | `FlipCard` (`BankCard.tsx`): tap the selected card and it turns over in 3D (rotateY with perspective, slight lift mid-turn, heavy haptic) to `BankCardBack` (number, expiry, CVV); turns back after 20 s, on switching card or leaving; crossfade under reduced motion (#127) | — |
| Activity list | `SectionList` grouped by day (`lib/dayGroups.ts`: Today / Yesterday / "Mon 30 Nov"), sticky headers with the day's net total when it is all one currency, pull to refresh; rows have 16 px side margins and 8 px gaps (#129) | — |
| Privacy mode | Eye button next to "Total balance" hides every amount (`money()` → `€ ••••`, fixed length; `lib/privacy.ts` `maskAmount`, flag in `src/privacy.ts`, saved in SecureStore). The tree remounts via the root key so memoised lists update too; screen readers hear "Amount hidden" (#129) | — |
| Sending | Saved payees are contact bubbles (initials avatar, first name, accent ring + `select` haptic on the picked one); quick-amount chips €10/€20/€50/€100 under the amount field (#129) | — |
| List row actions | `SwipeRow` (`Motion.tsx`): swipe a transaction left to reveal Details / Report; rubber-bands past the ends, ticks when it passes the open point, springs open or shut; one row open at a time, closes on scroll; same actions as accessibility actions (#127) | — |
| Confirm a send | `HoldToConfirm` (`Motion.tsx`, #141): the review sheet's send button fills left→right over 900 ms while held (tap haptic on press, success haptic when full) and fires once; letting go early springs it back. With a screen reader on, a double-tap confirms. The sheet above it shows the payee name check (`lib/payee.ts` `payeeVerdict`: green match, amber close match with a "Use …" correction, red no match, grey not checked) | — |
| Money moved | `SuccessOverlay`: ring bursts out, check springs in, amount counts up, details rise, then Done. After Send, a top-up and a transfer between own accounts (#127); opened ~320 ms after a sheet closes, because iOS drops a modal opened while another is dismissing | — |
| Balance | `RollingNumber` (via `BalanceDisplay`): odometer digits, each a 0–9 column springing to its value right-to-left with a 28 ms stagger; separators and currency stay still (`lib/odometer.ts`) (#127) | — |
| Feedback | `Toast.tsx` — drops 24 px and grows from 0.96 on a soft spring, auto-dismiss 3.5 s. Swipe up to dismiss: follows the finger up, rubber-bands down, flies off past 28 px or on a quick flick (`lib/motion.ts` `shouldDismissToast`), otherwise springs back; the timer pauses while it is held | `Toast` in `UI.tsx` |
| Launch | `LaunchSplash` (`Moments.tsx`, #162): the logo breathes while the session is restored, dips, then flies at you and fades onto the app. Mounted once in `App.tsx`, outside the keyed tree | — |
| Scrolling Home | The balance sinks, shrinks and fades as it scrolls away, and swells when pulled down (`ScreenOverview.tsx` `hero`, #162). The round buttons pop in one by one, once per launch | — |
| Money arrives | `useArrivals` + `ArriveRow`: a payment that was not in the list before drops in and glows for about a second, together with the rolling balance and the chart (#162) | — |
| Freeze a card | `Frost` (`BankCard.tsx`): ice spreads from the corner, snowflakes turn into place, the badge pops; thawing runs it back (#162) | `.frost` (clip-path circle) |
| Pick a card | `Shine` (`BankCard.tsx`): a band of light crosses it (#162) | — |
| New notification | `RingBell`: the bell swings and the badge pops when there is more unread than before (#162) | `.ring` |
| Refused sign-in | `Shake`: the message shakes once (#162) | `.shake` |
| Segmented control | `SlidingPill`: the highlight glides to the chosen segment: Send/Request and the chart range (#162) | — |
| Reduced motion | `useReducedMotion()` (AccessibilityInfo) skips all of the above | `prefers-reduced-motion` kill-switch in `index.css` |

Rules of thumb: micro-interactions 150–300 ms; animate transform/opacity only;
1–2 animated elements per view; exits ≈60% of enter duration.

### Haptics (mobile, #125)

`src/haptics.ts` is the only place that calls `expo-haptics`. Motion is felt as well as seen:

| Moment | Haptic | Where it is wired |
|---|---|---|
| Any press | `tap` (light impact) | `PressableScale` on touch-down; `Tappable` when the press lands, so starting a scroll on a row never buzzes (`haptics={false}` opts out of either, e.g. when `onPress` already fires `select`) |
| A choice changes | `select` | Bottom tabs, plan picker, every `Switch` |
| Outcome | `success` / `warning` / `error` | `fire()` in `Toast.tsx`, by toast type (`info` stays silent) |

Because outcomes go through toasts, a new feature gets the right haptic simply by
firing the right toast type. Don't call `expo-haptics` directly from screens.

### Web motion vocabulary (`index.css` §6)
| Class | Use for |
|---|---|
| `.rise` + `.rise-d1…d6` | Single-element entrance with manual stagger delays |
| `.stagger` | Auto-staggered entrance of a list's children (55ms steps) |
| `.page-enter` | Route/screen change |
| `.slide-down` | Dropdowns, popovers anchored to the top (notifications) |
| `.slide-right` / `.slide-left` | Directional screen transitions (compact shell) |
| `.scale-in` / `.bounce-in` / `.blur-in` | Modals, confirmations, hero reveals |
| `.shake` | Inline error feedback (auth error banner) |
| `.shimmer` | Loading skeletons |
| `.num-flash` | Balance/number updates |
| `.card-lift` | Hoverable cards |
| `.float` / `.glow-pulse` / `.gradient-animate` | Marketing/hero accents — use sparingly |

The runtime theme switch cross-fades colors (`html.theme-anim`); the
`prefers-reduced-motion` kill-switch in §7 neutralizes all of the above.

## Components (mobile)

- **Icon** (`Icon.tsx`) — semantic name → Feather glyph; `MCI_MAPPING` for gaps
  (`flame`, `faceId`). *Never* use emoji/unicode glyphs as icons.
- **Motion** (`Motion.tsx`) — `PressableScale`, `FadeSlideIn`, `AnimatedProgressBar`.
- **Toast** (`Toast.tsx`) — `useToasts()` + `<ToastHost/>`; `fire(title, body, type)`
  with type ∈ success/info/warn/error. Alerts only for destructive confirmations.
- **MobileSheet** (`MobileExtras.tsx`) — bottom sheet with drag handle; content is
  keyboard-aware and scrollable. Variants: card detail (auto-hides sensitive data on
  close), limits, plan upgrade, top-up, goal sheets.
- **BankCard** — scheme map (`metal/cyan/violet/gold/accent`); exported as
  `CARD_SCHEMES` for pickers.
- **ScreenHeader** (`UI.tsx`) — the header of every pushed screen: round 40 dp back
  button (surface + hairline, `hitSlop` 4 → 48 dp target, "Go back"), one-line title
  (`THEME.type.title`, `header` role), optional subtitle and a `right` slot. Use
  **HeaderAction** (round accent button with icon + label) for the primary action.
  Every screen that is not a tab must pass `onBack` — Budgets and Scheduled Payments
  had none, so on iOS the only way out was the tab bar.
- **EmptyState** (`UI.tsx`) — every empty list: accent icon in a 56 dp `accentSoft`
  circle, a short title (`cardTitle`), one friendly line in `text2` and, where the user
  can fix it, an accent pill action (≥ 44 dp). Framed as a card by default;
  `framed={false}` inside an existing card or list. Never ship a bare "No X" line.
- **ListStatus** (`UI.tsx`, #145) — what a list shows before it is known: three shimmer
  rows while loading, an EmptyState-styled "Couldn't load this" with **Retry** on error.
  Show it while the list is empty and `status !== 'ready'`, so the empty state only ever
  means "you really have none".
- **UI.tsx** — `money()` (nl-NL; `{ whole: true }` for round amounts — never string-strip),
  `CategoryIcon`, `walletIcon`/`walletColor`, `Delta`. A minus sign goes in front of the
  currency (`−€ 5,00`), so it lines up with `+€ 5,00`.
- **Charts.tsx** — `BalanceChart`, `Ring`, `Donut`, `CashflowBars`. In/out is accent plus a
  neutral, not green/red; values and labels stay in text colours, a dot carries the hue.
- **TxRow** (`TxRow.tsx`) — one transaction in a list. `txCategory`, `txTitle` and `txAmount`
  decide its icon, name and amount everywhere, so lists never disagree. Seen from a
  currency pocket, an exchange shows what arrived.
- **SearchOverlay** — the search pill in the top bar: screens, people, accounts and payments
  in one list (`lib/search.ts`; screens come from `lib/destinations.ts`).

### Finding a screen (mobile, #153)

Five tabs: Home, Cards, Send, Activity, Hub. The Hub lists every other screen, grouped, from
`lib/destinations.ts`; the same list feeds search. **A new screen gets an entry there**, and
is then one tap from the Hub and findable by name. Settings lives behind the avatar,
notifications behind the bell.

### Home-screen widgets (#160, #161, #172–#174)

| Widget | Android | iPhone |
|---|---|---|
| Balance | Resizable. Small: total only. From 230 × 160 dp: shortcuts too. Taller: up to 4 payments | Small (total), medium (+ shortcuts), large (+ 4 payments) |
| Quick actions | One row: Send, Request, Scan, Top up; labels from 78 dp high | – |
| Scan to pay | – | Round lock-screen button |
| Balance trend | Total, 30-day line and the change | Small, medium |
| Spending | This month next to the last six; wide and tall: top categories | Small, medium, lock screen |
| Goals | One ring when small, up to three when wide; unfinished goals closest to done first | Small, medium, round lock-screen gauge (first goal) |
| Budgets | Bar and what is left, tightest first; `warn` from the alert threshold, `neg` when over | Small, medium, large |
| Coming up | Requests to pay, then planned and recurring payments of the next month ("Around …" = expected from the history) | Medium, large, lock screen (first item) |
| Get paid | The customer's SEPA QR (first euro account), black on white in every theme | Small, medium |

- One snapshot feeds them all: `buildSnapshot` in `src/lib/widget.ts`. The app writes it when a
  balance, payment, privacy mode or the theme changes; the widgets follow the app's mode and accent.
  They do not fetch, so they show the time of the last update, and dates are written out (never "tomorrow").
- Each opens its own screen; without data they say what to do ("No goals yet. Tap to start one").
- Android widgets are drawn from JS with the primitives of `react-native-android-widget`: no hooks, no
  React Native views, plain hex colours. The picker images are `assets/widget-*.png`.
- The iPhone widget is SwiftUI: `targets/widget/FinVaultWidget.swift`. A snapshot field changes in both places.
- Android widgets cannot animate: the system shows them as still pictures. On iPhone the balance rolls to its
  new value (`contentTransition(.numericText())`).
- Settings → *Home-screen widgets* opens the gallery (`WidgetGallery.tsx`): on Android every tap opens the system's
  own dialog and the gallery stays open for the next one; on iPhone it shows the kinds and how to add them.
- A new kind goes in five places: `app.json`, `ANDROID_WIDGETS` in `src/widgets/index.ts`, `AndroidWidgets.tsx`,
  the Swift file and the gallery.
- Expo Go and the web have no widgets.

### Finding a screen (web, #157)

⌘K / Ctrl K, `/` or the search field opens the command palette (`CommandPalette.tsx`): screens, saved
payees, accounts and payments, with arrow keys and Enter. On narrow screens the search button in the top
bar opens it, which is also the way to the screens the bottom bar has no room for. A new screen needs an
entry in `DESTINATIONS` (`src/lib/search.ts`).

Links can carry what to open: `transfer?to=<payeeId>`, `transfer?from=<walletId>`, `transfer?request=1`,
`transactions?walletId=<id>`, `transactions?tx=<id>`.

**Claims:** landing, sign-in and footer copy states only what the demo does. No invented customers, ratings,
licences or certificates.

## SEPA QR codes (EPC069-12)

Both apps can generate SEPA Credit Transfer QR codes in the EPC069-12 format
(the standard used by Payconiq-class payment apps).

- **Mobile** (`src/lib/epc.ts` + `react-native-qrcode-svg`): the Request tab shows a
  live QR that encodes the user's IBAN, name, and optionally the amount/description.
  The Send tab has a scan-to-pay sheet (`QrScanSheet.tsx`) that reads EPC QRs via
  the camera and prefills the transfer form.
- **Web demo** (`src/lib/epc.ts` + `qrcode.react`): the demo's Request tab renders the same
  live QR for the made-up customer.

The EPC builder and parser are unit-tested on both apps (7 tests each).

## Website (marketing site + demo, #165)

`apps/web-dashboard` is FinVault's public face, not a second banking app.

- **Sections** (`screens/ScreenLanding.tsx`, top to bottom): sticky nav → hero with the live
  demo phone beside it (≥ 980 px wide; narrower screens get a *Try the demo* button to
  `/demo`) → features → safety → three steps → download cards → FAQ → footer.
- **Copy must be true of the shipped app.** No certifications, licences, user counts,
  ratings or "insured" claims. The footer says FinVault is in beta and not a licensed bank.
  A new feature card names something the mobile app really does.
  Plan perks come from `perkLines()` (`shared/src/plans.ts`), the rules the wallet service
  enforces; never write perk copy by hand on the plan sheets or the landing page FAQ (#169).
- **Demo** (`src/demo/`): `DemoApp` runs the app's screens (Shell phone layout, always
  `compact`) on `demoData.ts`: a fictional customer, valid IBANs and Luhn card numbers,
  six months of transactions dated relative to today. State lives in React only; reloads
  and *Restart the demo* in Settings start over. `DemoFrame` scales it into the
  `IOSDevice` mockup, or fills the screen (`bare`) on a phone at `/demo`. Every demo
  action fires a toast; anything the demo can't do says what the app does instead.
- Download buttons show only when `VITE_ANDROID_APK_URL` / `VITE_IPHONE_BETA_URL` are set
  at build time (README → Website download links).

## Accessibility checklist

- Touch targets ≥48 dp (hitSlop where the visual is smaller; the 40 dp `ScreenHeader` back
  button uses 4, small trash/clear icons 14).
- Every icon-only control has `accessibilityLabel`; selectable items expose
  `accessibilityState`; filters/tabs use the `tab` role.
- Disabled states: 0.5 opacity + `accessibilityState.disabled`.
- Progress bars expose `accessibilityValue`; toasts use polite live regions.
- Text contrast ≥ 4.5:1 (WCAG AA) in both modes and with every accent — enforced for the
  palette by `theme.test.ts`. Small text (≤ 12 px) may use `text3`; never a lighter ad-hoc grey.
- Color is never the only signal (badges pair icon/text with color).
- Back arrows are `accessibilityLabel="Go back"`; icon/colour pickers use the `radio`
  role with `accessibilityState.selected`.

## Safe areas (mobile)

Android draws edge-to-edge since Expo SDK 54, so the status bar and the system
navigation bar (gesture pill or 3-button bar) sit *on top of* the app. React Native's
own `SafeAreaView` only works on iOS. Use `react-native-safe-area-context`:

- `App` wraps everything in `SafeAreaProvider`; the root view pads `insets.top`.
- `Shell`'s bottom nav pads `insets.bottom` (height = 64 + inset).
- `MobileSheet` pads `max(insets.bottom, 12) + 16`, so a sheet's last button clears the
  navigation bar.
- New full-screen surfaces (modals, overlays) must read `useSafeAreaInsets()` too.

The bottom nav is a normal flex child, not absolutely positioned, so screen content is
never underneath it. Send is a filled tab inside the bar, labelled like the others.
