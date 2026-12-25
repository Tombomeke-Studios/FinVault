# FinVault Security

> Last updated: 2026-06-21 · v2.0.0

Security posture of the platform and the reasoning behind each layer.

---

## Authentication Flow

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client App
    participant G as Gateway
    participant A as Account Service
    participant DB as Database

    U->>C: Enter email + password
    C->>G: POST /api/auth/login
    G->>A: proxy
    A->>DB: Find user by email
    A->>A: bcrypt.compare (cost 12)
    alt Invalid credentials
        A->>DB: Log audit event
        A-->>C: 401 "Invalid email or password"
    else Valid
        A->>A: Issue JWT access (1h) + refresh (7d)
        A->>DB: Store sha256(refreshToken)
        A->>DB: Log "login successful"
        A-->>C: 200 + { accessToken, refreshToken }
    end

    Note over C: Access token in memory<br/>Refresh token in SecureStore (mobile)
```

---

## Token Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Active: Login / Refresh
    Active --> Expired: 1h (access) / 7d (refresh)
    Active --> Revoked: Logout / Password change
    Active --> Revoked: Replay detected
    Expired --> [*]
    Revoked --> [*]

    note right of Revoked
        Replay detection: if a rotated
        refresh token is reused, ALL
        user sessions are revoked
        (theft signal)
    end note
```

| Mechanism | Detail |
|---|---|
| **Password hashing** | bcrypt, cost factor **12** |
| **Password policy** | ≥ 8 chars, upper + lower + digit (Zod `RegisterSchema`) |
| **Access token** | JWT, **1 hour**, signed with `JWT_SECRET` |
| **Refresh token** | JWT, **7 days**, stored **sha256-hashed** in `RefreshToken` table |
| **Rotation** | `/auth/refresh` revokes the used token and issues a new pair |
| **Replay detection** | Replaying a rotated token revokes **all** of that user's sessions |
| **Revocation** | `/auth/logout` marks the refresh token as revoked (idempotent, audited) |
| **Password change** | `/users/change-password` revokes all sessions, issues fresh pair |
| **Session management** | `/users/sessions` lists active tokens; `DELETE /:id` revokes one |

---

## Account Protection

```mermaid
graph TD
    LOGIN["Login Attempt"] --> RL{"Rate Limit<br/>5 / 15min / IP"}
    RL -->|Exceeded| BLOCK["429 Too Many Requests"]
    RL -->|OK| VALIDATE{"Credentials<br/>Valid?"}
    VALIDATE -->|No| COUNT{"Failed count<br/>for email"}
    COUNT -->|"< 10"| FAIL["401 + audit log"]
    COUNT -->|"≥ 10"| FREEZE["Account FROZEN<br/>+ event published"]
    VALIDATE -->|Yes| SUCCESS["200 + token pair"]

    style FREEZE fill:#fb7185,color:#fff
    style SUCCESS fill:#34d399,color:#000
    style BLOCK fill:#fbbf24,color:#000
```

