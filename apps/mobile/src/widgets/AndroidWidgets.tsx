// The Android home-screen widgets (#160, #172, #173), drawn from the snapshot. These are
// not React Native views: only the library's own primitives work here, without
// hooks, and colours must be plain hex.
import React from 'react';
import QRCode from 'qrcode';
import { plot, smoothPath } from '../lib/chart';
import { widgetUrl, type WidgetLink, type WidgetSnapshot } from '../lib/widget';

type Lib = typeof import('react-native-android-widget');
type Hex = `#${string}`;
interface Props { lib: Lib; snapshot: WidgetSnapshot; width: number; height: number }

const PATHS = {
  send: '<path d="M22 2 11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
  request: '<path d="M17 7 7 17"/><path d="M17 17H7V7"/>',
  scan: '<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10"/>',
  topup: '<path d="M12 5v14M5 12h14"/>',
};
type ActionName = keyof typeof PATHS;
const LABELS: Record<ActionName, string> = { send: 'Send', request: 'Request', scan: 'Scan', topup: 'Top up' };

const open = (name: WidgetLink) => ({ clickAction: 'OPEN_URI' as const, clickActionData: { uri: widgetUrl(name) } });

function Action({ lib, name, snapshot, primary, labelled }: { lib: Lib; name: ActionName; snapshot: WidgetSnapshot; primary?: boolean; labelled: boolean }) {
  const { FlexWidget, TextWidget, SvgWidget } = lib;
  const c = snapshot.colors;
  const ink = primary ? c.onAccent : c.text;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return (
    <FlexWidget {...open(name)} accessibilityLabel={LABELS[name]} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <FlexWidget style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: (primary ? c.accent : c.surface) as Hex, alignItems: 'center', justifyContent: 'center' }}>
        <SvgWidget svg={svg} style={{ width: 21, height: 21 }} />
      </FlexWidget>
      {labelled ? <TextWidget text={LABELS[name]} maxLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text as Hex, marginTop: 5 }} /> : null}
    </FlexWidget>
  );
}

/** Total balance; with more room also the shortcuts, then the latest payments. */
export function BalanceWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, TextWidget } = lib;
  const c = snapshot.colors;
  const wide = width >= 230;
  const actions = wide && height >= 160;
  const room = snapshot.signedIn ? Math.min(snapshot.payments.length, Math.floor((height - (actions ? 176 : 92)) / 30)) : 0;
  const rows = wide ? snapshot.payments.slice(0, Math.max(0, room)) : [];
  return (
    <FlexWidget {...open('home')} accessibilityLabel={snapshot.signedIn ? `FinVault, total balance ${snapshot.balance}` : 'FinVault, sign in to see your balance'}
      style={{ width: 'match_parent', height: 'match_parent', backgroundColor: c.bg as Hex, borderRadius: 24, padding: 16, justifyContent: 'space-between' }}>
      <FlexWidget style={{ width: 'match_parent' }}>
        <TextWidget text={snapshot.signedIn ? 'Total balance' : 'FinVault'} maxLines={1} style={{ fontSize: 13, fontWeight: '600', color: c.text2 as Hex }} />
        <TextWidget text={snapshot.signedIn ? snapshot.balance : 'Sign in'} maxLines={1} truncate="END"
          style={{ fontSize: wide ? 30 : 21, fontWeight: '800', color: c.text as Hex }} />
        {height >= 92 ? <TextWidget text={snapshot.signedIn ? snapshot.updated : 'Open the app to see your balance'} maxLines={2} style={{ fontSize: 11, color: c.text2 as Hex, marginTop: 2 }} /> : null}
      </FlexWidget>
      {rows.map((p, i) => (
        <FlexWidget key={String(i)} {...open('activity')} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
          <FlexWidget style={{ flex: 1, marginRight: 10 }}>
            <TextWidget text={p.title} maxLines={1} truncate="END" style={{ fontSize: 14, color: c.text as Hex }} />
          </FlexWidget>
          <TextWidget text={p.amount} maxLines={1} style={{ fontSize: 14, fontWeight: '700', color: (p.incoming ? c.pos : c.text) as Hex }} />
        </FlexWidget>
      ))}
      {actions ? <Actions lib={lib} snapshot={snapshot} labelled /> : null}
    </FlexWidget>
  );
}

