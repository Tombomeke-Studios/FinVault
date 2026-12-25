import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { money, Donut, Bars, catColor, CategoryIcon, PageHead } from '../components/UI';
import { categorize } from '../lib/categories';
import { monthKey, txFlow } from '../lib/flow';
import type { AppData } from '../App';

interface Budget { id: string; category: string; monthlyLimit: number; currentSpend: number; alertThreshold?: number }

/** Everything here is this calendar month. `token` is null in the offline demo, which has no budgets. */
export function ScreenAnalytics({ compact, data, token, navigate }: { compact: boolean; data: AppData; token: string | null; navigate: (r: string) => void }) {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  useEffect(() => {
    if (!token) return;
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    fetch(`/api/budgets?month=${month}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => (res.ok ? res.json() : []))
      .then(setBudgets)
      .catch(() => undefined);
  }, [token, data.transactions]);

  const now = new Date();
  const month = now.toLocaleDateString('en-GB', { month: 'long' });
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const cats = [...data.spendByCat].sort((a, b) => b.amount - a.amount);
  const total = cats.reduce((s, c) => s + c.amount, 0);
  const flow = data.monthly[data.monthly.length - 1] ?? { in: 0, out: 0 };
  const lastMonth = data.monthly[data.monthly.length - 2]?.out ?? 0;
  const totalSaved = data.goals.reduce((s, g) => s + g.saved, 0);
  // Only spending in budgeted categories counts against the budgets (#156).
  const limit = budgets.reduce((s, b) => s + b.monthlyLimit, 0);
  const used = budgets.reduce((s, b) => s + b.currentSpend, 0);

  const topMerchants = useMemo(() => {
    const mine = new Set(data.wallets.map(w => w.id));
    const sums = new Map<string, { name: string; cat: string; amount: number }>();
    for (const t of data.transactions) {
      if (txFlow(t, mine) !== 'out' || monthKey(new Date(t.createdAt)) !== monthKey(new Date())) continue;
      const { merchant, cat } = categorize(t.description);
      const m = sums.get(merchant) ?? { name: merchant, cat: cat === 'other' ? 'transfer' : cat, amount: 0 };
      m.amount += Number(t.amount) || 0;
      sums.set(merchant, m);
    }
    return [...sums.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [data.transactions, data.wallets]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap-lg)' }}>
      <PageHead title="Insights" subtitle={`Where your money went in ${month}.`} />

      {/* stat row */}
      <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 'var(--gap)' }}>
        {[
          { l: 'Spent',         v: money(total), sub: lastMonth > 0 ? `${money(lastMonth)} last month` : 'this month', icon: 'trend' },
          { l: 'Average a day', v: money(total / now.getDate()), sub: `over ${now.getDate()} ${now.getDate() === 1 ? 'day' : 'days'}`, icon: 'clock' },
          { l: 'Money in',      v: money(flow.in), sub: 'this month', icon: 'arrowDownLeft' },
          { l: 'In goals',      v: money(totalSaved), sub: `${data.goals.length} ${data.goals.length === 1 ? 'goal' : 'goals'}`, icon: 'targetRing' },
        ].map(s => (
          <div key={s.l} className="card" style={{ padding: 'var(--pad)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="eyebrow">{s.l}</span>
              <Icon name={s.icon} size={16} style={{ color: 'var(--text-3)' }} />
            </div>
            <div className="num display" style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: 8 }}>{s.v}</div>
            <div style={{ marginTop: 2 }}><span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>{s.sub}</span></div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : '1fr 1.3fr', gap: 'var(--gap-lg)', alignItems: 'start' }}>
        {/* donut */}
        <div className="card" style={{ padding: 'var(--pad-lg)' }}>
          <h2 className="display" style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 'var(--gap)' }}>By category</h2>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--gap-lg)' }}>
            <Donut size={186} thickness={26} segments={cats.map(c => ({ value: c.amount, color: catColor(c.hue) }))}>
              <div className="num display" style={{ fontSize: '1.7rem', fontWeight: 700 }}>{money(total).replace('.00', '')}</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>in {month}</div>
            </Donut>
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {cats.length === 0 && <p style={{ textAlign: 'center', color: 'var(--text-2)', fontSize: '0.9rem' }}>Your spending will be sorted by category here.</p>}
              {cats.map(c => {
                const pct = Math.round((c.amount / total) * 100);
                return (
                  <div key={c.cat}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, fontSize: '0.86rem' }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: catColor(c.hue) }} />
                      <span style={{ flex: 1, fontWeight: 600 }}>{c.label}</span>
                      <span className="num" style={{ color: 'var(--text-2)' }}>{money(c.amount).replace('.00', '')}</span>
                      <span className="num" style={{ color: 'var(--text-3)', width: 34, textAlign: 'right' }}>{pct}%</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', borderRadius: 99, background: catColor(c.hue), transition: 'width .6s ease' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap-lg)' }}>
          {/* cashflow bars */}
          <div className="card" style={{ padding: 'var(--pad-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--gap)' }}>
              <h2 className="display" style={{ fontSize: '1.1rem', fontWeight: 700 }}>Cash flow</h2>
              <div style={{ display: 'flex', gap: 14, fontSize: '0.78rem' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent)' }} /> In</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--text-3)' }} /> Out</span>
              </div>
            </div>
            <Bars data={data.monthly} h={compact ? 130 : 168} />
          </div>

          {/* budget */}
          <div className="card" style={{ padding: 'var(--pad-lg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
              <h2 className="display" style={{ fontSize: '1.1rem', fontWeight: 700 }}>Budgets</h2>
              <button className="btn btn-quiet" style={{ fontSize: '0.84rem', color: 'var(--accent-ink)', padding: '4px 8px' }} onClick={() => navigate('budgets')}>
                {limit > 0 ? 'Edit' : 'Set a budget'} <Icon name="chevRight" size={13} />
              </button>
            </div>
            <p style={{ color: 'var(--text-2)', fontSize: '0.9rem' }}>
              {limit === 0 ? 'Give a category a monthly limit to follow it here.'
                : `${used > limit ? `${money(used - limit)} over budget` : `${money(limit - used)} left`}, ${daysLeft === 0 ? 'last day' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to go`}`}
            </p>
            {budgets.map(b => (
              <div key={b.id} style={{ marginTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', marginBottom: 6 }}>
                  <span style={{ fontWeight: 600 }}>{b.category}</span>
                  <span className="num" style={{ color: 'var(--text-2)' }}>{money(b.currentSpend)} of {money(b.monthlyLimit)}</span>
                </div>
                <div style={{ height: 8, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden' }}>
                  <div style={{ width: `${b.monthlyLimit > 0 ? Math.min(100, (b.currentSpend / b.monthlyLimit) * 100) : 0}%`, height: '100%', borderRadius: 99, transition: 'width .6s ease', background: b.currentSpend > b.monthlyLimit ? 'var(--neg)' : b.currentSpend >= b.monthlyLimit * (b.alertThreshold ?? 0.8) ? 'var(--warn)' : 'var(--accent)' }} />
                </div>
              </div>
            ))}
          </div>

          {/* top merchants */}
          <div className="card" style={{ padding: 'var(--pad)' }}>
            <h2 className="display" style={{ fontSize: '1rem', fontWeight: 700, padding: '4px 6px 8px' }}>Top merchants</h2>
            {topMerchants.length === 0 && <p style={{ padding: '6px 6px 12px', color: 'var(--text-2)', fontSize: '0.9rem' }}>No payments in {month} yet.</p>}
            {topMerchants.map((m) => (
              <div key={m.name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 6px', borderTop: '1px solid var(--line)' }}>
                <CategoryIcon cat={m.cat} size={36} />
                <span style={{ flex: 1, fontWeight: 600, fontSize: '0.9rem' }}>{m.name}</span>
                <span className="num" style={{ fontWeight: 700 }}>{money(m.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
