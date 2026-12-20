'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';

const inr = (v) => '₹' + Number(v || 0).toLocaleString('en-IN');
const compact = (v) => {
  const n = Number(v || 0);
  if (n >= 10000000) return '₹' + (n / 10000000).toFixed(1) + ' Cr';
  if (n >= 100000) return '₹' + (n / 100000).toFixed(2) + ' L';
  if (n >= 1000) return '₹' + (n / 1000).toFixed(1) + 'k';
  return '₹' + n.toLocaleString('en-IN');
};
const pct = (v) => Math.round(Number(v || 0) * 100) + '%';

const STATUS = {
  released: ['Released', 'is-ok'],
  held: ['On hold', 'is-amber'],
  blocked: ['Blocked', 'is-red'],
  in_review: ['In review', 'is-blue'],
  cancelled_hold: ['Hold cancelled', 'is-ok'],
  released_after_hold: ['Released', 'is-ok'],
  reported: ['Reported', 'is-red'],
};

const TYP = {
  digital_arrest: 'Digital arrest',
  kyc_remote_access: 'Fake KYC / remote',
  task_reward: 'Task / reward',
  investment: 'Investment / job',
  impersonation: 'Impersonation',
  biller_spoof: 'Biller spoof',
  unknown: 'Unclassified',
};

const EV = {
  payment_assessed: 'Assessed',
  check_started: 'Check started',
  answer_scored: 'Answer scored',
  decision: 'Decision',
  guardrail_blocked: 'Guardrail block',
  case_resolved: 'Resolved',
  case_updated: 'Updated',
  trusted_contact_alerted: 'Alert sent',
  case_brief_generated: 'Brief',
  trust_council_run: 'Council',
  demo_seeded: 'Seeded',
};

function barTone(i, typ) {
  if (/digital|kyc|imperson/.test(typ || '')) return 'is-red';
  if (/task|invest/.test(typ || '')) return 'is-amber';
  return i === 0 ? '' : 'is-navy';
}

