'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import PatternBars from '@/components/charts/PatternBars';
import { plural } from '@/components/charts/parts';
import Count from '@/components/ui/Count';
import { HoldCd } from '@/components/OpsBits';
import { call, ensureDemo } from '@/lib/api';
import { EVENT_LABEL, fmtClock, holdDeadline, inr, inrCompact, pretty, statusLabel, statusTone, typologyRowLabel } from '@/lib/ops';

const caseHref = (c) => '/cases?case=' + encodeURIComponent(c.case_id);

function Row({ c, policy }) {
  return (
    <Link href={caseHref(c)}>
      <span className={'k-dot ' + statusTone(c.status)} aria-hidden="true" />
      <span><strong>{c.payee_name}</strong><em>{typologyRowLabel(c.typology)}, from {c.user_name}</em></span>
      <b>{inr(c.amount)}</b>
      <span className={'v3-pill ' + statusTone(c.status)}>{c.status === 'held' ? <HoldCd hold={holdDeadline(c, policy)} /> : statusLabel(c.status)}</span>
    </Link>
  );
}

export default function CommandCentre() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      // the dashboard only carries the latest few cases, so the queue reads the full list
      const [d, all] = await Promise.all([call('/api/ops/dashboard'), call('/api/cases?limit=200')]);
      setData({ ...d, cases: all.cases || d.cases }); setError(''); return d;
    }
    catch (e) { setError(e.message); return null; }
  }, []);

  useEffect(() => {
    load().then(async (d) => { if (d && !d.cases?.length && await ensureDemo()) load(); });
    const tick = () => { if (!document.hidden) load(); };
    const timer = setInterval(tick, 10000);
    window.addEventListener('kavach:data', tick);
    return () => { clearInterval(timer); window.removeEventListener('kavach:data', tick); };
  }, [load]);

  const cases = data?.cases || [];
  const policy = data?.summary?.policy;
  const kpis = data?.summary?.kpis || {};
  const urgent = cases.filter((c) => c.status === 'held' || c.status === 'blocked').sort((a, b) => (b.status === 'held') - (a.status === 'held') || b.amount - a.amount);
  const recent = cases.filter((c) => !urgent.includes(c)).slice(0, 5);
  const rings = (data?.graph?.top_rings || []).slice(0, 3);

  return (
    <main className="v3-page">
      <PageHeader title="Command centre" actions={<Link className="v3-btn v3-btn-primary" href="/cases">Open case desk</Link>}>
        {!data ? 'Loading today’s payments.' : urgent.length ? urgent.length + (urgent.length === 1 ? ' payment needs' : ' payments need') + ' a decision.' : 'Nothing needs a decision right now.'}
      </PageHeader>
      {error && <div className="v3-error" role="alert"><Icon name="alert" /><span>{error}</span></div>}
      {!data && !error && <div className="v3-skel" style={{ height: 480 }} aria-busy="true" />}
      {data && (
        <>
          <section className="v3-kpis ch-kpis" aria-label="Today">
            {[['shield', 'Payments checked', kpis.payments_screened || 0, 'Before any money moved'],
              ['lock', 'Money kept safe', inrCompact(kpis.value_protected), 'Of ' + inrCompact(kpis.value_screened) + ' checked'],
              ['shield-alert', 'Scams stopped', kpis.threats_detected || 0, 'Held or blocked, of ' + plural(kpis.payments_screened, 'payment')],
              ['clock', 'On hold now', kpis.active_holds || 0, 'Waiting for a decision']].map(([icon, label, value, cap]) => (
              <div key={label} className="v3-kpi"><span className="k-tile"><Icon name={icon} /></span><span className="v3-kpi-label">{label}</span><div className="v3-kpi-value"><Count>{typeof value === 'number' ? value.toLocaleString('en-IN') : value}</Count></div><p className="v3-kpi-cap">{cap}</p></div>
            ))}
          </section>
          {data.chain_valid === false && <div className="v3-error" role="alert" style={{ marginTop: 16 }}><Icon name="alert" /><span>The audit trail failed its integrity check. Do not rely on it until it has been investigated.</span><Link href="/audit">Open audit trail</Link></div>}
          <div className="v3-grid" style={{ marginTop: 16 }}>
            <div className="v3-col">
              <section className="v3-card" aria-labelledby="queue-h">
                <div className="v3-card-head"><h3 id="queue-h">Needs attention</h3>{urgent.length > 6 && <Link href="/cases">See all {urgent.length}</Link>}</div>
                <div className="k-queue" id="attention-queue">{urgent.slice(0, 6).map((c) => <Row key={c.case_id} c={c} policy={policy} />)}</div>
                {!urgent.length && <div className="k-empty"><Icon name="shield-check" /><h3>All clear</h3><p>Held and blocked payments will appear here.</p></div>}
              </section>
              {recent.length > 0 && <section className="v3-card" aria-labelledby="recent-h"><div className="v3-card-head"><h3 id="recent-h">Recently checked</h3><Link href="/cases">All cases</Link></div><div className="k-queue">{recent.map((c) => <Row key={c.case_id} c={c} policy={policy} />)}</div></section>}
            </div>
            <div className="v3-col">
              <section className="v3-card" aria-labelledby="pat-h">
                <div className="v3-card-head"><div><h3 id="pat-h">Scam patterns</h3><p>Ranked by value</p></div><Link href="/analytics">Analytics</Link></div>
                <PatternBars patterns={data.summary?.typologies} limit={5} table={false} />
              </section>
              <section className="v3-card" aria-labelledby="ring-h">
                <div className="v3-card-head"><h3 id="ring-h">Linked account rings</h3><Link href="/graph">Trust graph</Link></div>
                {rings.map((r) => <Link key={r.id || r.name} href="/graph" className="v3-ring"><span><Icon name="network" /></span><div><strong>{r.name}</strong><em>{r.accounts || 0} accounts, {r.reported_accounts || 0} reported, {inrCompact(r.value_at_risk)} at risk</em></div></Link>)}
              </section>
              <section className="v3-card" aria-labelledby="log-h">
                <div className="v3-card-head"><h3 id="log-h">Latest activity</h3><Link href="/audit">Audit trail</Link></div>
                <ol className="k-feed">{(data.audit?.events || []).slice(0, 6).map((e) => <li key={e.seq}><time dateTime={e.ts}>{fmtClock(e.ts)}</time><span>{EVENT_LABEL[e.type] || pretty(e.type)}</span></li>)}</ol>
              </section>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
