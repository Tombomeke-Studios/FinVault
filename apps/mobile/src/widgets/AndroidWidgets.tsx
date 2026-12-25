// The Android home-screen widgets (#160), drawn from the snapshot. These are
// not React Native views: only the library's own primitives work here, without
// hooks, and colours must be plain hex.
import React from 'react';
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