function Actions({ lib, snapshot, labelled }: { lib: Lib; snapshot: WidgetSnapshot; labelled: boolean }) {
  const { FlexWidget } = lib;
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row' }}>
      {(['send', 'request', 'scan', 'topup'] as const).map(name => <Action key={name} lib={lib} name={name} snapshot={snapshot} primary={name === 'send'} labelled={labelled} />)}
    </FlexWidget>
  );
}

/** One row of shortcuts, with nothing about the customer in it. */
export function ActionsWidget({ lib, snapshot, height }: Props) {
  const { FlexWidget } = lib;
  return (
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', backgroundColor: snapshot.colors.bg as Hex, borderRadius: 24, paddingHorizontal: 8, justifyContent: 'center' }}>
      <Actions lib={lib} snapshot={snapshot} labelled={height >= 78} />
    </FlexWidget>
  );
}

// ── More kinds (#172, #173) ─────────────────────────────────────────────────

const PAD = 16;
const track = (c: WidgetSnapshot['colors']) => c.surface as Hex;
const svgDoc = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** The shared shell: a title, the time of the figures, and the sign-in or empty state. */
function Frame({ lib, snapshot, width, to, title, label, empty, children }: Omit<Props, 'height'> & { to: WidgetLink; title: string; label: string; empty?: string | false; children?: React.ReactNode }) {
  const { FlexWidget, TextWidget } = lib;
  const c = snapshot.colors;
  const note = !snapshot.signedIn ? 'Sign in to FinVault to fill this widget' : empty;
  return (
    <FlexWidget {...open(snapshot.signedIn ? to : 'home')} accessibilityLabel={`FinVault, ${note || label}`}
      style={{ width: 'match_parent', height: 'match_parent', backgroundColor: c.bg as Hex, borderRadius: 24, padding: PAD, justifyContent: note ? 'flex-start' : 'space-between' }}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={title} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '600', color: c.text2 as Hex }} />
        </FlexWidget>
        {snapshot.signedIn && width >= 230 ? <TextWidget text={snapshot.updated} maxLines={1} style={{ fontSize: 11, color: c.text2 as Hex }} /> : null}
      </FlexWidget>
      {note ? <TextWidget text={note} maxLines={3} style={{ fontSize: 15, fontWeight: '600', color: c.text as Hex, marginTop: 8 }} /> : children}
    </FlexWidget>
  );
}

