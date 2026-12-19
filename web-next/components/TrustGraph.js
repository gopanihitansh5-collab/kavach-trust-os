'use client';
import Link from 'next/link';
import Icon from '@/components/Icon';

/**
 * Trust graph: a compact, deterministic node-link view of the beneficiary
 * intelligence used by the risk model and Trust Council.
 *   Kamla (payer) ──► payee ──► unrelated payers in 24h
 *                         ├──► account age
 *                         ├──► prior fraud reports
 *                         └──► repeat-beneficiary evidence
 * No external graph library; SVG only, accessible labels, no layout jitter.
 */
export default function TrustGraph({ trust }) {
  const b = (trust && trust.beneficiary) || null;
  const g = (trust && trust.graph) || {};
  if (!b) {
    return (
      <div className="cx-graph-empty">
        <Icon name="graph" />
        <p>Run a payment to see the beneficiary graph: payer → payee → payer diversity, account age, prior reports and repeat-payment history.</p>
      </div>
    );
  }
  const level = String(b.trust_level || 'unknown');
  const tone = level === 'trusted' || level === 'established' ? 'ok' : level === 'high_risk' ? 'danger' : 'gold';
  const payers = Math.max(0, Number(b.distinct_payers_24h || 0));
  const reports = Math.max(0, Number(b.fraud_reports || 0));
  const age = Math.max(0, Number(b.age_days || 0));
  const mule = Number(g.mule_score || 0);
  // deterministic fan of small payer nodes
  const fan = Array.from({ length: 6 }, (_, i) => {
    const active = i < Math.min(6, payers);
    const angle = (-52 + i * 21) * (Math.PI / 180);
    const r = 52;
    return { x: 258 + Math.cos(angle) * r, y: 88 + Math.sin(angle) * r, active, i };
  });
  const edge = tone === 'danger' ? '#c2410c' : tone === 'gold' ? '#c9821f' : '#1f6f5c';
  return (
    <div className="cx-graph" data-testid="trust-graph" data-level={level}>
      <svg viewBox="0 0 340 190" role="img" aria-label={'Beneficiary graph for ' + (b.name || 'payee') + ': trust level ' + level + ', ' + payers + ' unrelated payers in 24 hours, account age ' + age + ' days, ' + reports + ' prior fraud reports, mule-likeness ' + Math.round(mule * 100) + ' percent.'}>
        <defs>
          <marker id="cx-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill={edge} /></marker>
        </defs>
        {/* payer */}
        <circle cx="34" cy="94" r="19" fill="#122b52" />
        <text x="34" y="98" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fffdf7">K</text>
        <text x="34" y="128" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#576073">KAMLA</text>
        {/* payer -> payee */}
        <path d="M54 94 C86 94 96 94 124 94" fill="none" stroke={edge} strokeWidth="1.8" strokeDasharray="4 3" markerEnd="url(#cx-arrow)" />
        {/* payee */}
        <circle cx="150" cy="94" r="26" fill="#fffdf7" stroke={edge} strokeWidth="2.4" />
        <circle cx="150" cy="94" r="20" fill={edge} opacity=".12" />
        <text x="150" y="91" textAnchor="middle" fontSize="7" fontWeight="800" fill="#10203a">PAYEE</text>
        <text x="150" y="101" textAnchor="middle" fontSize="6.5" fill="#576073">{(b.name || '').slice(0, 13)}</text>
        {/* payee -> fan of payers */}
        {fan.map((p) => (
          <g key={p.i} opacity={p.active ? 1 : 0.28}>
            <path d={'M' + 173 + ' 94 C' + 196 + ' 94 ' + (p.x - 12) + ' ' + p.y + ' ' + (p.x - 7) + ' ' + p.y} fill="none" stroke={p.active ? '#c9821f' : '#c8b99e'} strokeWidth="1.1" />
            <circle cx={p.x} cy={p.y} r="5.5" fill={p.active ? '#f6e3bf' : '#efe6d4'} stroke={p.active ? '#c9821f' : '#c8b99e'} strokeWidth="1" />
            <circle cx={p.x} cy={p.y} r="1.8" fill={p.active ? '#c9821f' : '#c8b99e'} />
          </g>
        ))}
        <text x="282" y="152" textAnchor="middle" fontSize="7" fontWeight="700" fill={payers >= 10 ? '#a6341b' : '#576073'}>{payers >= 10 ? payers + ' UNRELATED PAYERS / 24H' : payers + ' payer(s) / 24h'}</text>
        {/* age + reports callouts */}
        <g>
          <rect x="60" y="148" width="76" height="28" rx="7" fill={age < 30 ? '#f9e0d7' : '#f7f2e7'} stroke={age < 30 ? '#efc4b6' : '#e9dfcc'} />
          <text x="98" y="160" textAnchor="middle" fontSize="6" fontWeight="800" fill="#576073">ACCOUNT AGE</text>
          <text x="98" y="170" textAnchor="middle" fontSize="9" fontWeight="800" fill={age < 30 ? '#a6341b' : '#10203a'}>{age} days</text>
        </g>
        <g>
          <rect x="206" y="160" width="78" height="26" rx="7" fill={reports > 0 ? '#f9e0d7' : '#dcefe7'} stroke={reports > 0 ? '#efc4b6' : '#b7ddcf'} />
          <text x="245" y="171" textAnchor="middle" fontSize="6" fontWeight="800" fill="#576073">PRIOR REPORTS</text>
          <text x="245" y="181" textAnchor="middle" fontSize="9" fontWeight="800" fill={reports > 0 ? '#a6341b' : '#1f6f5c'}>{reports}</text>
        </g>
        <text x="34" y="150" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#576073">PAYER</text>
        <text x="150" y="40" textAnchor="middle" fontSize="6.5" fontWeight="800" fill={edge}>{level.toUpperCase().replace('_', ' ')} · {b.trust_score || 0}/100</text>
        <path d="M150 68 L150 58" stroke={edge} strokeWidth="1.2" />
      </svg>
      <div className="cx-graph-foot">
        <span className={'cx-graph-pill tone-' + tone}><span className="cx-dot" /> {level.replace('_', ' ')} beneficiary</span>
        <span className="cx-graph-meta">mule-likeness <strong>{Math.round(mule * 100)}%</strong></span>
        <span className="cx-graph-meta">{b.paid_before ? 'paid before' : 'never paid before'}</span>
      </div>
      <p className="cx-graph-note">{b.summary}</p>
      {b.vpa ? (
        <Link className="cx-graph-link" href={'/graph?vpa=' + encodeURIComponent(b.vpa)}>Open the full network for this payee →</Link>
      ) : null}
    </div>
  );
}
