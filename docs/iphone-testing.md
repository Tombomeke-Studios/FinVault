# Testing FinVault on an iPhone (TestFlight)

TestFlight is Apple's own beta app: testers install FinVault from it like any App Store
app and get every new build automatically. **Testers need no Mac and no paid account.**
Only the person who builds the app (the owner) needs the Apple Developer Program.

- [Part 1: for testers](#part-1-for-testers): what you do on your iPhone (5 minutes)
- [Part 2: for the owner](#part-2-for-the-owner): one-time Apple setup, then build and share
- [Troubleshooting](#troubleshooting)
- [Why not Expo Go or the EAS Simulator build?](#why-not-expo-go-or-the-eas-simulator-build)

---

## Part 1: for testers

**You need:** an iPhone on iOS 15.1 or newer, and an Apple ID (the free one you use for the App Store).

1. **Accept the team invite.** You get an email from App Store Connect inviting you to
   Tombomeke Studios. Open it and accept with your Apple ID. This is what lets the owner
   add you as a tester; you never have to use App Store Connect yourself.
2. **Install TestFlight** from the App Store (it's free, made by Apple).
3. **Accept the TestFlight invite.** A second email, *"You're invited to test FinVault"*,
   arrives once the owner has added you. Tap **View in TestFlight**, or open TestFlight;
   FinVault is listed there.
4. Tap **Install**. FinVault appears on your home screen with an orange dot next to its
   name (that marks a beta).
5. **Open FinVault and tap _Allow_** when iOS asks to find devices on your local network.
   That is how the app reaches the FinVault server. (Tapped *Don't Allow*? See
   [Troubleshooting](#troubleshooting).)
6. **Sign in** with the account the owner gave you, or register a new one.

### Where the app works

The test builds talk to the FinVault server on the owner's home network
(`192.168.0.117`). The app only reaches it when:

- you are on **the owner's home Wi-Fi**, or
- you are connected to the owner's **Tailscale** network (free app; the owner sends you an
  invite; see [Part 2, step 6](#6-optional-let-testers-use-the-app-away-from-home)).

Anywhere else the app says the server is unreachable. That is expected, not a bug. Test
builds have no offline demo mode.

### Updates and feedback

- New builds show up in TestFlight with a notification. Turn on **Automatic Updates** on
  FinVault's TestFlight page to get them without tapping Install.
- **Report a problem:** take a screenshot in FinVault, tap the thumbnail, then **Share Beta
  Feedback**. Or open TestFlight → FinVault → **Send Beta Feedback**. Both reach the owner,
  with your device model and iOS version attached. Crashes are reported automatically.
- A build stops opening **90 days** after it was uploaded; by then a newer one should be
  in TestFlight.

---

## Part 2: for the owner

Everything runs in the cloud: EAS builds and signs the app on its own Macs. You need a
Windows, Linux or Mac computer with this repo, Node, and the `tombomekestudios` Expo login.

### 1. Join the Apple Developer Program (once)

1. Go to [developer.apple.com/programs/enroll](https://developer.apple.com/programs/enroll/)
   and enroll as an **Individual** with your Apple ID. Two-factor authentication must be
   on. It costs EUR 99 per year.
2. Wait for the confirmation email. It is often quick but can take up to 48 hours.

One membership covers every tester. They never pay or enroll.

### 2. Create the app in App Store Connect (once)

1. [appstoreconnect.apple.com](https://appstoreconnect.apple.com) → **Apps** → **+** →
   **New App**.
2. Platform **iOS**, name **FinVault**, primary language English, SKU `finvault`.
3. Bundle ID: `com.tombomekestudio.finvault`. If it isn't in the list yet, skip ahead to
   step 3 and come back: the first EAS build registers it.

Nothing here has to be filled in for TestFlight; the store listing only matters for a
public App Store release.

### 3. Build and upload

From the repo:

```bash
cd apps/mobile
```

```bash
npx eas-cli build --platform ios --profile production --auto-submit
```

- The first time, EAS asks you to **log in to your Apple account** and offers to create the
  distribution certificate, provisioning profile and push key. Say yes to each; EAS stores
  them, so later builds don't ask again. It asks for the app and for its home-screen widget.
- `--auto-submit` uploads the finished build to App Store Connect (the same as running
  `npx eas-cli submit -p ios --latest` afterwards). If it asks for an App Store Connect API
  key, let EAS create one.
- The build takes about 15–25 minutes, then Apple **processes** it for another 5–30. You
  get an email when it's ready.

**Before every new upload, raise `ios.buildNumber` in `apps/mobile/app.json`** (`"1"` →
`"2"` → …). App Store Connect rejects a build number it has seen before. Commit that change
with the release.

The `production` profile builds with `EXPO_PUBLIC_API_URL=http://192.168.0.117:8000`. That
is fine for internal testers (below). The export-compliance question is already answered in
`app.json` (`ITSAppUsesNonExemptEncryption: false`), so builds don't wait on it.

### 4. Add your teammates (once per person)

Internal testers are members of your App Store Connect team. Up to 100 people, and
**their builds need no review by Apple**: they can install a build as soon as it has
processed.

1. App Store Connect → **Users and Access** → **+**.
2. Enter their name and the email address of their Apple ID. Role: **Developer**
   (enough to test; they can't change the listing or see sales). Under **Apps**, you can
   limit them to FinVault only.
3. They accept the email invite (tester step 1).

### 5. Share a build

1. App Store Connect → **Apps** → **FinVault** → **TestFlight**.
2. Under **Internal Testing**, click **+** to create a group, e.g. "Team".
3. Add the teammates from step 4 to the group.
4. Add the processed build to the group, or turn on **automatic distribution** so every
   new build reaches the group without this step.

They get the "You're invited to test FinVault" email (tester step 3).

### 6. Optional: let testers use the app away from home

The build only reaches `192.168.0.117`, a home-network address. To let testers use it from
elsewhere without changing the build, put the server on **Tailscale** (free for small
teams):

1. Install Tailscale on the machine that runs the backend and log in.
2. Make it a **subnet router** for the home network:
   `sudo tailscale up --advertise-routes=192.168.0.0/24`, then approve the route in the
   Tailscale admin console.
3. Invite each tester to the tailnet. They install the Tailscale iPhone app, log in and
   switch it on; `192.168.0.117` now works from anywhere.

The lasting fix is a public HTTPS URL for the backend (see
[deployment-strategy.md §4](deployment-strategy.md#4-network-access-reachability-from-outside)
and #105); then build with that URL instead.

### External testers (only if you ever need them)

TestFlight can also invite up to 10,000 people who are *not* on your team, by email or a
public link. The first build of each version then goes through **Beta App Review**, and the
reviewer must be able to sign in and use the app. They can't reach a home-network server,
so external testing only makes sense once the backend has a public HTTPS URL. For a small
team, internal testing (step 4) is simpler and needs no review.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Server unreachable" on sign-in | Be on the owner's home Wi-Fi or Tailscale. Then check **Settings → Privacy & Security → Local Network → FinVault** is on (it is off if you tapped *Don't Allow*). |
| No TestFlight invite email | Check that you accepted the App Store Connect invite first (step 1), and spam. The owner can see your status under TestFlight → Internal Testing. |
| FinVault isn't listed in TestFlight | The owner hasn't added a build to your group yet, or the build is still processing. |
| App won't open: "This beta has expired" | The build is over 90 days old. Install the newest one in TestFlight. |
| Upload rejected: build number already used | Raise `ios.buildNumber` in `app.json` and build again. |
| Face ID doesn't offer to sign in | Link Face ID first: sign in with your password, then accept the "Link Face ID?" sheet, or turn it on later in Settings. |

---

## Why not Expo Go or the EAS Simulator build?

- **EAS `preview` profile for iOS** builds for the **iOS Simulator** (`ios.simulator: true` in
  `eas.json`). That's why EAS offers an iOS build without an Apple account: the result
  runs in Xcode's Simulator on a Mac and **cannot be installed on an iPhone**. Any build for
  a real iPhone has to be signed with Apple certificates, which only the Developer Program
  provides.
- **Expo Go** (free, App Store) can run FinVault from the owner's dev server while the App
  Store copy of Expo Go supports SDK 54, which FinVault uses. It's a quick free check, but
  it isn't the real app: push notifications and Face ID don't work in it, the owner's
  computer has to stay on running `npx expo start --tunnel`, and it breaks once Expo Go
  moves to a newer SDK. TestFlight installs the actual app.

See also [deployment-strategy.md §10](deployment-strategy.md#10-ios-iphone) for the iOS
build configuration itself.
