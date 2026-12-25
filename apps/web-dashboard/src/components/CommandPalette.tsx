import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { money } from './UI';
import { search, type Searchable } from '../lib/search';

/** Search over everything, opened with ⌘K / Ctrl K, "/" or the search field (#157). */
export function CommandPalette({ onClose, data, navigate }: { onClose: () => void; data: Searchable; navigate: (route: string) => void }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  // Mounted per opening, so the query always starts empty; the focus goes back on close.
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => search(q, data), [q, data]);

  useEffect(() => {
    fieldRef.current?.focus();
    return () => before?.focus?.();
  }, [before]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const go = (route: string) => { onClose(); navigate(route); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(i => (i + 1) % Math.max(1, hits.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(i => (i - 1 + hits.length) % Math.max(1, hits.length)); }
    else if (e.key === 'Enter' && hits[at]) { e.preventDefault(); go(hits[at].route); }
    else if (e.key === 'Tab') e.preventDefault(); // the field is the only stop
  };

  return (
    <div className="palette-scrim" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={e => e.stopPropagation()}>
        <div className="palette__field">
          <Icon name="search" size={19} style={{ color: 'var(--text-3)', flexShrink: 0 }} />
          <input
            ref={fieldRef} value={q} onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={onKey}
            placeholder="Search payments, people, screens" aria-label="Search payments, people, accounts and screens"
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={hits[at] ? `palette-${at}` : undefined}
          />
          <button className="palette__esc" onClick={onClose} aria-label="Close search">Esc</button>
        </div>
        <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="palette__list">
          {hits.length === 0 && <p style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--text-2)', fontSize: '0.9rem' }}>Nothing found for “{q}”.</p>}
          {hits.map((h, i) => (
            <React.Fragment key={h.key}>
              {h.group !== hits[i - 1]?.group && <div className="palette__group" role="presentation">{q.trim() ? h.group : 'Go to'}</div>}
              <div id={`palette-${i}`} role="option" aria-selected={i === at} className="palette__item" onMouseMove={() => i !== at && setAt(i)} onClick={() => go(h.route)}>
                <span className="palette__icon"><Icon name={h.icon} size={17} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="palette__label">{h.label}</span>
                  <span className="palette__hint">{h.hint}</span>
                </span>
                {h.amount && <span className="num" style={{ fontWeight: 700, fontSize: '0.9rem' }}>{money(h.amount.value, h.amount.currency)}</span>}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
