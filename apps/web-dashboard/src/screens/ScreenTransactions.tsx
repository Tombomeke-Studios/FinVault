import React, { useEffect, useMemo, useState } from 'react';
import { walletLabel } from '../lib/wallets';
import { txAmount, txCategory, txTitle } from '../lib/transactions';
import { Icon } from '../components/Icon';
import { money, dayLabel, relTime, CategoryIcon, CATS_META, PageHead, Sheet } from '../components/UI';
import { buildTransactionsCsv, exportFileName } from '../lib/csv';
import type { AppData } from '../types';

const FILTERS = [['all', 'All'], ['in', 'Money in'], ['out', 'Money out'], ['internal', 'Own accounts']] as const;

interface TransactionsProps {
  compact: boolean;
  data: AppData;
  onExport: () => void;
  /** The route's arguments, e.g. `tx=<id>` opens that payment. */
  query?: string;
  navigate?: (r: string) => void;
}

interface TxItem {
  id: string;
  reference?: string;
  description: string;
  type: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  receiverWalletId: string | null;
  senderWalletId: string | null;
}

export function ScreenTransactions({ compact, data, onExport, query = '', navigate }: TransactionsProps) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const mine = useMemo(() => new Set(data.wallets.map(w => w.id)), [data.wallets]);
  const [selectedTx, setSelectedTx] = useState<TxItem | null>(null);
  const search = query;

  const filterWalletId = useMemo(() => new URLSearchParams(search).get('walletId'), [search]);
  const activeWallet = useMemo(() => data.wallets.find(w => w.id === filterWalletId), [data.wallets, filterWalletId]);

  // `?tx=<id>`, from search and Overview, opens that payment.
  const txId = useMemo(() => new URLSearchParams(search).get('tx'), [search]);
  useEffect(() => {
    const t = txId && data.transactions.find(x => x.id === txId);
    if (t) setSelectedTx(t);
  }, [txId, data.transactions]);
  const closeTx = () => { setSelectedTx(null); if (txId) navigate?.('transactions'); };

  // Convert backend transactions to display format
  const txList = useMemo(() => data.transactions.map(t => ({
    ...t,
    name: txTitle(t.description),
    category: txCategory(t, mine),
    ts: new Date(t.createdAt).getTime(),
  })), [data.transactions, mine]);
  const flowOf = (t: TxItem) => txAmount(t, mine, activeWallet).flow;

  const filtered = useMemo(() =>
    txList.filter(t =>
      (!filterWalletId || t.senderWalletId === filterWalletId || t.receiverWalletId === filterWalletId) &&
      (cat === 'all' || flowOf(t) === cat) &&
      (q === '' || `${t.description} ${t.name}`.toLowerCase().includes(q.toLowerCase()))
    ), [q, cat, txList, filterWalletId, activeWallet, mine]);

  const groups = useMemo(() => {
    const m: Record<string, typeof filtered> = {};
    filtered.forEach(t => { const k = dayLabel(t.ts); (m[k] = m[k] || []).push(t); });
    return Object.entries(m);
  }, [filtered]);

  const cur = activeWallet?.currency ?? 'EUR';
  /** What it did to the balance: own-account moves change no total. */
  const getDisplayAmt = (t: TxItem) => { const a = txAmount(t, mine, activeWallet); return a.flow === 'internal' ? 0 : a.value; };
  const amountText = (t: TxItem) => { const a = txAmount(t, mine, activeWallet); return money(a.value, a.currency, { signed: a.flow !== 'internal' }); };

  const monthIn = filtered.filter(t => getDisplayAmt(t) > 0).reduce((s, t) => s + getDisplayAmt(t), 0);
  const monthOut = filtered.filter(t => getDisplayAmt(t) < 0).reduce((s, t) => s + getDisplayAmt(t), 0);

  // Exports exactly what the current filters show (#24).
  const exportCsv = () => {
    const csv = buildTransactionsCsv(filtered.map(t => ({
      date: new Date(t.createdAt).toISOString(),
      description: t.name,
      category: t.category,
      status: t.status,
      amount: getDisplayAmt(t),
      currency: t.currency || 'EUR',
    })));
    // UTF-8 BOM so Excel opens the file with the right encoding
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName();
    a.click();
    URL.revokeObjectURL(url);
    onExport();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap-lg)' }}>
      <PageHead title="Activity" subtitle="Every payment, newest first." action={
        <button className="btn btn-ghost" onClick={exportCsv} disabled={filtered.length === 0}><Icon name="download" size={17} /> {compact ? '' : 'Export'}</button>
      } />

      {activeWallet && (
        <div className="rise" style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          background: 'var(--accent-soft)', border: '1px solid var(--accent-line)',
          borderRadius: 'var(--r)', padding: '10px 14px', fontSize: '0.86rem', color: 'var(--accent)',
        }}>
          <span>
            Showing activity for <strong>{walletLabel(activeWallet)}</strong>
          </span>
          <button onClick={() => navigate?.('transactions')} className="btn btn-quiet" style={{ padding: '4px 8px', fontSize: '0.78rem', color: 'var(--accent)', border: '1px solid var(--accent-line)', background: 'var(--surface)' }}>
            Clear filter
          </button>
        </div>
      )}

      {/* summary */}
      <div style={{ display: 'flex', gap: 'var(--gap)' }}>
        {[['Money in', monthIn, 'pos', 'arrowDownLeft'], ['Money out', monthOut, 'neg', 'arrowUpRight'], ['Net', monthIn + monthOut, (monthIn + monthOut) >= 0 ? 'pos' : 'neg', 'trend']].map(([l, v, k, ic]) => (
          <div key={l as string} className="card" style={{ flex: 1, padding: 'var(--pad)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 36, height: 36, borderRadius: 'var(--r-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: `color-mix(in oklab, var(--${k}) 16%, transparent)`, color: `var(--${k})` }}><Icon name={ic as string} size={18} /></span>
            <div><div style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>{l}</div><div className="num" style={{ fontWeight: 700, fontSize: '1.05rem' }}>{money(v as number, cur, { signed: true })}</div></div>
          </div>
        ))}
      </div>

      {/* search */}
      <div style={{ position: 'relative' }}>
        <Icon name="search" size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
        <input className="field" value={q} onChange={e => setQ(e.target.value)} placeholder="Search transactions" style={{ paddingLeft: 42 }} />
      </div>

      {/* category filter */}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }} className="hide-scroll">
        {FILTERS.map(([c, label]) => (
          <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} className="chip" style={{
            cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
            background: cat === c ? 'var(--accent)' : 'var(--surface-2)',
            color: cat === c ? 'var(--on-accent)' : 'var(--text-2)',
            borderColor: cat === c ? 'transparent' : 'var(--line)',
          }}>{label}</button>
        ))}
      </div>

      {/* groups */}
      <div className="card" style={{ padding: 'var(--pad)' }}>
        {groups.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-3)' }}>{data.transactions.length === 0 ? 'No activity yet. Payments and top-ups will show up here.' : 'No transactions match. Try another search or filter.'}</div>}
        {groups.map(([day, items]) => (
          <div key={day}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 6px 8px', position: 'sticky', top: 0, background: 'var(--surface)' }}>
              <span className="eyebrow">{day}</span>
              <span className="num" style={{ fontSize: '0.76rem', color: 'var(--text-3)', fontWeight: 600 }}>
                {money(items.reduce((s, t) => s + getDisplayAmt(t), 0), cur, { signed: true })}
              </span>
            </div>
            {items.map(t => {
              const dAmt = getDisplayAmt(t);
              return (
                <div key={t.id} onClick={() => setSelectedTx(t)} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 6px', borderTop: '1px solid var(--line)', cursor: 'pointer', borderRadius: 'var(--r-sm)', transition: 'background 0.12s' }} className="tx-row-hover">
                  <CategoryIcon cat={t.category} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{t.name}</div>
                    <div style={{ color: 'var(--text-3)', fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{relTime(t.ts)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="num" style={{ fontWeight: 700, color: dAmt > 0 ? 'var(--pos)' : 'var(--text)' }}>{amountText(t)}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>{t.status !== 'confirmed' && t.status}</div>
                  </div>
                  <Icon name="chevron-right" size={14} style={{ color: 'var(--text-3)', flexShrink: 0 }} />
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Transaction detail sheet */}
      <Sheet open={!!selectedTx} onClose={closeTx} mobile={compact} title="Payment">
        {selectedTx && (() => {
          const dAmt = getDisplayAmt(selectedTx);
          const statusCol = selectedTx.status === 'confirmed' ? 'var(--pos)' : selectedTx.status === 'failed' ? 'var(--neg)' : 'var(--warn)';
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
              <div style={{ textAlign: 'center' }}>
                <div className="num display" style={{ fontSize: '2rem', fontWeight: 800, color: dAmt > 0 ? 'var(--pos)' : 'var(--text)' }}>{amountText(selectedTx)}</div>
                <div style={{ color: 'var(--text-2)', fontWeight: 600, marginTop: 4 }}>{selectedTx.description}</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 10, padding: '5px 12px', borderRadius: 'var(--r-pill)', background: `color-mix(in oklab, ${statusCol} 15%, transparent)` }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: statusCol }} />
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: statusCol, }}>{selectedTx.status === 'confirmed' ? 'Completed' : selectedTx.status}</span>
                </div>
              </div>
              <div style={{ width: '100%', borderTop: '1px solid var(--line)' }}>
                {[
                  ...[['From', selectedTx.senderWalletId], ['To', selectedTx.receiverWalletId]].flatMap(([l, id]) => { const w = data.wallets.find(x => x.id === id); return w ? [[l as string, walletLabel(w)]] : []; }),
                  ['Category', CATS_META[txCategory(selectedTx, mine)]?.label ?? 'Other'],
                  ...(selectedTx.reference ? [['Reference', selectedTx.reference]] : []),
                  ['Date', new Date(selectedTx.createdAt).toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })],
                  ['Time', new Date(selectedTx.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })],
                ].map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 4px', borderBottom: '1px solid var(--line)' }}>
                    <span style={{ color: 'var(--text-3)', fontSize: '0.88rem' }}>{label}</span>
                    <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </Sheet>
    </div>
  );
}