| Protection | Config |
|---|---|
| Login rate limit | 5 attempts / 15 min / IP |
| Registration rate limit | 3 accounts / hour / IP |
| Gateway rate limit | 500 requests / min / IP (Redis or in-memory) |
| Account lockout | 10 failed logins → account frozen + `account.frozen` event |
| Error hygiene | Generic "Invalid email or password" — no account-existence or attempt-count leak |
| Payee name check (#141) | `GET /transactions/payee-check` follows the EU Verification of Payee rule: a match says only "match", a close match shows the holder's name, no match shows nothing. It does tell a signed-in customer whether an email/IBAN is a FinVault account (so does a transfer attempt), so it is limited to 30 checks / 10 min per user, in memory per wallet-service instance |

---

## Client Storage

| Platform | Access Token | Refresh Token | Theme Prefs |
|---|---|---|---|
| **Mobile** | In memory (`useState`) | iOS Keychain / Android Keystore (`expo-secure-store`) | SecureStore |
| **Web** | — | — | `localStorage` (`fv_theme`) |

The website holds no sessions (#165): it is a marketing page with a demo that runs on
built-in data in the browser, never signs in and never calls `/api`. Its origin does not
need to be in the gateway's `CORS_ORIGINS`.

**Mobile refresh on 401 (#138).** Every signed-in request goes through `authFetch`
(`apps/mobile/src/api.ts` over `src/lib/authFetch.ts`). A 401 on a request that carried a
bearer token triggers one refresh — shared by all requests failing at the same moment — and
one retry with the new token, which App.tsx then uses everywhere (the WebSocket reconnects
with it). A refresh the server refuses signs the customer out with a message; offline keeps
the session. Before this, only the launch-time profile fetch refreshed, so after an hour every
request returned 401 and the app froze with stale balances.

### Home-screen widgets (#160, #161, #172, #173)

- A widget holds a snapshot of display text: totals, up to four payments, goals, budgets, coming payments and a
  time. No token, and it makes no requests.
- The snapshot also holds the customer's name and IBAN, for the *Get paid* QR code. They are only drawn by that
  widget, which the customer adds themselves; the gallery says that anyone who sees the screen can read them.
  Privacy mode hides amounts, not this code.
- With amounts hidden, the lines, bars and percentages stay visible, as they do in the app.
- Android keeps it in SecureStore; iOS in the App Group `group.com.tombomekestudio.finvault`, which only
  FinVault and its widget can read (not encrypted by the app itself).
- Privacy mode masks the amounts before they are saved. On a locked iPhone the figures are redacted.
- Every sign-out, account switch and refused session replaces it with an empty one. A session that is
  revoked elsewhere is only noticed the next time the app opens; until then the old figures stay.
- `finvault://open/<name>` links open one of a fixed list of screens (`linkRoute`), only once signed in. They
  cannot carry an amount or a recipient, because any app can open such a link.

### Mobile biometrics and saved accounts (#121)

```mermaid
graph LR
    LINK["Signed in with password"] --> OFFER["Link fingerprint / Face ID?"]
    OFFER -->|Scan to link| ENROLL["POST /auth/biometric/enroll"]
    ENROLL --> STORE["Keystore write with requireAuthentication<br/>(Android: OS prompt here)"]
    PICK["Sign-in screen: tap saved account"] --> PROMPT["OS biometric prompt"]
    PROMPT -->|keystore releases secret| LOGIN["POST /auth/biometric/login"]
    LOGIN --> HOME["Home"]
    style PROMPT fill:#34d399,color:#000
```

- **Per account, per phone.** `src/accounts.ts` keeps the saved-accounts list
  (`finvault.accounts`: name, email, whether biometrics are linked; no secrets) and one
  device credential per account (`finvault.bio.<email>`), stored with
  `requireAuthentication`: the keystore key needs the OS biometric prompt for every
  read (and, on Android, for the write, which is the "scan to link" moment).
  Android invalidates the key when a new fingerprint is added; the app then unlinks the
  account and asks for the password.
- **Fallback:** where hardware binding is unavailable (Expo Go on iOS, devices
  without strong biometrics) the secret is only keystore-encrypted and the app shows the
  OS prompt itself before reading it. `hardwareBindingAvailable()` decides.
- **Device PIN is not accepted** as a biometric (`disableDeviceFallback`).
- **Launch:** a stored session for an account with biometrics linked is unlocked only
  after the OS prompt; otherwise the app opens on the account list.
- **Switching** signs out of the current account (refresh token revoked) and into the
  other: with its biometrics when linked, otherwise the password form opens with its
  email filled in. Signing out keeps the account (and its link) in the list; "Remove
  from this phone" deletes the local credential. The server entry stays until the
  password changes or the phone is unlinked in **Security Center → Biometric sign-in**,
  which lists every linked phone (name, linked, last used) and marks this one (#124).
- A password change unlinks every phone on the server, and the app clears its own
  local credential to match.
- Unlinking in Settings deletes the server device and the local credential; cancelling
  the link scan withdraws the credential the server just issued.

### Biometric device binding (server, #120)

Neither the server nor the app ever sees a fingerprint or a face: Android and iOS
keep the biometric templates and only report "the enrolled owner passed". What can be
bound is the **phone**:

1. Signed in with a password, the user enables biometrics. `POST /auth/biometric/enroll`
   (access token) issues a random 256-bit device secret, once, and stores only its
   SHA-256 in `BiometricDevice`.
2. The app keeps `{deviceId, secret}` in the hardware keystore, unlockable only through
   the OS biometric prompt.
3. Signing in: biometric prompt → keystore releases the secret →
   `POST /auth/biometric/login {deviceId, secret}` → a normal token pair.

- Wrong secret and unknown device get the same 401 (no enumeration); 10 attempts per IP
  per 15 min; frozen accounts are refused; every enrollment, sign-in and removal is audit-logged.
- The device acts as the second factor, so TOTP is not asked again on biometric sign-in.
- `GET /users/biometric-devices` lists enrolled phones (never the hash);
  `DELETE /users/biometric-devices/:id` revokes one (own devices only).
- Changing the password deletes every enrolled device; phones re-enroll after the next
  password sign-in.

---

## Known Gaps

| Gap | Risk | Mitigation |
|---|---|---|
| No TOTP 2FA | Account takeover with stolen password | Planned (#30); biometrics cover mobile |
| Card PAN/CVV in plaintext | N/A for demo data | Never store real card data this way (PCI scope) |
| Account freeze has no self-unfreeze | UX friction | By design — support-only unfreeze |
| Session refresh token not biometric-locked | The active session's refresh token is keystore-encrypted but readable without a prompt (the app-level prompt gates it on launch) | Biometric *sign-in* credentials are hardware-bound (#121); locking the session token too would prompt on every refresh |
