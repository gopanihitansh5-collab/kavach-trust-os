'use client';
import { Tabs } from 'radix-ui';
import { toast } from 'sonner';
import Icon from '@/components/Icon';
import { HoldCd } from '@/components/OpsBits';
import { Alerts, BriefCard, Council, Evidence, GuidancePanel, ReasonsPanel, SignalsPanel, Timeline, TrustPanel } from '@/components/OpsCaseFile';
import { download } from '@/lib/api';
import { actionsFor, fmtDateTime, hasBriefContent, holdDeadline, inr, num, pct, statusLabel, statusTone, typologyForCase } from '@/lib/ops';

const TONE_ICON = { 'is-red': 'shield-alert', 'is-amber': 'clock', 'is-ok': 'shield-check', 'is-blue': 'eye' };

function Action({ id, testid, icon, tone, busy, name, onAct, children }) {
  return (
    <button type="button" id={id} data-testid={testid} className={'v3-btn ' + tone} disabled={!!busy} aria-busy={busy === name} onClick={() => onAct(name)}>
      <Icon name={icon} />{busy === name ? 'Working…' : children}
    </button>
  );
}

export default function CaseDetail({ c, playbooks, policy, busy, onAct }) {
  const tone = statusTone(c.status);
  const d = c.decision || {};
  const before = num(d.prior, num(c.risk?.score, c.risk_score));
  const after = num(d.posterior, null);
  const can = actionsFor(c.status);
  const why = [].concat(d.explanation || []).filter((x) => typeof x === 'string' && x.trim());
  const pattern = typologyForCase(c, playbooks);
  const hold = holdDeadline(c, policy);

  async function receipt() {
    try { await download('/api/cases/' + encodeURIComponent(c.case_id) + '/receipt', 'kavach-receipt-' + c.case_id + '.json'); toast.success('Receipt downloaded.'); }
    catch (e) { toast.error(e.message); }
  }

  return (
    <>
      <section className="v3-card k-case-head" id="case-hero">
        <div className="k-case-top">
          <div>
            <h2 id="case-payee" tabIndex={-1}>{c.payee_name || c.payee_vpa}</h2>
            <p>{c.payee_vpa}</p>
            <p>From {c.user?.name || c.user_name || 'unknown payer'}, {fmtDateTime(c.created_at)}</p>
          </div>
          <div className="k-case-amount">
            <strong id="case-amount">{inr(c.amount)}</strong>
            <p><span className={'v3-pill ' + tone} id="case-status-badge" data-status={c.status}>{statusLabel(c.status)}</span></p>
          </div>
        </div>
        <div className={'k-verdict ' + tone} id="decision-card" data-status={c.status} data-action={d.action || c.action}>
          <Icon name={TONE_ICON[tone] || 'eye'} />
          <div>
            <strong>{d.headline || c.headline || 'Waiting for the customer to finish the safety check.'}</strong>
            {why.length > 0 && <ul>{why.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          </div>
        </div>
        <dl className="k-move">
          <div><dt>Risk at payment</dt><dd>{pct(before)}</dd></div>
          {after != null && <div><dt>Risk after the check</dt><dd>{pct(after)}</dd></div>}
          <div><dt>Pattern</dt><dd>{pattern || 'None matched'}</dd></div>
          {c.status === 'held' && <div><dt>Hold</dt><dd><HoldCd hold={hold} /></dd></div>}
          {c.resolution?.action && <div id="resolution-strip"><dt>Resolved</dt><dd>{fmtDateTime(c.resolution.resolved_at)}</dd></div>}
        </dl>
      </section>

      <div className="k-actions" id="case-actions" role="group" aria-label="Case actions">
        {can.cancel_hold && <Action id="btn-cancel-hold" testid="cancel-hold-btn" icon="shield-check" tone="v3-btn-primary" name="cancel_hold" busy={busy} onAct={onAct}>Cancel payment</Action>}
        {can.release_hold && <Action id="btn-release-hold" testid="release-hold-btn" icon="arrow-right" tone="v3-btn-outline" name="release_hold" busy={busy} onAct={onAct}>Release payment</Action>}
        {can.report && <Action id="btn-report" testid="report-btn" icon="flag" tone={c.status === 'blocked' ? 'v3-btn-primary' : 'v3-btn-outline'} name="report" busy={busy} onAct={onAct}>Report fraud</Action>}
        <span className="k-gap" />
        <Action id="btn-alert" testid="alert-btn" icon="bell" tone="v3-btn-outline" name="alert" busy={busy} onAct={onAct}>Alert contact</Action>
        <Action id="btn-brief" testid="brief-btn" icon="spark" tone="v3-btn-outline" name="brief" busy={busy} onAct={onAct}>{hasBriefContent(c.brief) ? 'Rewrite brief' : 'Write brief'}</Action>
        <button type="button" id="btn-receipt" className="v3-btn v3-btn-outline" onClick={receipt}><Icon name="download" />Receipt</button>
      </div>

      <Tabs.Root defaultValue="why" id="case-tabs">
        <Tabs.List className="k-seg" aria-label="Case information">
          <Tabs.Trigger value="why">Why</Tabs.Trigger>
          <Tabs.Trigger value="agents">Investigation</Tabs.Trigger>
          <Tabs.Trigger value="evidence">Evidence</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="why" className="k-tab-body">
          <BriefCard c={c} />
          <div className="k-two">
            <div className="k-tab-body" style={{ marginTop: 0 }}><ReasonsPanel c={c} /><SignalsPanel c={c} /></div>
            <div className="k-tab-body" style={{ marginTop: 0 }}><TrustPanel c={c} /><GuidancePanel c={c} playbooks={playbooks} /></div>
          </div>
        </Tabs.Content>
        <Tabs.Content value="agents" className="k-tab-body"><Council c={c} /></Tabs.Content>
        <Tabs.Content value="evidence" className="k-tab-body">
          <div className="k-two"><Timeline c={c} /><div className="k-tab-body" style={{ marginTop: 0 }}><Evidence c={c} /><Alerts c={c} /></div></div>
        </Tabs.Content>
      </Tabs.Root>
    </>
  );
}
