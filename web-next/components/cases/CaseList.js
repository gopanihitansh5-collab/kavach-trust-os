'use client';
import { useMemo, useState } from 'react';
import Icon from '@/components/Icon';
import { Age, HoldCd } from '@/components/OpsBits';
import { FILTERS, filterCounts, filteredCases, holdDeadline, inr, statusLabel, statusTone } from '@/lib/ops';

export default function CaseList({ cases, selectedId, onSelect, policy, playbooks }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const counts = useMemo(() => filterCounts(cases), [cases]);
  const rows = useMemo(() => filteredCases(cases, filter, search, playbooks), [cases, filter, search, playbooks]);

  /* Arrow keys move through the list, as in a mail client. */
  function onKeyDown(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...e.currentTarget.querySelectorAll('.case-row')];
    const next = buttons[buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) { e.preventDefault(); next.focus(); }
  }

  return (
    <section className="k-list" aria-label="Cases">
      <div className="k-list-head">
        <label className="k-field"><Icon name="search" /><input id="case-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search payee, amount or pattern" aria-label="Search cases" /></label>
        <div className="k-seg" id="case-filters" role="group" aria-label="Filter cases">
          {FILTERS.filter((f) => f.key === 'all' || counts[f.key] > 0 || f.key === filter).map((f) => (
            <button key={f.key} type="button" data-filter={f.key} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}<small>{counts[f.key]}</small></button>
          ))}
        </div>
      </div>
      <div className="k-list-body" id="case-list" onKeyDown={onKeyDown}>
        {rows.map((c) => (
          <button key={c.case_id} type="button" className="k-row case-row" data-case-id={c.case_id} aria-current={c.case_id === selectedId ? 'true' : undefined} onClick={() => onSelect(c.case_id)}>
            <span className={'k-dot ' + statusTone(c.status)} aria-hidden="true" />
            <strong>{c.payee_name}</strong>
            <b>{inr(c.amount)}</b>
            <em>{statusLabel(c.status)}</em>
            <em>{c.status === 'held' ? <HoldCd hold={holdDeadline(c, policy)} /> : <Age iso={c.created_at} />}</em>
          </button>
        ))}
        {!rows.length && <p className="k-empty">No cases match.</p>}
      </div>
    </section>
  );
}
