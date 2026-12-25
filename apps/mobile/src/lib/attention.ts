// What needs the customer today (#154): requests to pay, payments about to go
// out, and budgets close to their limit. Most urgent first.
export interface AttentionItem { id: string; icon: string; tone: 'accent' | 'warn' | 'neg' | 'info'; title: string; body: string; route: string }

interface Request { id: string; direction?: string; status: string; amount: number; currency?: string; description?: string; creatorEmail?: string }
interface Scheduled { id: string; status: string; nextRunAt: string; amount: number; currency?: string; targetName?: string; targetEmail?: string | null; targetIban?: string | null }
interface Budget { id: string; category: string; monthlyLimit: number; currentSpend: number; alertThreshold?: number }

export function attentionItems(
  input: { requests?: Request[]; scheduled?: Scheduled[]; budgets?: Budget[] },
  now: Date,
  money: (v: number, cur: string) => string,
): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const r of input.requests ?? []) {
    if (r.status !== 'pending' || r.direction !== 'incoming') continue;
    out.push({ id: `req-${r.id}`, icon: 'inbox', tone: 'accent', title: `${money(r.amount, r.currency || 'EUR')} requested`, body: [r.description, r.creatorEmail].filter(Boolean).join(' · '), route: 'invoices:requests' });
  }
  for (const b of input.budgets ?? []) {
    if (!(b.monthlyLimit > 0)) continue;
    const pct = b.currentSpend / b.monthlyLimit;
    if (pct < (b.alertThreshold ?? 0.8)) continue;
    const over = pct > 1;
    out.push({
      id: `bud-${b.id}`, icon: 'chart', tone: over ? 'neg' : 'warn',
      title: over ? `${b.category} is over budget` : `${b.category}: ${Math.floor(pct * 100)}% used`,
      body: over ? `${money(b.currentSpend - b.monthlyLimit, 'EUR')} over this month` : `${money(b.monthlyLimit - b.currentSpend, 'EUR')} left this month`,
      route: 'budgets',
    });
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const s of input.scheduled ?? []) {
    const at = new Date(s.nextRunAt);
    const days = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - today) / 86400000);
    if (s.status !== 'active' || !(days <= 7)) continue;
    out.push({
      id: `sch-${s.id}`, icon: 'calendar', tone: 'info',
      title: `${money(s.amount, s.currency || 'EUR')} to ${s.targetName || s.targetEmail || s.targetIban || 'payee'}`,
      body: days <= 0 ? 'Goes out today' : days === 1 ? 'Goes out tomorrow' : `Goes out in ${days} days`,
      route: 'scheduled-payments',
    });
  }
  return out;
}