/** Total balance with its line over the last 30 days. */
export function TrendWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, TextWidget, SvgWidget } = lib;
  const { colors: c, trend } = snapshot;
  const w = Math.round(width - PAD * 2);
  const h = Math.round(height - 112);
  const line = trend.direction === 'down' ? c.neg : c.accent;
  const points = plot(trend.points, w - 8, h, 5).map(p => ({ x: p.x + 4, y: p.y }));
  const path = smoothPath(points);
  const last = points[points.length - 1];
  return (
    <Frame lib={lib} snapshot={snapshot} width={width} to="home" title={width >= 200 ? 'Balance trend' : 'Last 30 days'} label={`total balance ${snapshot.balance}, ${trend.change} in 30 days`}>
      <FlexWidget style={{ width: 'match_parent' }}>
        <TextWidget text={snapshot.balance} maxLines={1} truncate="END" style={{ fontSize: width >= 230 ? 26 : 20, fontWeight: '800', color: c.text as Hex }} />
        <TextWidget text={width >= 200 ? `${trend.change} in 30 days` : trend.change} maxLines={1} truncate="END"
          style={{ fontSize: 12, fontWeight: '600', color: (trend.direction === 'up' ? c.pos : trend.direction === 'down' ? c.neg : c.text2) as Hex }} />
      </FlexWidget>
      {h >= 24 && last ? (
        <SvgWidget style={{ width: w, height: h }} svg={svgDoc(w, h,
          `<path d="${path} L ${last.x} ${h} L ${points[0].x} ${h} Z" fill="${line}" fill-opacity="0.14"/>`
          + `<path d="${path}" fill="none" stroke="${line}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
          + `<circle cx="${last.x}" cy="${last.y}" r="4" fill="${line}"/>`)} />
      ) : null}
    </Frame>
  );
}

/** This month's spending next to the months before it, and the largest categories when there is room. */
export function SpendingWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, TextWidget, SvgWidget } = lib;
  const { colors: c, spending: s } = snapshot;
  const wide = width >= 230;
  const bw = 96, bh = 56, slot = bw / Math.max(1, s.months.length);
  const bars = s.months.map((m, i) => {
    const h = Math.max(4, m.share * bh);
    return `<rect x="${i * slot + 3}" y="${bh - h}" width="${slot - 6}" height="${h}" rx="3" fill="${i === s.months.length - 1 ? c.accent : c.surface}"/>`;
  }).join('');
  const rows = wide ? s.top.slice(0, Math.max(0, Math.floor((height - 128) / 24))) : [];
  return (
    <Frame lib={lib} snapshot={snapshot} width={width} to="insights" title={s.label} label={`${s.label}: ${s.total}`}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'flex-end' }}>
        <FlexWidget style={{ flex: 1, marginRight: wide ? 12 : 0 }}>
          <TextWidget text={s.total} maxLines={1} truncate="END" style={{ fontSize: wide ? 26 : 20, fontWeight: '800', color: c.text as Hex }} />
          {s.compare && height >= 100 ? <TextWidget text={s.compare} maxLines={2} style={{ fontSize: 12, color: c.text2 as Hex }} /> : null}
        </FlexWidget>
        {wide && height >= 116 ? <SvgWidget svg={svgDoc(bw, bh, bars)} style={{ width: bw, height: bh }} /> : null}
      </FlexWidget>
      {rows.map((r, i) => (
        <FlexWidget key={String(i)} style={{ width: 'match_parent', flexDirection: 'row' }}>
          <FlexWidget style={{ flex: 1 }}><TextWidget text={r.label} maxLines={1} style={{ fontSize: 14, color: c.text as Hex }} /></FlexWidget>
          <TextWidget text={r.amount} maxLines={1} style={{ fontSize: 14, fontWeight: '700', color: c.text as Hex }} />
        </FlexWidget>
      ))}
    </Frame>
  );
}

/** A progress ring per goal: one in a small widget, up to three in a wide one. */
export function GoalsWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, OverlapWidget, TextWidget, SvgWidget } = lib;
  const c = snapshot.colors;
  const shown = snapshot.goals.slice(0, width >= 300 ? 3 : width >= 210 ? 2 : 1);
  const column = (width - PAD * 2) / Math.max(1, shown.length);
  const amounts = height >= 160;
  const size = Math.round(Math.max(36, Math.min(column - 12, height - (amounts ? 96 : 78), 96)));
  const r = 50 - 6, round = 2 * Math.PI * r;
  return (
    <Frame lib={lib} snapshot={snapshot} width={width} to="goals" title="Goals" label={shown.map(g => `${g.name} ${g.pct}%`).join(', ')} empty={!shown.length && 'No goals yet. Tap to start one'}>
      <FlexWidget style={{ width: 'match_parent', flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        {shown.map((g, i) => (
          <FlexWidget key={String(i)} style={{ flex: 1, alignItems: 'center', marginHorizontal: 3 }}>
            <OverlapWidget style={{ width: size, height: size }}>
              <SvgWidget style={{ width: size, height: size }} svg={`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="${c.surface}" stroke-width="10"/>${g.pct > 0 ? `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${g.color}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(round * g.pct) / 100} ${round}" transform="rotate(-90 50 50)"/>` : ''}</svg>`} />
              <FlexWidget style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
                <TextWidget text={`${g.pct}%`} maxLines={1} style={{ fontSize: Math.round(size * 0.23), fontWeight: '800', color: c.text as Hex }} />
              </FlexWidget>
            </OverlapWidget>
            <TextWidget text={g.name} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '600', color: c.text as Hex, marginTop: 5 }} />
            {amounts ? <TextWidget text={g.saved} maxLines={1} truncate="END" style={{ fontSize: 11, color: c.text2 as Hex }} /> : null}
          </FlexWidget>
        ))}
      </FlexWidget>
    </Frame>
  );
}

/** What is left in each budget, the tightest first. */
export function BudgetsWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, TextWidget, SvgWidget } = lib;
  const c = snapshot.colors;
  const w = Math.round(width - PAD * 2);
  const shown = snapshot.budgets.slice(0, Math.max(1, Math.floor((height - 56) / 36)));
  const fill = { ok: c.accent, near: c.warn, over: c.neg };
  return (
    <Frame lib={lib} snapshot={snapshot} width={width} to="budgets" title={width >= 200 ? 'Budgets this month' : 'Budgets'} label={shown.map(b => `${b.name}: ${b.left}`).join(', ')} empty={!shown.length && 'No budgets yet. Tap to set one'}>
      {shown.map((b, i) => (
        <FlexWidget key={String(i)} style={{ width: 'match_parent' }}>
          <FlexWidget style={{ width: 'match_parent', flexDirection: 'row' }}>
            <FlexWidget style={{ flex: 1, marginRight: 8 }}><TextWidget text={b.name} maxLines={1} truncate="END" style={{ fontSize: 14, color: c.text as Hex }} /></FlexWidget>
            <TextWidget text={width >= 200 ? b.left : b.state === 'over' ? 'Over' : `${b.pct}%`} maxLines={1} style={{ fontSize: 13, fontWeight: '700', color: (b.state === 'over' ? c.neg : c.text) as Hex }} />
          </FlexWidget>
          <SvgWidget style={{ width: w, height: 6, marginTop: 4 }} svg={svgDoc(w, 6,
            `<rect width="${w}" height="6" rx="3" fill="${track(c)}"/>${b.pct > 0 ? `<rect width="${Math.max(6, (w * b.pct) / 100)}" height="6" rx="3" fill="${fill[b.state]}"/>` : ''}`)} />
        </FlexWidget>
      ))}
    </Frame>
  );
}

/** Requests to pay and the next payments that go out. */
export function UpcomingWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, TextWidget } = lib;
  const c = snapshot.colors;
  const shown = snapshot.upcoming.slice(0, Math.max(1, Math.floor((height - 52) / 40)));
  return (
    <Frame lib={lib} snapshot={snapshot} width={width} to="scheduled" title="Coming up" label={shown.map(u => `${u.title} ${u.amount}, ${u.when}`).join('. ')} empty={!shown.length && 'Nothing planned for the next month'}>
      {shown.map((u, i) => (
        <FlexWidget key={String(i)} {...open(u.request ? 'requests' : 'scheduled')} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
          <FlexWidget style={{ flex: 1, marginRight: 10 }}>
            <TextWidget text={u.title} maxLines={1} truncate="END" style={{ fontSize: 14, fontWeight: '600', color: c.text as Hex }} />
            <TextWidget text={u.when} maxLines={1} style={{ fontSize: 12, color: (u.request ? c.accent : c.text2) as Hex }} />
          </FlexWidget>
          <TextWidget text={u.amount} maxLines={1} style={{ fontSize: 14, fontWeight: '700', color: c.text as Hex }} />
        </FlexWidget>
      ))}
    </Frame>
  );
}

/** One path for all dark modules. Black on white whatever the theme: scanners need the contrast. */
function qrSvg(code: string, size: number): string {
  const { size: n, data } = QRCode.create(code, { errorCorrectionLevel: 'M' }).modules;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (data[y * n + x]) d += `M${x + 3} ${y + 3}h1v1h-1z`;
  const box = n + 6; // quiet zone
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${box} ${box}"><rect width="${box}" height="${box}" rx="3" fill="#ffffff"/><path d="${d}" fill="#000000"/></svg>`;
}

/** The customer's own SEPA QR, for someone else's banking app to scan (#173). */
export function ReceiveWidget({ lib, snapshot, width, height }: Props) {
  const { FlexWidget, TextWidget, SvgWidget } = lib;
  const { colors: c, receive: me } = snapshot;
  if (!snapshot.signedIn || !me.code) {
    return <Frame lib={lib} snapshot={snapshot} width={width} to="request" title="Get paid" label="Get paid" empty="Open a euro account to get your QR code" />;
  }
  const side = width >= height + 90; // room for the text next to the code
  const size = Math.round(side ? height - 20 : Math.min(width - 20, height - 38));
  return (
    <FlexWidget {...open('request')} accessibilityLabel={`FinVault, QR code to pay ${me.name}`}
      style={{ width: 'match_parent', height: 'match_parent', backgroundColor: c.bg as Hex, borderRadius: 24, padding: 10, flexDirection: side ? 'row' : 'column', alignItems: 'center', justifyContent: side ? 'flex-start' : 'center' }}>
      <SvgWidget svg={qrSvg(me.code, size)} style={{ width: size, height: size }} />
      {side ? (
        <FlexWidget style={{ flex: 1, marginLeft: 14 }}>
          <TextWidget text="Scan to pay me" maxLines={1} style={{ fontSize: 13, fontWeight: '600', color: c.text2 as Hex }} />
          <TextWidget text={me.name} maxLines={2} truncate="END" style={{ fontSize: 17, fontWeight: '800', color: c.text as Hex }} />
          <TextWidget text={me.iban} maxLines={2} style={{ fontSize: 12, color: c.text2 as Hex, marginTop: 4 }} />
        </FlexWidget>
      ) : <TextWidget text="Scan to pay me" maxLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text as Hex, marginTop: 3 }} />}
    </FlexWidget>
  );
}