export default function CommandCentre() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const seededRef = useRef(false);

  const load = useCallback(async (quiet) => {
    if (!quiet) setLoading(true);
    try {
      const r = await fetch('/api/ops/dashboard', { cache: 'no-store' });
      if (!r.ok) throw new Error('Could not load dashboard (' + r.status + ')');
      const d = await r.json();
      if ((!d.cases || d.cases.length === 0) && !seededRef.current && !quiet) {
        seededRef.current = true;
        const sr = await fetch('/api/demo/seed', { method: 'POST' });
        if (sr.ok) {
          const d2 = await fetch('/api/ops/dashboard', { cache: 'no-store' }).then((x) => x.json());
          setData(d2);
          setUpdatedAt(new Date());
          setError('');
          return;
        }
      }
      setData(d);
      setUpdatedAt(new Date());
      setError('');
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
  }, [load]);

  async function seed() {
    setBusy('seed');
    setToast('');
    try {
      const r = await fetch('/api/demo/seed', { method: 'POST' });
      if (!r.ok) throw new Error('Seed failed (' + r.status + ')');
      await load(true);
      setToast('Demo portfolio seeded with 6 sample cases.');
    } catch (e) {
      setToast(String(e.message || e));
    } finally {
      setBusy('');
      setTimeout(() => setToast(''), 2800);
    }
  }

  const kpis = data?.summary?.kpis || {};
  const cases = data?.cases || [];
  const graph = data?.graph || {};
  const typ = (data?.summary?.typologies || []).slice(0, 5);
  const events = data?.audit?.events || [];
  const provider = data?.health?.llm || {};
  const policy = data?.summary?.policy || {};
  const maxTyp = Math.max(...typ.map((t) => t.count || 0), 1);
  const largest = useMemo(
    () => [...cases].sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))[0],
    [cases]
  );

  return (
    <main className="v3-page">
      <section className="v3-hero">
        <p className="eyebrow">Pre-payment trust layer · Command Centre</p>
        <h1>
          Stop the scam, <em>not the payment.</em>
        </h1>
        <p className="v3-hero-lede">
          Genuine UPI payments clear in milliseconds. High-risk transfers pause for a guided
          safety check, a six-specialist review, and a deterministic policy decision — backed by
          tamper-evident proof.
        </p>
        <div className="v3-hero-actions">
          <Link className="v3-btn v3-btn-primary" href="/cases">
            <Icon name="doc" /> Open Case Desk
          </Link>
          <Link className="v3-btn v3-btn-ghost" href="/customer">
            <Icon name="user" /> Preview customer flow
          </Link>
          <button
            type="button"
            className="v3-btn v3-btn-ghost"
            onClick={seed}
            disabled={busy === 'seed'}
          >
            <Icon name="spark" /> {busy === 'seed' ? 'Loading…' : 'Load sample portfolio'}
          </button>
        </div>
      </section>

      {error && (
        <div className="v3-error" role="alert" style={{ marginTop: 14 }}>
          <Icon name="alert" />
          <span>{error} — make sure the FastAPI backend is running on port 8000.</span>
        </div>
      )}

      <section className="v3-section" aria-label="Key metrics">
        {loading && !data ? (
          <div className="v3-kpis">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="v3-skel v3-skel-kpi" />
            ))}
          </div>
        ) : (
          <div className="v3-kpis">
            {[
              ['Payments screened', (kpis.payments_screened || 0).toLocaleString('en-IN'), '', 'Evaluated before settlement'],
              ['Value protected', compact(kpis.value_protected), 'is-teal', 'Blocked transfers & cancelled holds'],
              ['Threats intercepted', (kpis.threats_detected || 0).toLocaleString('en-IN'), 'is-amber', 'Paused or blocked by policy'],
              ['Active holds', (kpis.active_holds || 0).toLocaleString('en-IN'), kpis.active_holds ? 'is-amber' : '', 'Awaiting analyst or payer review'],
            ].map(([label, value, tone, cap], i) => (
              <article key={label} className="v3-kpi">
                <div className="v3-kpi-top">
                  <span className="v3-kpi-label">{label}</span>
                  <span className="v3-kpi-idx">0{i + 1}</span>
                </div>
                <div className={'v3-kpi-value ' + tone}>{value}</div>
                <p className="v3-kpi-cap">{cap}</p>
              </article>
            ))}
          </div>
        )}

        <div className="v3-strip">
          <span className="v3-strip-item">
            <Icon name="network" />
            <span>
              <strong>{graph.nodes || 0}</strong> entities ·{' '}
              <strong>{graph.rings || 0}</strong> linked rings
            </span>
          </span>
          <span className="v3-strip-item">
            <Icon name="link" />
            <span>
              Evidence chain:{' '}
              <strong>{data?.chain_valid ? 'Verified' : data ? 'Attention required' : 'Checking'}</strong> (
              {data?.audit?.count ?? 0} records)
            </span>
          </span>
          <span className="v3-strip-item">
            <Icon name="bot" />
            <span>
              {provider.mode === 'offline'
                ? 'Deterministic mode'
                : provider.mode === 'direct'
                ? 'Live AI connected'
                : 'Connecting to engine'}
            </span>
          </span>
          <span className="v3-strip-item">
            <Icon name="clock" />
            <span>
              {updatedAt
                ? 'Live · ' + updatedAt.toLocaleTimeString('en-IN', { hour12: false })
                : 'Connecting…'}
            </span>
          </span>
          <Link className="v3-strip-link" href="/verify">
            Run verification →
          </Link>
        </div>
      </section>

      <div className="v3-grid" style={{ marginTop: 18 }}>
        <div className="v3-col">
          <section className="v3-card" aria-labelledby="pipeline-h">
            <div className="v3-card-head">
              <div>
                <h3 id="pipeline-h">Recent cases</h3>
                <p>Click any row to open that case in the Case Desk</p>
              </div>
              <Link href="/cases">View all →</Link>
            </div>
            {loading && !data ? (
              [0, 1, 2, 3].map((i) => <div key={i} className="v3-skel v3-skel-row" />)
            ) : cases.length === 0 ? (
              <div className="v3-state">
                <p>No active cases. Load the sample portfolio to inspect representative UPI risk scenarios.</p>
                <button
                  type="button"
                  className="v3-btn v3-btn-primary v3-btn-sm"
                  onClick={seed}
                  disabled={busy === 'seed'}
                >
                  <Icon name="spark" /> Load sample portfolio
                </button>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="v3-table">
                  <thead>
                    <tr>
                      <th>Payee</th>
                      <th>Amount</th>
                      <th>Risk</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {cases.slice(0, 6).map((c) => {
                      const st = STATUS[c.status] || [c.status, 'is-gray'];
                      return (
                        <tr key={c.case_id}>
                          <td>
                            <Link
                              href={'/cases?case=' + encodeURIComponent(c.case_id)}
                              className="v3-row-link"
                            >
                              <strong>{c.payee_name}</strong>
                            </Link>
                            <div className="v3-mono">
                              {c.user_name} · {TYP[c.typology] || 'Unclassified'}
                            </div>
                          </td>
                          <td>
                            <span className="v3-amount">{inr(c.amount)}</span>
                          </td>
                          <td>
                            <span className="v3-amount">{pct(c.risk_score)}</span>
                          </td>
                          <td>
                            <span className={'v3-pill ' + st[1]}>{st[0]}</span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <Link
                              className="v3-btn v3-btn-outline v3-btn-sm"
                              href={'/cases?case=' + encodeURIComponent(c.case_id)}
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {largest && (
              <p className="v3-mono" style={{ margin: '12px 0 0' }}>
                Largest case:{' '}
                <Link
                  href={'/cases?case=' + encodeURIComponent(largest.case_id)}
                  style={{ color: 'var(--st-teal-deep)', textDecoration: 'none', fontWeight: 600 }}
                >
                  {largest.payee_name}
                </Link>{' '}
                · {inr(largest.amount)} · {pct(largest.risk_score)} risk
              </p>
            )}
          </section>

          <section className="v3-card v3-card-dark" aria-labelledby="graph-h">
            <div className="v3-card-head">
              <div>
                <h3 id="graph-h">Trust Graph snapshot</h3>
                <p>Shared devices, mule hubs and linked scam rings behind the scores</p>
              </div>
              <Link href="/graph">Explore graph →</Link>
            </div>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 14 }}>
              {[
                ['Entities', graph.nodes || 0],
                ['Edges', graph.edges || 0],
                ['Fraud rings', graph.rings || 0],
                ['Value at risk', compact(graph.value_at_risk || 0)],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="v3-mono">{k}</div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      letterSpacing: '-.02em',
                      fontVariantNumeric: 'tabular-nums',
                      marginTop: 2,
                    }}
                  >
                    {v}
                  </div>
                </div>
              ))}
            </div>
            {(graph.top_rings || []).slice(0, 3).map((r, i) => (
              <div
                key={r.id || i}
                className="v3-ring"
                style={{ borderColor: 'rgba(255,255,255,.1)' }}
              >
                <span style={{ background: 'rgba(220,82,91,.2)', color: '#ffb0b6' }}>
                  <Icon name="target" />
                </span>
                <div>
                  <strong style={{ color: '#fff' }}>{r.name}</strong>
                  <em style={{ color: 'rgba(232,237,245,.68)' }}>
                    {r.accounts || 0} accounts · {r.reported_accounts || 0} reported ·{' '}
                    {compact(r.value_at_risk || 0)} at risk
                  </em>
                </div>
                <span className="v3-pill is-red">{r.risk_label || 'risk'}</span>
              </div>
            ))}
          </section>
        </div>

        <div className="v3-col">
          <section className="v3-card" aria-labelledby="lens-h">
            <div className="v3-card-head">
              <div>
                <h3 id="lens-h">Top scam patterns</h3>
                <p>Matched across flagged cases</p>
              </div>
              <Link href="/analytics">Analytics →</Link>
            </div>
            {typ.length === 0 ? (
              <p className="v3-state" style={{ padding: '14px 8px' }}>
                No typology data yet.
              </p>
            ) : (
              <div className="v3-bar-list">
                {typ.map((t, i) => (
                  <div key={t.typology} className="v3-bar-row">
                    <div className="v3-bar-top">
                      <span>{t.label || TYP[t.typology] || t.typology}</span>
                      <b>
                        {t.count} · {compact(t.value)}
                      </b>
                    </div>
                    <div className="v3-bar-track">
                      <span
                        className={barTone(i, t.typology)}
                        style={{ width: Math.max(8, Math.round((t.count / maxTyp) * 100)) + '%' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="v3-card" aria-labelledby="evidence-h">
            <div className="v3-card-head">
              <div>
                <h3 id="evidence-h">Recent audit trail</h3>
                <p>Hash-chained decision log</p>
              </div>
              <Link href="/audit">Full trail →</Link>
            </div>
            {events.length === 0 ? (
              <p className="v3-state" style={{ padding: '14px 8px' }}>
                No audit events yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {events.slice(0, 5).map((e) => (
                  <div
                    key={e.seq}
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      fontSize: 12.5,
                    }}
                  >
                    <span className="v3-mono" style={{ width: 34, flex: 'none' }}>
                      #{e.seq}
                    </span>
                    <span
                      className={
                        'v3-pill ' +
                        (/guardrail|block|alert/.test(e.type)
                          ? 'is-red'
                          : /decision|resolved/.test(e.type)
                          ? 'is-ok'
                          : 'is-gray')
                      }
                    >
                      {EV[e.type] || e.type}
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: 'var(--st-muted)',
                      }}
                    >
                      {e.summary}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="v3-card">
            <div className="v3-card-head">
              <div>
                <h3>Policy snapshot</h3>
                <p>Deterministic thresholds enforced in code</p>
              </div>
              <Link href="/health">Health →</Link>
            </div>
            <div style={{ display: 'grid', gap: 9 }}>
              {[
                ['Release below', policy.release_below != null ? pct(policy.release_below) : '—'],
                ['Hold range', policy.release_below != null && policy.block_above != null ? pct(policy.release_below) + ' – ' + pct(policy.block_above) : '—'],
                ['Block at or above', policy.block_above != null ? pct(policy.block_above) : '—'],
                ['Guardrail blocks', String(kpis.guardrail_blocks ?? 0)],
                ['Trusted-contact alerts', String(kpis.active_alerts ?? 0)],
              ].map(([k, v]) => (
                <div
                  key={k}
                  style={{
                    display: 'flex',
                    gap: 10,
                    justifyContent: 'space-between',
                    fontSize: 12.5,
                    borderBottom: '1px solid #eef0f3',
                    paddingBottom: 8,
                  }}
                >
                  <span style={{ color: 'var(--st-muted)' }}>{k}</span>
                  <span style={{ fontWeight: 600, color: 'var(--st-primary)', fontVariantNumeric: 'tabular-nums' }}>
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <footer className="v3-foot">
        <p>
          <strong>Kavach Trust OS</strong> · Simulated UPI environment. Policy decisions are
          deterministic; no real funds move.
        </p>
        <div>
          <Link href="/judge">Evaluation &amp; Proof</Link>
          <Link href="/copilot">Ask Kavach AI</Link>
          <a href="/api/audit/export?limit=500" target="_blank" rel="noopener">
            Export Evidence ↗
          </a>
        </div>
      </footer>
      {toast && (
        <div className="v3-global-toast" role="status">
          {toast}
        </div>
      )}
    </main>
  );
}
