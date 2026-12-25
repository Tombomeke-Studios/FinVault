import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { money, PageHead } from '../components/UI';
import { errorText } from '../lib/apiError';
import { walletLabel } from '../lib/wallets';

interface Wallet { id: string; type: string; currency: string; balance: number; name?: string }
interface Props {
  compact: boolean; token: string; navigate: (r: string) => void;
  wallets: Wallet[];
  fire: (t: string, b: string, type?: string) => void;
  onRefresh: () => Promise<void>;
}

const NAMES: Record<string, string> = {
  EUR: 'Euro', USD: 'US dollar', GBP: 'British pound', CHF: 'Swiss franc', JPY: 'Japanese yen', SEK: 'Swedish krona',
  NOK: 'Norwegian krone', DKK: 'Danish krone', PLN: 'Polish zloty', CZK: 'Czech koruna', TRY: 'Turkish lira',
};

export function ScreenFxExchange({ compact, token, navigate, wallets, fire, onRefresh }: Props) {
  const [rates, setRates] = useState<Record<string, Record<string, number>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState('EUR');
  const [to, setTo] = useState(() => wallets.find(w => w.currency !== 'EUR')?.currency ?? 'USD');
  const [amt, setAmt] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState(0);

  const fetchRates = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch('/api/fx/rates', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setRates(await res.json()); else setFailed(true);
    } catch { setFailed(true); }
  }, [token]);
  useEffect(() => { fetchRates(); }, [fetchRates]);

  const walletFor = (c: string) => wallets.find(w => w.currency === c && w.type === 'checking') ?? wallets.find(w => w.currency === c);
  const source = walletFor(from), target = walletFor(to);
  // From the euro table, like the server, and rounded down to the cent.
  const perEuro = (c: string) => (c === 'EUR' ? 1 : rates?.EUR?.[c] ?? 0);
  const rate = perEuro(from) > 0 ? perEuro(to) / perEuro(from) : 0;
  const val = parseFloat(amt.replace(',', '.')) || 0;
  const gets = rate > 0 ? Math.floor((val * perEuro(to)) / perEuro(from) * 100 + 1e-6) / 100 : 0;
  const short = !!source && val > source.balance;
  const ready = !!source && gets > 0 && !short && !loading;

  const swap = () => {
    if (!target) { fire('Nothing to sell yet', `You don't have any ${NAMES[to] ?? to}.`, 'info'); return; }
    setFrom(to); setTo(from); setAmt(''); setTurns(t => t + 1);
  };

  const exchange = async () => {
    if (!source || !ready) return;
    setLoading(true);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    try {
      let into: Wallet | undefined = target;
      if (!into) {
        // First time in this currency: open its pocket, then exchange into it.
        const res = await fetch('/api/wallets', { method: 'POST', headers, body: JSON.stringify({ currency: to }) });
        if (!res.ok) { fire("Couldn't open the pocket", await errorText(res, 'Please try again.'), 'error'); return; }
        into = await res.json() as Wallet;
      }
      const res = await fetch('/api/fx/exchange', { method: 'POST', headers, body: JSON.stringify({ fromWalletId: source.id, toWalletId: into.id, amount: val }) });
      if (res.ok) { fire('Exchanged', `${money(gets, to)} for ${money(val, from)}.`, 'success'); setAmt(''); }
      else fire('Exchange not made', await errorText(res, 'Please try again.'), 'error');
      await onRefresh();
    } catch {
      fire('Exchange not made', 'FinVault could not be reached. Check your balance before trying again.', 'error');
    } finally { setLoading(false); }
  };

  const side: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 16, padding: '20px 22px', height: 120 };
  const amount: React.CSSProperties = { flex: 1, minWidth: 0, textAlign: 'right', fontSize: '1.9rem', fontWeight: 700, letterSpacing: '-0.03em' };
  return (
    <div style={{ maxWidth: 560, margin: '0 auto', width: '100%' }}>
      <PageHead title="Exchange" back={compact ? () => navigate('overview') : undefined} />
      {failed ? (
        <div className="card" style={{ padding: 32, textAlign: 'center' }}>
          <p style={{ marginBottom: 14, color: 'var(--text-2)' }}>The rates could not be loaded.</p>
          <button className="btn btn-primary" onClick={fetchRates}>Retry</button>
        </div>
      ) : !rates ? <div className="card shimmer" style={{ height: 248 }} /> : (
        <>
          <div style={{ position: 'relative', display: 'grid', gap: 8 }}>
            <div className="card" style={side}>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>You sell</div>
                <div className="display" style={{ fontSize: '1.4rem', fontWeight: 800 }}>{from}</div>
                <div style={{ fontSize: '0.8rem', color: short ? 'var(--neg)' : 'var(--text-2)' }}>{source ? `${money(source.balance, from)} available` : NAMES[from]}</div>
              </div>
              <input className="num" autoFocus inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="0" aria-label={`Amount in ${NAMES[from] ?? from} to sell`}
                style={{ ...amount, border: 'none', outline: 'none', background: 'none', color: short ? 'var(--neg)' : 'var(--text)', fontFamily: 'var(--font-num)' }} />
            </div>
            <button className="btn btn-ghost" onClick={swap} aria-label={`Swap: sell ${NAMES[to] ?? to}, get ${NAMES[from] ?? from}`}
              style={{ position: 'absolute', top: '50%', left: '50%', margin: '-22px 0 0 -22px', width: 44, height: 44, padding: 0, borderRadius: '50%', background: 'var(--surface-hi)', border: '4px solid var(--bg)', zIndex: 1 }}>
              <Icon name="repeat" size={16} style={{ transform: `rotate(${90 + turns * 180}deg)`, transition: 'transform .35s cubic-bezier(.22,.9,.3,1)', color: 'var(--accent-ink)' }} />
            </button>
            <div className="card" style={side}>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>You get</div>
                <div className="display" style={{ fontSize: '1.4rem', fontWeight: 800 }}>{to}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>{target ? `${money(target.balance, to)} in ${walletLabel(target)}` : `Opens your ${to} pocket`}</div>
              </div>
              <div className="num" aria-live="polite" style={{ ...amount, color: gets ? 'var(--text)' : 'var(--text-3)' }}>{gets ? gets.toFixed(2) : '0'}</div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 4px', fontSize: '0.88rem', color: 'var(--text-2)' }}>
            <span className="num">1 {from} = {rate.toFixed(rate < 0.1 ? 6 : 4)} {to}</span>
            {source && source.balance > 0 && <button className="btn btn-quiet" style={{ padding: '4px 8px', color: 'var(--accent-ink)' }} onClick={() => setAmt(source.balance.toFixed(2))}>Sell all</button>}
          </div>
          <button className="btn btn-primary btn-block" onClick={exchange} disabled={!ready} style={{ padding: 14, opacity: ready ? 1 : 0.5 }}>
            {loading ? 'Exchanging…' : short ? 'Not enough balance' : gets ? `Get ${money(gets, to)}` : 'Enter an amount'}
          </button>

          <h2 className="display" style={{ fontSize: '1.05rem', fontWeight: 700, margin: '26px 0 10px' }}>Currencies</h2>
          <div className="card" style={{ padding: '4px 10px' }}>
            {Object.keys(rates).filter(c => c !== 'EUR').map((c, i) => {
              const held = walletFor(c), on = to === c || from === c;
              return (
                <button key={c} aria-pressed={on} onClick={() => { if (c === from) setFrom(to); setTo(c); }} className="tx-row-hover"
                  style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '10px 8px', background: 'none', border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', cursor: 'pointer', color: 'var(--text)', font: 'inherit', textAlign: 'left' }}>
                  <span style={{ width: 42, height: 42, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: '0.74rem', fontWeight: 800, background: on ? 'var(--accent)' : 'var(--surface-2)', color: on ? 'var(--on-accent)' : 'var(--text-2)' }}>{c}</span>
                  <span style={{ flex: 1 }}>
                    <span style={{ display: 'block', fontWeight: 600, fontSize: '0.94rem' }}>{NAMES[c] ?? c}</span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>{held ? money(held.balance, c) : 'No pocket yet'}</span>
                  </span>
                  <span className="num" style={{ fontWeight: 600, color: 'var(--text-2)' }}>{rates.EUR[c]}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
