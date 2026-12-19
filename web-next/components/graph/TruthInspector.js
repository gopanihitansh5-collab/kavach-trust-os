'use client';
import Link from 'next/link';
import {
  inr,
  inrCompact,
  pct,
  ringColor,
  riskLabelFor,
  riskPercent,
  riskTone,
  roleLabel,
  statusLabel,
  statusTone,
  trustLabel,
  trustTone,
} from '@/components/graph/graphModel';

function Badge({ tone = 'neutral', children }) {
  return <span className={`tg-badge tg-badge-${tone}`}>{children}</span>;
}

function Readout({ label, value, danger, sub }) {
  return (
    <div className={'tg-readout' + (danger ? ' is-danger' : '')}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub ? <em>{sub}</em> : null}
    </div>
  );
}

function FileHead({ eyebrow, title, sublabel, onClear, pills, roleNote }) {
  return (
    <div className="tg-file-head">
      <div className="tg-file-head-main">
        <p className="tg-eyebrow">{eyebrow}</p>
        <h2 className="tg-file-title">{title}</h2>
        {sublabel && <p className="tg-file-sub">{sublabel}</p>}
        {pills && pills.length > 0 && <div className="tg-pills-row">{pills}</div>}
        {roleNote && <p className="tg-role-note">{roleNote}</p>}
      </div>
      <button type="button" className="tg-close" aria-label="Clear selection" title="Clear selection" onClick={onClear}>
        ×
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ case banner */

function CaseBanner({ caseData }) {
  if (!caseData) return null;
  const c = caseData.case || {};
  const caseId = caseData.case_id || c.case_id || '—';
  const status = c.status || '';
  const payeeName = c.payee_name || (caseData.focus && caseData.focus.label) || 'Case payee';
  const risk = Number(c.risk_score);
  return (
    <section className="tg-case" aria-label="Case context">
      <div className="tg-case-top">
        <div>
          <p className="tg-eyebrow">Case context</p>
          <h2 className="tg-case-title">{payeeName}</h2>
          <p className="tg-case-id">{caseId}</p>
        </div>
        <div className="tg-case-pills">
          {status && <Badge tone={statusTone(status)}>{statusLabel(status)}</Badge>}
          {isFinite(risk) && <Badge tone={risk >= 0.75 ? 'danger' : risk >= 0.45 ? 'warn' : 'ok'}>Risk {Math.round(risk * 100)}%</Badge>}
        </div>
      </div>
      <div className="tg-case-meta">
        <span><em>Amount</em><strong>{inr(c.amount)}</strong></span>
        <span><em>Payee VPA</em><strong>{c.payee_vpa || caseData.focus_vpa || '—'}</strong></span>
      </div>
      {caseData.narrative && <p className="tg-case-narrative">{caseData.narrative}</p>}
      {Array.isArray(caseData.evidence) && caseData.evidence.length > 0 && (
        <div className="tg-case-block">
          <p className="tg-sec-h">Evidence</p>
          <ul className="tg-case-list">
            {caseData.evidence.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {Array.isArray(caseData.paths) && caseData.paths.length > 0 && (
        <div className="tg-case-block">
          <p className="tg-sec-h">Evidence paths</p>
          <ul className="tg-case-list">
            {caseData.paths.map((p, i) => (
              <li key={i}>
                {p.label || `${p.from || ''} → ${p.to_label || p.to || ''}`}
                {p.hops != null && <span className="tg-path-hops"> · {p.hops} hop{p.hops === 1 ? '' : 's'}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link className="btn btn-gold btn-sm btn-block tg-action-link" href="/">Open in Trust Operations →</Link>
    </section>
  );
}

/* ------------------------------------------------------------------ default view */

function DefaultView({ data, onSelectRing }) {
  const nodes = (data && data.nodes) || [];
  const edges = (data && data.edges) || [];
  const rings = (data && data.rings) || [];
  const stats = (data && data.stats) || {
    nodes: nodes.length,
    edges: edges.length,
    rings: rings.length,
    reported_payees: nodes.filter((n) => n.type === 'payee' && n.reported).length,
    unreported_in_rings: nodes.filter((n) => n.type === 'payee' && n.ring_id && !n.reported).length,
    value_at_risk: rings.reduce((sum, r) => sum + (Number(r.value_at_risk) || 0), 0),
  };

  const nodeLegend = [
    ['sw-customer-paper', 'Customer'],
    ['sw-payee-ok', 'Payee · trusted'],
    ['sw-payee-new', 'Payee · new'],
    ['sw-payee-risk', 'Payee · high risk'],
    ['sw-device-paper', 'Shared handset'],
    ['sw-cohort-paper', 'Payer cohort'],
  ];
  const edgeLegend = [
    ['sw-edge-payment', 'Payment'],
    ['sw-edge-mule', 'Cash-out / layering'],
    ['sw-edge-device', 'Shared handset link'],
    ['sw-edge-risk', 'Reported payee'],
  ];

  return (
    <>
      <section className="tg-card">
        <div className="tg-card-head">
          <div>
            <p className="tg-eyebrow">Inspector</p>
            <h2 className="tg-card-title">Network view</h2>
          </div>
          <span className="tg-card-meta">{stats.nodes || nodes.length} entities · {stats.edges || edges.length} links</span>
        </div>

        <div className="tg-section">
          <p className="tg-sec-h">Rings detected · {rings.length}</p>
          {rings.length === 0 && <p className="tg-empty-line">No fraud rings detected in this network.</p>}
          <div className="tg-rings">
            {rings.map((r, i) => {
              const color = ringColor(r.id, i);
              const label = riskLabelFor(r);
              return (
                <article key={r.id} className="tg-ring-card" style={{ '--ring-color': color }}>
                  <div className="tg-ring-top">
                    <h3>{r.name}</h3>
                    <span className={`tg-risk tg-risk-${riskTone(label)}`}>{label} {riskPercent(r.risk)}%</span>
                  </div>
                  <p className="tg-ring-type">{r.typology_label || r.typology || 'Fraud ring'}</p>
                  <p className="tg-ring-meta">
                    {r.accounts} accounts · {r.payers_24h} payers/24h · {inr(r.value_at_risk)} at risk
                  </p>
                  <p className="tg-ring-summary">{r.summary}</p>
                  <button type="button" className="tg-linkbtn" onClick={() => onSelectRing(r.id)}>
                    Inspect ring →
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="tg-card">
        <p className="tg-sec-h">Legend</p>
        <div className="tg-legend-grid">
          {nodeLegend.map(([cls, label]) => (
            <span key={label} className="tg-legend-item">
              <i className={`sw ${cls}`} />
              {label}
            </span>
          ))}
          {edgeLegend.map(([cls, label]) => (
            <span key={label} className="tg-legend-item">
              <i className={`sw ${cls}`} />
              {label}
            </span>
          ))}
        </div>
      </section>

      <section className="tg-card">
        <p className="tg-sec-h">How to read this</p>
        <ul className="tg-howto">
          <li>Circle size = distinct payers in 24h</li>
          <li>Dashed red edges = money moving between accounts / cash-out</li>
          <li>Diamonds = handset fingerprints shared by accounts</li>
        </ul>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ payee file */

function PayeeFile({ node, data, nodeById, ringById, onSelectNode, onSelectRing, onClear, caseData }) {
  const edges = (data && data.edges) || [];
  const nodes = (data && data.nodes) || [];
  const payeesByVpa = new Map(nodes.filter((n) => n.type === 'payee' && n.vpa).map((n) => [n.vpa, n]));
  const ring =
    (node.ring_id && ringById.get(node.ring_id)) ||
    (Array.isArray(node.ring_ids) ? node.ring_ids.map((id) => ringById.get(id)).find(Boolean) : null) ||
    null;

  const why = [];
  if (node.reported) why.push(`${Math.max(1, Number(node.fraud_reports) || 1)} prior fraud report(s)`);
  if ((Number(node.payers_24h) || 0) >= 10) why.push(`${node.payers_24h} unrelated payers in 24h (mule pattern)`);
  if (node.age_days != null && Number(node.age_days) < 30) why.push(`Account only ${node.age_days} days old`);

  const sharedEdges = edges.filter((e) => e.type === 'shared_device' && (e.source === node.id || e.target === node.id));
  for (const e of sharedEdges) {
    const devId = e.source === node.id ? e.target : e.source;
    const dev = nodeById.get(devId);
    if (!dev) continue;
    const otherVpas = (dev.owners || []).filter((v) => v !== node.vpa);
    const otherNames = otherVpas.map((v) => {
      const p = payeesByVpa.get(v);
      return p ? p.label : v;
    });
    why.push(`Shares handset ${dev.label} with ${otherNames.length ? otherNames.join(', ') : 'another account'}`);
  }

  for (const e of edges) {
    if (e.subtype !== 'cashout') continue;
    if (e.source === node.id) {
      const target = nodeById.get(e.target);
      why.push(`Forwards ${inr(e.amount)} to ${target ? target.label : e.target} (cash-out)`);
    } else if (e.target === node.id) {
      const source = nodeById.get(e.source);
      why.push(`Receives ${inr(e.amount)} from ${source ? source.label : e.source} (cash-out)`);
    }
  }

  const connEdges = edges
    .filter((e) => e.source === node.id || e.target === node.id)
    .slice()
    .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
    .slice(0, 8);

  const trustLvl = node.trust_level || 'unknown';
  const tl = trustTone(trustLvl);

  return (
    <section className="tg-card">
      <FileHead
        eyebrow="Payee file"
        title={node.label || node.vpa || node.id}
        sublabel={node.sublabel || node.vpa}
        onClear={onClear}
        roleNote={node.role_note}
        pills={[
          <Badge key="trust" tone={tl}>{trustLabel(trustLvl)}</Badge>,
          <span key="role" className="tg-chip-role">{roleLabel(node.role)}</span>,
          node.reported ? <Badge key="rep" tone="danger">Reported</Badge> : null,
          node.verified_merchant ? <Badge key="ver" tone="gold">Verified merchant</Badge> : null,
        ].filter(Boolean)}
      />

      <div className="tg-readouts">
        <Readout label="Mule score" value={pct(node.mule_score)} danger={(Number(node.mule_score) || 0) >= 0.4} />
        <Readout label="Trust score" value={`${node.trust_score != null ? node.trust_score : '—'}/100`} danger={(Number(node.trust_score) || 0) < 30} />
        <Readout label="Age (days)" value={node.age_days != null ? node.age_days : '—'} danger={node.age_days != null && Number(node.age_days) < 30} />
      </div>

      <div className="tg-metrics">
        <div className="tg-metric"><span>Payers in 24h</span><strong>{node.payers_24h != null ? node.payers_24h : '—'}</strong></div>
        <div className="tg-metric"><span>Fraud reports</span><strong className={(Number(node.fraud_reports) || 0) > 0 ? 'is-danger' : ''}>{node.fraud_reports != null ? node.fraud_reports : '—'}</strong></div>
        <div className="tg-metric"><span>Money in / out (24h)</span><strong>{inr(node.amount_in_24h)} / {inr(node.amount_out_24h)}</strong></div>
        <div className="tg-metric"><span>Verified merchant</span><strong>{node.verified_merchant ? 'Yes' : 'No'}</strong></div>
        <div className="tg-metric"><span>Paid before</span><strong>{node.paid_before ? 'Yes' : 'No'}</strong></div>
      </div>

      {ring && (
        <div className="tg-ring-block" style={{ '--ring-color': ringColor(ring.id, (data.rings || []).findIndex((r) => r.id === ring.id)) }}>
          <div className="tg-ring-block-top">
            <strong>{ring.name}</strong>
            <span className={`tg-risk tg-risk-${riskTone(riskLabelFor(ring))}`}>{riskLabelFor(ring)} {riskPercent(ring.risk)}%</span>
          </div>
          <p>{ring.summary}</p>
          <button type="button" className="tg-linkbtn" onClick={() => onSelectRing(ring.id)}>
            Inspect ring →
          </button>
        </div>
      )}

      <div className="tg-section">
        <p className="tg-sec-h">Why the network flags it</p>
        {why.length ? (
          <ul className="tg-why">
            {why.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        ) : (
          <p className="tg-empty-line">No strong network red flags on this account.</p>
        )}
      </div>

      <div className="tg-section">
        <p className="tg-sec-h">Connections · {connEdges.length}</p>
        {connEdges.length === 0 && <p className="tg-empty-line">No direct links in this view.</p>}
        <div className="tg-conns">
          {connEdges.map((e) => {
            const outgoing = e.source === node.id;
            const otherId = outgoing ? e.target : e.source;
            const other = nodeById.get(otherId);
            if (!other) return null;
            return (
              <button key={e.id} type="button" className="tg-conn" onClick={() => onSelectNode(otherId)}>
                <span className="tg-conn-arrow" aria-hidden="true">{outgoing ? '→' : '←'}</span>
                <span className="tg-conn-main">
                  <strong>{other.label || other.vpa || other.id}</strong>
                  <em>{e.label || e.note || (e.type === 'shared_device' ? 'shared handset' : e.type)}</em>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="tg-actions">
        {node.vpa && (
          <Link className="btn btn-outline btn-sm btn-block tg-action-link" href={'/customer?vpa=' + encodeURIComponent(node.vpa)}>
            Run a customer check on this payee →
          </Link>
        )}
        {caseData && (
          <Link className="btn btn-ink btn-sm btn-block tg-action-link" href="/">
            Open in Trust Operations →
          </Link>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ customer file */

function CustomerFile({ node, data, nodeById, onSelectNode, onClear }) {
  const edges = (data && data.edges) || [];
  const outEdges = edges.filter((e) => e.source === node.id && e.type === 'payment');
  const risky = outEdges.filter((e) => e.tone === 'risk').length;

  return (
    <section className="tg-card">
      <FileHead
        eyebrow="Customer file"
        title={node.label || node.id}
        sublabel={node.sublabel}
        onClear={onClear}
        pills={[
          <Badge key="role" tone="gold">Payer</Badge>,
          <Badge key="tone" tone="neutral">Customer</Badge>,
        ]}
      />

      <div className="tg-readouts tg-readouts-1">
        <Readout label="Paid out in 24h" value={inr(node.amount_out_24h)} />
      </div>

      {risky > 0 && (
        <p className="tg-warnline">
          {risky} risky payment{risky === 1 ? '' : 's'} in the last 24h
        </p>
      )}

      <div className="tg-section">
        <p className="tg-sec-h">Payments out · {outEdges.length}</p>
        <div className="tg-paylist">
          {outEdges.map((e) => {
            const target = nodeById.get(e.target);
            const tone = e.tone === 'risk' || e.tone === 'mule' ? 'risk' : e.tone === 'warn' ? 'warn' : 'legit';
            return (
              <button key={e.id} type="button" className="tg-payitem" onClick={() => target && onSelectNode(target.id)}>
                <i className={`tg-dot tg-dot-${tone}`} />
                <span className="tg-payitem-main">
                  <strong>{target ? target.label || target.vpa || target.id : e.target}</strong>
                  <em>{e.note || e.label || 'payment'}</em>
                </span>
                <span className="tg-payitem-amt">{inr(e.amount)}</span>
              </button>
            );
          })}
          {outEdges.length === 0 && <p className="tg-empty-line">No outgoing payments recorded.</p>}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ device file */

function DeviceFile({ node, data, onSelectNode, onClear }) {
  const nodes = (data && data.nodes) || [];
  const payeesByVpa = new Map(nodes.filter((n) => n.type === 'payee' && n.vpa).map((n) => [n.vpa, n]));
  const owners = Array.isArray(node.owners) ? node.owners : [];
  const count = owners.length || Number(node.degree) || 0;

  return (
    <section className="tg-card">
      <FileHead
        eyebrow="Handset fingerprint"
        title={node.label || node.id}
        sublabel={node.sublabel}
        onClear={onClear}
        pills={[
          <Badge key="type" tone="neutral">Shared handset</Badge>,
          node.ring_id ? <Badge key="ring" tone="warn">Ring device</Badge> : null,
        ].filter(Boolean)}
      />

      <div className="tg-section">
        <p className="tg-sec-h">Accounts on this handset · {owners.length}</p>
        <div className="tg-owners">
          {owners.map((vpa) => {
            const p = payeesByVpa.get(vpa);
            if (!p) {
              return (
                <span key={vpa} className="tg-owner tg-owner-static">
                  <strong>{vpa}</strong>
                </span>
              );
            }
            return (
              <button key={vpa} type="button" className="tg-owner" onClick={() => onSelectNode(p.id)}>
                <span className="tg-owner-main">
                  <strong>{p.label || p.vpa || p.id}</strong>
                  <em>{p.vpa}</em>
                </span>
                <Badge tone={trustTone(p.trust_level)}>{trustLabel(p.trust_level)}</Badge>
              </button>
            );
          })}
          {owners.length === 0 && <p className="tg-empty-line">No owner accounts recorded.</p>}
        </div>
      </div>

      <p className="tg-note">
        Linking {count} accounts through one handset is the strongest ring signal.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ cohort file */

function CohortFile({ node, data, nodeById, onSelectNode, onClear }) {
  const edges = (data && data.edges) || [];
  const outEdges = edges.filter((e) => e.source === node.id && e.type === 'payment');
  const totalCount = outEdges.reduce((sum, e) => sum + (Number(e.count) || 0), 0);
  const totalAmount = outEdges.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  return (
    <section className="tg-card">
      <FileHead
        eyebrow="Aggregated payers"
        title={node.label || 'Unrelated payers'}
        sublabel={node.sublabel}
        onClear={onClear}
        pills={[
          <Badge key="type" tone="gold">Cohort</Badge>,
          node.ring_id ? <Badge key="ring" tone="warn">In a ring</Badge> : null,
        ].filter(Boolean)}
      />

      <div className="tg-readouts tg-readouts-2">
        <Readout label="Total payers" value={`×${totalCount}`} />
        <Readout label="Total 24h flow" value={inrCompact(totalAmount)} sub={inr(totalAmount)} />
      </div>

      <div className="tg-section">
        <p className="tg-sec-h">Pays these accounts</p>
        <div className="tg-paylist">
          {outEdges.map((e) => {
            const target = nodeById.get(e.target);
            return (
              <button key={e.id} type="button" className="tg-payitem" onClick={() => target && onSelectNode(target.id)}>
                <span className="tg-payitem-count">×{e.count}</span>
                <span className="tg-payitem-main">
                  <strong>{target ? target.label || target.vpa || target.id : e.target}</strong>
                  <em>{e.label || 'aggregated payment'}</em>
                </span>
                <span className="tg-payitem-amt">{inr(e.amount)}</span>
              </button>
            );
          })}
          {outEdges.length === 0 && <p className="tg-empty-line">No outbound flows recorded.</p>}
        </div>
      </div>

      <p className="tg-note">
        Unnamed payers in the last 24h — shown as a crowd so the mule pattern is visible without 118 nodes.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ ring file */

function RingFile({ ring, data, onSelectNode, onClear, onFitRing }) {
  const nodes = (data && data.nodes) || [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const members = (ring.member_ids || []).map((id) => nodeById.get(id)).filter(Boolean);
  const color = ringColor(ring.id, (data.rings || []).findIndex((r) => r.id === ring.id));
  const label = riskLabelFor(ring);

  return (
    <section className="tg-card" style={{ '--ring-color': color }}>
      <div className="tg-file-head">
        <div className="tg-file-head-main">
          <p className="tg-eyebrow">Ring file</p>
          <h2 className="tg-file-title">{ring.name}</h2>
          <div className="tg-pills-row">
            <span className={`tg-risk tg-risk-${riskTone(label)}`}>{label} {riskPercent(ring.risk)}%</span>
            <span className="tg-chip-role">{ring.typology_label || ring.typology || 'Fraud ring'}</span>
          </div>
        </div>
        <button type="button" className="tg-close" aria-label="Clear selection" title="Clear selection" onClick={onClear}>
          ×
        </button>
      </div>

      <div className="tg-metagrid">
        <div><span>Accounts</span><strong>{ring.accounts != null ? ring.accounts : members.length}</strong></div>
        <div><span>Reported</span><strong>{ring.reported_accounts != null ? ring.reported_accounts : '—'}</strong></div>
        <div><span>Payers 24h</span><strong>{ring.payers_24h != null ? ring.payers_24h : '—'}</strong></div>
        <div><span>Fraud reports</span><strong>{ring.fraud_reports != null ? ring.fraud_reports : '—'}</strong></div>
        <div><span>Value at risk</span><strong>{inr(ring.value_at_risk)}</strong></div>
        <div><span>Anchor account</span><strong>{ring.anchor_label || ring.anchor_id || '—'}</strong></div>
      </div>

      {ring.summary && <p className="tg-ringfile-summary">{ring.summary}</p>}

      {Array.isArray(ring.evidence) && ring.evidence.length > 0 && (
        <div className="tg-section">
          <p className="tg-sec-h">Evidence</p>
          <ul className="tg-why">
            {ring.evidence.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="tg-section">
        <p className="tg-sec-h">Members · {members.length}</p>
        <div className="tg-members">
          {members.map((m) => (
            <button key={m.id} type="button" className="tg-member" onClick={() => onSelectNode(m.id)}>
              <span className="tg-member-main">
                <strong>{m.label || m.vpa || m.id}</strong>
                <em>{m.vpa || m.sublabel}</em>
              </span>
              <Badge tone={trustTone(m.trust_level)}>{trustLabel(m.trust_level)}</Badge>
            </button>
          ))}
        </div>
      </div>

      <div className="tg-actions tg-actions-row">
        <button type="button" className="btn btn-gold btn-sm" onClick={() => onFitRing(ring.id)}>Fit ring</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={onClear}>← Back to network</button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ inspector shell */

export default function TruthInspector({
  data,
  view,
  onSelectNode,
  onSelectRing,
  onClear,
  onFitRing,
  caseData,
  caseError,
}) {
  const nodes = (data && data.nodes) || [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const ringById = new Map(((data && data.rings) || []).map((r) => [r.id, r]));
  const node = view && view.type === 'node' ? nodeById.get(view.id) : null;
  const ring = view && view.type === 'ring' ? ringById.get(view.id) : null;

  return (
    <aside className="tg-inspector" aria-label="Trust Graph inspector">
      {caseError && <div className="tg-notice">{caseError}</div>}
      <CaseBanner caseData={caseData} />

      {view && view.type === 'node' && node ? (
        node.type === 'payee' ? (
          <PayeeFile
            node={node}
            data={data}
            nodeById={nodeById}
            ringById={ringById}
            onSelectNode={onSelectNode}
            onSelectRing={onSelectRing}
            onClear={onClear}
            caseData={caseData}
          />
        ) : node.type === 'customer' ? (
          <CustomerFile node={node} data={data} nodeById={nodeById} onSelectNode={onSelectNode} onClear={onClear} />
        ) : node.type === 'device' ? (
          <DeviceFile node={node} data={data} onSelectNode={onSelectNode} onClear={onClear} />
        ) : node.type === 'cohort' ? (
          <CohortFile node={node} data={data} nodeById={nodeById} onSelectNode={onSelectNode} onClear={onClear} />
        ) : (
          <DefaultView data={data} onSelectRing={onSelectRing} />
        )
      ) : view && view.type === 'ring' && ring ? (
        <RingFile ring={ring} data={data} onSelectNode={onSelectNode} onClear={onClear} onFitRing={onFitRing} />
      ) : (
        <DefaultView data={data} onSelectRing={onSelectRing} />
      )}
    </aside>
  );
}
