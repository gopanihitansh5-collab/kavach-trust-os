'use client';
import Link from 'next/link';
import Icon from './Icon';
import { useNow } from './OpsBits';
import {
  ACTION_LABEL, ACTION_NOTE, AGENT_ICONS, BAND_KEYS, BAND_LABEL, EVENT_LABEL, GRAPH_SIGNAL_LABELS,
  SIGNAL_LABELS, actionTitle, actionsFor, agentStatusInfo, alertStatusInfo, bandOf, clamp, decisionClass,
  decisionIcon, fmtClock, fmtDateTime, fmtDuration, fmtMs, hasBriefContent, holdDeadline, holdText, inr, num,
  pct, pretty, seqLabel, splitParagraphs, statusLabel, STATUS, trustLevelInfo, typologyForCase, typologyLabel,
} from '../lib/ops';

const stInfo = (st) => (STATUS[st] && STATUS[st]) || { label: pretty(st || "unknown"), cls: "cancelled" };

/* ------------------------------------------------------------------ hero */
function RiskDial({ score, bandKey }) {
  const r = 31;
  const c = 2 * Math.PI * r;
  const s = clamp(num(score, 0), 0, 1);
  return (
    <div className="risk-dial" role="img" aria-label={"Risk score " + pct(score) + ", " + (BAND_LABEL[bandKey] || bandKey) + " band"}>
      <svg viewBox="0 0 72 72" aria-hidden="true" focusable="false">
        <circle cx="36" cy="36" r={r} className="dial-track" />
        <circle cx="36" cy="36" r={r} className="dial-fill" strokeDasharray={c.toFixed(2) + " " + c.toFixed(2)} strokeDashoffset={(c * (1 - s)).toFixed(2)} />
      </svg>
      <div className="risk-dial-text" aria-hidden="true">
        <span className="risk-dial-value">{pct(score)}</span>
        <span className="risk-dial-label">risk</span>
      </div>
    </div>
  );
}

function SlaPill({ hold }) {
  const now = useNow(1000);
  if (!hold) {
    return (
      <span className="sla-pill" id="hold-sla" title="This hold has no expiry timestamp; it stays open until an analyst decides.">
        <Icon name="clock" /><span id="hold-sla-text">Hold open · awaiting analyst</span>
      </span>
    );
  }
  const diff = hold.ms - now;
  const expired = diff <= 0;
  const soon = !expired && diff <= 300000;
  return (
    <span className={'sla-pill' + (expired ? ' is-expired' : '') + (soon ? ' is-soon' : '')} id="hold-sla"
      title={(expired ? 'Hold window elapsed ' : 'Hold window expires ') + fmtDateTime(hold.iso) + (hold.estimated ? ' (estimated from the hold window)' : '')}>
      <Icon name="clock" /><span id="hold-sla-text">{holdText(hold.ms, 'pill', now)}</span>
    </span>
  );
}

function Hero({ c, hold, playbooks }) {
  const risk = c.risk && typeof c.risk === "object" ? c.risk : {};
  const score = num(risk.score, num(c.risk_score, 0));
  const bandRaw = risk.band || c.band || bandOf(score);
  const bandKey = BAND_KEYS.indexOf(String(bandRaw).toLowerCase()) !== -1 ? String(bandRaw).toLowerCase() : bandOf(score);
  const payee = c.payee_name || c.payee_vpa || "Unknown payee";
  const user = (c.user && c.user.name) || c.user_name || "Unknown payer";
  const typo = typologyForCase(c, playbooks);
  const st = c.status || "unknown";
  const si = stInfo(st);
  const pb = c.playbook && typeof c.playbook === "object" ? c.playbook : null;
  const pbName = (pb && (pb.name || (pb.id ? typologyLabel(pb.id, playbooks) : ""))) || "";
  const pbScore = pb ? num(pb.match_score, null) : null;
  const metaParts = [];
  if (c.payment_id) metaParts.push(<span key="pay" title="Payment ID">{"payment " + c.payment_id}</span>);
  if (c.check_id) metaParts.push(<span key="chk" title="Check ID">{"check " + c.check_id}</span>);
  if (c.updated_at) metaParts.push(<span key="upd" title={"Last updated " + fmtDateTime(c.updated_at)}>{"updated " + fmtClock(c.updated_at)}</span>);
  return (
    <article className="case-hero" id="case-hero" data-band={bandKey} data-status={st} data-testid="case-hero" aria-label={"Case file for " + payee}>
      <div className="hero-top">
        <div className="hero-file">
          <span className="hero-crumb">Case file</span>
          <span className="hero-id" title="Case ID">{c.case_id || "—"}</span>
        </div>
        <div className="hero-badges">
          <span className={"status-badge status-" + si.cls + " hero-status"} id="case-status-badge" data-status={st}>
            <span className="badge-dot" aria-hidden="true" />{si.label}
          </span>
          {st === "held" ? <SlaPill hold={hold} /> : null}
        </div>
      </div>
      <div className="hero-main">
        <div className="hero-identity">
          <p className="hero-label">Payee</p>
          <h2 className="hero-payee" id="case-payee">{payee}</h2>
          {c.payee_vpa ? <p className="hero-vpa">{c.payee_vpa}</p> : null}
          <div className="hero-tags">
            <span className="hero-tag"><Icon name="user" />{"Payer · " + user}</span>
            {typo ? <span className="hero-tag"><Icon name="flag" />{typo}</span> : null}
            {c.created_at ? <span className="hero-tag" title={fmtDateTime(c.created_at)}><Icon name="clock" />{"Opened " + fmtClock(c.created_at)}</span> : null}
          </div>
        </div>
        <div className="hero-side">
          <div className="hero-amount-block">
            <span className="hero-amount-label">Amount at stake</span>
            <span className="hero-amount" id="case-amount">{inr(c.amount)}</span>
            <span className="hero-amount-note">INR · payment value</span>
          </div>
          <div className="hero-risk">
            <RiskDial score={score} bandKey={bandKey} />
            <div className="risk-copy">
              <span className="risk-band" data-band={bandKey}>{(BAND_LABEL[bandKey] || pretty(bandKey)) + " risk"}</span>
              <span className="risk-model" title="Risk model">{risk.model || (c.risk_model && c.risk_model.name) || "kavach-risk-lr-v1"}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="hero-foot">
        <div className="playbook-match">
          <span className="playbook-match-label"><Icon name="flag" />Matched playbook</span>
          {pbName ? <strong>{pbName}</strong> : <span>No single playbook matched</span>}
          {pbScore != null ? <span className="match-score" title="Playbook match score">{pct(pbScore) + " match"}</span> : null}
        </div>
        {metaParts.length ? <div className="hero-meta">{metaParts}</div> : null}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ why: reasons / trust / signals / guidance */
function ReasonsPanel({ c }) {
  const risk = c.risk && typeof c.risk === "object" ? c.risk : {};
  const reasons = (Array.isArray(risk.reasons) ? risk.reasons : []).filter((r) => r && (r.label || r.feature));
  const score = num(risk.score, num(c.risk_score, null));
  const band = risk.band || c.band || (score != null ? bandOf(score) : "");
  const model = risk.model || (c.risk_model && c.risk_model.name) || "";
  const maxAbs = Math.max.apply(null, reasons.map((r) => Math.abs(num(r.contribution, 0))).concat([0.0001]));
  return (
    <section className="panel" id="reasons-panel" aria-labelledby="why-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Explainable risk</p>
          <h3 className="panel-title" id="why-title">Why this was flagged</h3>
        </div>
        <div className="panel-head-meta">
          {model ? <span className="meta-mono" title="Risk model">{model}</span> : null}
          {score != null ? <span className="meta-mono" title="Risk score and band">{pct(score) + " · " + (BAND_LABEL[band] || pretty(band))}</span> : null}
        </div>
      </header>
      <div className="panel-body">
        {!reasons.length ? (
          <div className="empty-inline"><Icon name="shield" /><span>No risk factors were recorded for this case file.</span></div>
        ) : (
          <>
            <ul className="reasons-list" aria-label="Risk factors, log-odds contribution">
              {reasons.map((r, i) => {
                const contrib = num(r.contribution, 0);
                const up = contrib >= 0;
                const label = r.label || pretty(r.feature);
                const feat = r.feature && String(r.feature) !== String(label).toLowerCase().replace(/\s+/g, "_") ? String(r.feature) : "";
                const w = clamp((Math.abs(contrib) / maxAbs) * 100, 4, 100);
                return (
                  <li className="reason" key={(r.feature || label) + "-" + i}>
                    <div className="reason-head">
                      <span className="reason-label">
                        {label}
                        {feat ? <code className="reason-code" title="Model feature">{feat}</code> : null}
                      </span>
                      <span className={"reason-val " + (up ? "is-up" : "is-down")} title={(up ? "Raises" : "Lowers") + " risk by " + Math.abs(contrib).toFixed(2) + " log-odds"}>
                        {(up ? "+" : "−") + Math.abs(contrib).toFixed(2)}
                      </span>
                    </div>
                    <div className="reason-bar" aria-hidden="true"><span className={up ? "is-up" : "is-down"} style={{ width: w.toFixed(1) + "%" }} /></div>
                  </li>
                );
              })}
            </ul>
            <p className="reason-legend">
              <span><span className="swatch swatch-up" aria-hidden="true" />raises risk (log-odds)</span>
              <span><span className="swatch swatch-down" aria-hidden="true" />lowers risk</span>
              <span>Bars are scaled to the largest factor.</span>
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function Fact({ label, value, stateName, iconName, title }) {
  return (
    <div className="trust-fact">
      <dt>{label}</dt>
      <dd className={stateName} title={title || ""}><Icon name={iconName} />{value}</dd>
    </div>
  );
}

function TrustPanel({ c }) {
  const trust = c.trust && typeof c.trust === "object" ? c.trust : {};
  const ben = trust.beneficiary && typeof trust.beneficiary === "object" ? trust.beneficiary : null;
  const graph = trust.graph && typeof trust.graph === "object" ? trust.graph : null;
  const lvl = ben && ben.trust_level != null ? trustLevelInfo(ben.trust_level) : null;
  const known = ben ? ben.known : undefined;
  const paid = ben ? ben.paid_before : undefined;
  const bReasons = ben ? (Array.isArray(ben.reasons) ? ben.reasons : []).filter(Boolean).map(String) : [];
  const gs = graph ? (Array.isArray(graph.signals) ? graph.signals : []).filter(Boolean).map(String) : [];
  const net = graph && graph.network && typeof graph.network === "object" ? graph.network : null;
  const netEv = net && Array.isArray(net.evidence) ? net.evidence.filter(Boolean).slice(0, 3) : [];
  const ms = graph ? num(graph.mule_score, null) : null;
  const muleCls = ms == null ? "" : ms < 0.35 ? "is-low" : ms < 0.65 ? "is-mid" : "";
  return (
    <section className="panel" id="trust-panel" aria-labelledby="trust-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Beneficiary intelligence</p>
          <h3 className="panel-title" id="trust-title">Beneficiary trust</h3>
        </div>
        <div className="panel-head-meta">
          {lvl ? <span className={"trust-level " + lvl.cls} title="Beneficiary trust level">{lvl.label}</span> : null}
          <span className="meta-mono">Graph + history</span>
        </div>
      </header>
      <div className="panel-body">
        {!ben && !graph ? (
          <div className="empty-inline"><Icon name="link" /><span>No beneficiary trust or graph data was recorded for this case.</span></div>
        ) : (
          <>
            {ben ? (
              <>
                {ben.summary ? <p className="trust-summary">{ben.summary}</p> : null}
                <dl className="trust-facts">
                  <Fact label="Payee on file" value={known === true ? "On file" : known === false ? "Not on file" : "Not reported"}
                    stateName={known === true ? "is-neutral" : known === false ? "is-no" : "is-neutral"}
                    iconName={known === true ? "doc" : known === false ? "x" : "alert"}
                    title="Whether this VPA exists in the payee directory — it does not mean the customer knows them" />
                  <Fact label="Paid before" value={paid === true ? "Yes, paid before" : paid === false ? "No, first payment" : "Not reported"}
                    stateName={paid === true ? "is-yes" : paid === false ? "is-no" : "is-neutral"}
                    iconName={paid === true ? "check" : paid === false ? "x" : "alert"} />
                </dl>
                {bReasons.length ? (
                  <div className="signal-block" style={{ marginBottom: "11px" }}>
                    <div className="trust-signals-label">Beneficiary signals</div>
                    <div className="chips-wrap">
                      {bReasons.map((r, i) => <span className="chip-static is-signal" key={i}><span className="chip-dot" aria-hidden="true" />{r}</span>)}
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
            {graph ? (
              <>
                {ms != null ? (
                  <div className="mule-row">
                    <div className="mule-head">
                      <span className="mule-label">Mule-network score</span>
                      <span className={"mule-val " + muleCls} title="Graph estimate of mule-account likelihood">{pct(ms)}</span>
                    </div>
                    <div className="mule-track" aria-hidden="true"><span className={muleCls} style={{ width: clamp(ms * 100, 4, 100).toFixed(1) + "%" }} /></div>
                    <span className="mule-sub">Graph estimate of mule-account likelihood · 0 clean, 100 high risk</span>
                  </div>
                ) : null}
                {gs.length ? (
                  <div className="signal-block">
                    <div className="trust-signals-label">Graph signals</div>
                    <div className="chips-wrap">
                      {gs.map((g, i) => <span className="chip-static is-signal" key={i}><span className="chip-dot" aria-hidden="true" />{GRAPH_SIGNAL_LABELS[g] || pretty(g)}</span>)}
                    </div>
                  </div>
                ) : null}
                {net && (net.ring_name || netEv.length) ? (
                  <div className="signal-block" style={{ marginTop: "11px" }}>
                    <div className="trust-signals-label">Network evidence</div>
                    {net.ring_name ? (
                      <p className="trust-summary" style={{ marginBottom: "6px" }}>
                        <strong>{net.ring_name}</strong>
                        {net.ring_accounts ? " · " + net.ring_accounts + " accounts" : ""}
                        {net.hops_to_reported ? " · " + net.hops_to_reported + " hop(s) to a reported account" : ""}
                      </p>
                    ) : null}
                    {netEv.length ? (
                      <ul style={{ margin: "0 0 9px", paddingLeft: "18px", fontSize: "12px", lineHeight: "1.55", color: "var(--muted)" }}>
                        {netEv.map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    ) : null}
                    {c.case_id ? (
                      <Link className="btn btn-outline" href={"/graph?case=" + encodeURIComponent(c.case_id)}>Open in Trust Graph →</Link>
                    ) : null}
                  </div>
                ) : (c.case_id ? (
                  <div style={{ marginTop: "10px" }}>
                    <Link className="btn btn-outline" href={"/graph?case=" + encodeURIComponent(c.case_id)}>Open in Trust Graph →</Link>
                  </div>
                ) : null)}
              </>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function signalText(key, value) {
  const label = SIGNAL_LABELS[key] || pretty(key);
  if (value === true) return { label, value: "" };
  if (typeof value === "string" || typeof value === "number") return { label, value: String(value) };
  if (Array.isArray(value)) return { label, value: value.map(String).join(", ") };
  return { label, value: "" };
}

function SignalsPanel({ c }) {
  const signals = c.signals && typeof c.signals === "object" ? c.signals : {};
  const ctx = c.context && typeof c.context === "object" ? c.context : {};
  const active = Object.keys(signals).filter((k) => {
    const v = signals[k];
    return v === true || (typeof v === "string" && v.trim() !== "") || (typeof v === "number" && isFinite(v)) || (Array.isArray(v) && v.length);
  });
  const contextChips = [];
  if (ctx.on_call === true) {
    const dur = fmtDuration(num(ctx.call_duration_s, 0));
    contextChips.push("On a call" + (dur ? " · " + dur : ""));
  }
  if (ctx.screen_share === true) contextChips.push("Screen sharing on");
  if (c.note) contextChips.push("Note: " + String(c.note));
  return (
    <section className="panel" id="signals-panel" aria-labelledby="signals-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Conversation &amp; context</p>
          <h3 className="panel-title" id="signals-title">Signals on the record</h3>
        </div>
        <div className="panel-head-meta">
          <span className="meta-mono">{active.length ? active.length + " active" : "no active signals"}</span>
        </div>
      </header>
      <div className="panel-body">
        {!active.length && !contextChips.length ? (
          <div className="empty-inline"><Icon name="chat" /><span>No conversation signals or call context were recorded for this case.</span></div>
        ) : (
          <>
            {active.length ? (
              <div className="signal-block">
                <div className="section-label"><Icon name="chat" />{active.length + " active signal" + (active.length === 1 ? "" : "s")}</div>
                <div className="chips-wrap">
                  {active.map((k) => {
                    const t = signalText(k, signals[k]);
                    return (
                      <span className="chip-static is-signal" key={k}>
                        <span className="chip-dot" aria-hidden="true" />
                        {t.value ? <span>{t.label + ": "}<strong>{t.value}</strong></span> : t.label}
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {contextChips.length ? (
              <div className="signal-block">
                <div className="section-label"><Icon name="eye" />Call context</div>
                <div className="chips-wrap">
                  {contextChips.map((t, i) => <span className="chip-static is-context" key={i}><span className="chip-dot" aria-hidden="true" />{t}</span>)}
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function GuidancePanel({ c, playbooks }) {
  const pb = c.playbook && typeof c.playbook === "object" ? c.playbook : null;
  if (!pb) return null;
  const advice = pb.advice ? String(pb.advice) : "";
  const flags = (Array.isArray(pb.red_flags) ? pb.red_flags : []).filter(Boolean).map(String);
  if (!advice && !flags.length) return null;
  const name = pb.name || typologyLabel(pb.id, playbooks);
  const score = num(pb.match_score, null);
  return (
    <section className="panel" id="playbook-guidance" aria-labelledby="guidance-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Playbook guidance</p>
          <h3 className="panel-title" id="guidance-title">{name || "Matched playbook"}</h3>
        </div>
        <div className="panel-head-meta">
          {score != null ? <span className="meta-mono" title="Playbook match score">{pct(score) + " match"}</span> : null}
          <a className="meta-mono" href="#playbooks" style={{ textDecoration: "none" }}>Library ↗</a>
        </div>
      </header>
      <div className="panel-body">
        {flags.length ? (
          <div className="guidance-flags">
            <div className="section-label"><Icon name="flag" />Red flags in this pattern</div>
            <ul className="flag-list">
              {flags.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          </div>
        ) : null}
        {advice ? (
          <div className="advice-box">
            <span className="advice-label">Advice for the customer</span>
            {advice}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ decision + actions */
function HoldStat({ hold, status }) {
  const now = useNow(1000);
  if (!hold) {
    return (
      <div className="stat" id="hold-stat">
        <span className="stat-label">Hold remaining</span>
        <span className="stat-value">Open</span>
        <span className="stat-sub">No expiry set; awaiting analyst</span>
      </div>
    );
  }
  const expired = hold.ms - now <= 0;
  return (
    <div className={'stat' + (expired ? ' is-expired' : '')} id="hold-stat"
      title={hold.estimated ? "Estimated from the hold window — the server returned no exact expiry." : "Hold window countdown"}>
      <span className="stat-label">Hold remaining</span>
      <span className="stat-value"><span id="hold-remaining">{holdText(hold.ms, 'short', now)}</span></span>
      <span className="stat-sub">{(status === "held" ? "Hold expires " : "Hold window ended ") + fmtClock(hold.iso) + (hold.estimated ? " · estimated" : "")}</span>
    </div>
  );
}

function DecisionCard({ c, hold, policy, busyAction, onAction }) {
  const d = c.decision && typeof c.decision === "object" ? c.decision : {};
  const action = d.action || c.action || "";
  const accent = decisionClass(action);
  const status = c.status || "";
  const risk = c.risk && typeof c.risk === "object" ? c.risk : {};
  const prior = num(d.prior, num(risk.score, num(c.risk_score, null)));
  const posterior = num(d.posterior, null);
  const confidence = num(d.confidence, null);
  const headline = d.headline || c.headline || "Decision recorded";
  let explanation = [];
  if (Array.isArray(d.explanation)) explanation = d.explanation.filter((x) => typeof x === "string" && x.trim());
  else if (typeof d.explanation === "string" && d.explanation.trim()) explanation = [d.explanation];
  const can = actionsFor(status);
  const busy = !!busyAction;
  const res = c.resolution && typeof c.resolution === "object" && (c.resolution.action || c.resolution.resolved_at || c.resolution.actor) ? c.resolution : null;
  const btnState = (actionKey, enabled) => {
    const isBusy = busyAction === actionKey;
    const disabled = !enabled || busy;
    let title;
    if (!enabled) title = actionTitle(actionKey, status, false);
    else if (busy) title = "An action is already in progress…";
    else if (actionKey === "cancel_hold") title = "Cancel the hold — the money stays in the account";
    else if (actionKey === "release_hold") title = "Release the held payment (asks for confirmation)";
    else if (actionKey === "report") title = "Report this payment as fraud / escalate the case";
    else if (actionKey === "alert") title = "Record a simulated alert to the trusted contact (asks for confirmation)";
    else title = hasBriefContent(c.brief) ? "Regenerate the AI case brief" : "Generate an AI case brief";
    return { disabled, isBusy, title };
  };
  const bCancel = btnState("cancel_hold", can.cancel_hold);
  const bRelease = btnState("release_hold", can.release_hold);
  const bReport = btnState("report", can.report);
  const bAlert = btnState("alert", true);
  const bBrief = btnState("brief", true);
  return (
    <section className={"panel decision-card"} id="decision-card" data-action={accent} data-status={status} aria-labelledby="decision-title">
      <div className="decision-top">
        <div className="decision-stamp">
          <span className="stamp-icon" aria-hidden="true"><Icon name={decisionIcon(action)} /></span>
          <div>
            <p className="eyebrow">Policy decision</p>
            <h3 className="decision-headline" id="decision-title">{headline}</h3>
          </div>
        </div>
        <span className="action-chip" title="Deterministic policy action">{ACTION_LABEL[action] || (action ? pretty(action) : "Recorded")}</span>
      </div>
      <div className="decision-body">
        {explanation.length ? (
          <ul className="decision-why" aria-label="Why policy decided this">
            {explanation.map((x, i) => <li key={i}>{x}</li>)}
          </ul>
        ) : null}
        <div className="decision-stats">
          {prior != null ? (
            <div className="stat">
              <span className="stat-label">Prior</span>
              <span className="stat-value" title="Risk-graph score before the conversation">{pct(prior)}</span>
              <span className="stat-sub">Risk graph score</span>
            </div>
          ) : null}
          {posterior != null ? (
            <div className="stat">
              <span className="stat-label">Posterior</span>
              <span className="stat-value" title="Risk after the adaptive check">{pct(posterior)}</span>
              <span className="stat-sub">{posterior === prior ? "Unchanged after check" : "After adaptive check"}</span>
            </div>
          ) : null}
          {confidence != null ? (
            <div className="stat">
              <span className="stat-label">Confidence</span>
              <span className="stat-value">{pct(confidence)}</span>
              <span className="stat-sub">Decision confidence</span>
            </div>
          ) : null}
          {status === "held" || hold ? <HoldStat hold={hold} status={status} /> : null}
        </div>

        {res ? (
          <div className={"resolution-strip" + (res.action === "release_hold" ? " is-release" : res.action === "report" ? " is-report" : "")} id="resolution-strip" role="status">
            <Icon name={res.action === "report" ? "flag" : "check"} />
            <span>
              <strong>{"Resolved · " + (ACTION_LABEL[res.action] || pretty(res.action || "updated"))}</strong>
              <span className="res-meta">
                {" " + [res.actor ? "by " + res.actor : "", res.resolved_at ? fmtDateTime(res.resolved_at) : ""].filter(Boolean).join(" · ") + (res.note ? " — " + res.note : "")}
              </span>
            </span>
          </div>
        ) : null}

        <div className="action-zone" id="case-actions">
          <div className="action-bar">
            <div className="action-group">
              <span className="action-label">Case actions</span>
              <div className="action-buttons">
                <button type="button" id="btn-cancel-hold" data-testid="cancel-hold-btn" data-action="cancel_hold"
                  className={"btn btn-ok" + (bCancel.isBusy ? " is-busy" : "")} disabled={bCancel.disabled} title={bCancel.title}
                  aria-describedby="actions-note" onClick={() => onAction("cancel_hold")}>
                  <Icon name="shield-check" /><span>Cancel hold</span>
                </button>
                <button type="button" id="btn-release-hold" data-testid="release-hold-btn" data-action="release_hold"
                  className={"btn btn-warn" + (bRelease.isBusy ? " is-busy" : "")} disabled={bRelease.disabled} title={bRelease.title}
                  aria-describedby="actions-note" onClick={() => onAction("release_hold")}>
                  <Icon name="arrow-right" /><span>Release hold</span>
                </button>
                <button type="button" id="btn-report" data-testid="report-btn" data-action="report"
                  className={"btn " + (status === "blocked" ? "btn-danger" : "btn-outline-danger") + (bReport.isBusy ? " is-busy" : "")} disabled={bReport.disabled} title={bReport.title}
                  aria-describedby="actions-note" onClick={() => onAction("report")}>
                  <Icon name="flag" /><span>Report</span>
                </button>
              </div>
            </div>
            <div className="action-group">
              <span className="action-label">Analyst tools</span>
              <div className="action-buttons">
                <button type="button" id="btn-alert" data-testid="alert-btn" data-action="alert"
                  className={"btn btn-outline" + (bAlert.isBusy ? " is-busy" : "")} disabled={bAlert.disabled} title={bAlert.title}
                  aria-describedby="actions-note" onClick={() => onAction("alert")}>
                  <Icon name="bell" /><span>Alert trusted contact</span>
                </button>
                <button type="button" id="btn-brief" data-testid="brief-btn" data-action="brief"
                  className={"btn btn-ai" + (bBrief.isBusy ? " is-busy" : "")} disabled={bBrief.disabled} title={bBrief.title}
                  aria-describedby="actions-note" onClick={() => onAction("brief")}>
                  <Icon name="spark" /><span>{hasBriefContent(c.brief) ? "Refresh AI brief" : "Generate AI brief"}</span>
                </button>
              </div>
            </div>
          </div>
          <p className="actions-note" id="actions-note">
            <Icon name="lock" />
            <span><strong>Every action is logged. </strong>{ACTION_NOTE[status] || "Lifecycle actions depend on the current case status."} Release and alert ask for confirmation first; every action is appended to the hash-chained audit trail.</span>
          </p>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ AI brief */
const BRIEF_TITLES = { situation: "Situation", why: "Why it was flagged", next_best_action: "Next best action" };

function BriefSectionValue({ value }) {
  if (Array.isArray(value)) {
    const items = value.filter((v) => v != null && String(v).trim() !== "");
    if (!items.length) return null;
    return <ul>{items.map((v, i) => <li key={i}>{typeof v === "string" ? v : String(v)}</li>)}</ul>;
  }
  if (value && typeof value === "object") return <p>{JSON.stringify(value)}</p>;
  const s = String(value == null ? "" : value).trim();
  return s ? <p>{s}</p> : null;
}

function BriefCard({ c }) {
  let b = c.brief;
  if (!hasBriefContent(b)) return null;
  if (typeof b === "string") b = { text: b };
  const sections = b.sections && typeof b.sections === "object" ? b.sections : null;
  const text = b.text ? String(b.text) : "";
  const nodes = [];
  if (sections) {
    const order = ["situation", "why", "next_best_action"];
    const keys = order.filter((k) => sections[k] != null).concat(Object.keys(sections).filter((k) => order.indexOf(k) === -1 && sections[k] != null));
    keys.forEach((k) => {
      const v = sections[k];
      const hasContent = Array.isArray(v) ? v.some((x) => x != null && String(x).trim() !== "") : (v != null && String(v).trim() !== "");
      if (!hasContent) return;
      nodes.push(
        <div className="brief-section" key={k}>
          <h4>{BRIEF_TITLES[k] || pretty(k)}</h4>
          <BriefSectionValue value={v} />
        </div>
      );
    });
  }
  if (!nodes.length && text) {
    splitParagraphs(text).forEach((p, i) => nodes.push(<div className="brief-section" key={"p" + i}><p>{p}</p></div>));
  }
  if (!nodes.length) return null;
  const sourceRaw = String(b.source == null ? "" : b.source).toLowerCase();
  const isLLM = /llm|model|ai\b/.test(sourceRaw) && sourceRaw !== "deterministic";
  const sourceLabel = isLLM ? "LLM-assisted" : "Deterministic template";
  const model = b.model ? String(b.model) : "";
  const when = b.generated_at ? fmtDateTime(b.generated_at) : "";
  return (
    <article className="panel brief-card" id="brief-card" data-testid="brief-card" data-source={isLLM ? "llm" : "deterministic"} aria-labelledby="brief-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Analyst narrative</p>
          <h3 className="panel-title" id="brief-title">AI case brief</h3>
          <p className="panel-sub">A narrative draft for the analyst. It never changes the policy decision.</p>
        </div>
        <div className="brief-meta">
          <span className={"src-badge " + (isLLM ? "is-llm" : "is-det")} id="brief-source" title="Where this brief came from">
            <Icon name={isLLM ? "spark" : "shield-check"} />{sourceLabel}
          </span>
          {model ? <span className="brief-model" id="brief-model" title={"Model: " + model}>{model}</span> : null}
          {when ? <span className="brief-time" id="brief-time" title={"Generated " + fmtDateTime(b.generated_at)}>{when}</span> : null}
        </div>
      </header>
      <div className="brief-body" id="brief-body">{nodes}</div>
      <footer className="brief-foot">
        <span><strong>Source: </strong>{sourceLabel}</span>
        {model ? <span className="dotsep" aria-hidden="true">·</span> : null}
        {model ? <span><strong>Model: </strong>{model}</span> : null}
        {when ? <span className="dotsep" aria-hidden="true">·</span> : null}
        {when ? <span>{"Generated " + when}</span> : null}
        <span className="dotsep" aria-hidden="true">·</span>
        <span><strong>Decision unchanged. </strong>Draft narrative only — the deterministic policy decision is authoritative.</span>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------ trust council */
function AgentCard({ a, idx }) {
  const st = agentStatusInfo(a.status);
  const id = String(a.id || "").toLowerCase();
  const conf = num(a.confidence, null);
  const lat = num(a.latency_ms, null);
  const findings = (Array.isArray(a.findings) ? a.findings : []).filter((f) => f != null && String(f).trim() !== "").map(String);
  return (
    <article className="agent" data-agent-id={a.id || String(idx)} data-testid="agent-card">
      <header className="agent-head">
        <span className="agent-avatar" aria-hidden="true"><Icon name={AGENT_ICONS[id] || "bot"} /></span>
        <div className="agent-id">
          <h4 className="agent-name">{a.name || pretty(a.id || "Agent")}</h4>
          {a.role ? <p className="agent-role">{a.role}</p> : null}
        </div>
        <span className={"agent-status " + st.cls} title="Agent status"><Icon name={st.icon} />{st.label}</span>
      </header>
      {a.summary ? <p className="agent-summary">{String(a.summary)}</p> : null}
      {findings.length ? (
        <ul className="agent-findings" aria-label="Findings">
          {findings.map((f, i) => <li key={i}>{f}</li>)}
        </ul>
      ) : null}
      {conf != null || lat != null ? (
        <div className="agent-foot">
          {conf != null ? (
            <span className="agent-conf" title="Agent confidence">
              <span className="agent-conf-label">Confidence</span>
              <span className="mini-track" aria-hidden="true"><span style={{ width: clamp(conf * 100, 3, 100).toFixed(0) + "%" }} /></span>
              <strong>{pct(conf)}</strong>
            </span>
          ) : null}
          {lat != null ? <span className="agent-lat" title="Agent latency"><Icon name="clock" />{fmtMs(lat)}</span> : null}
        </div>
      ) : null}
    </article>
  );
}

function Council({ c }) {
  const inv = c.investigation && typeof c.investigation === "object" ? c.investigation : null;
  const agents = inv && Array.isArray(inv.agents) ? inv.agents.filter(Boolean) : [];
  const stages = inv && Array.isArray(inv.stages) ? inv.stages.filter(Boolean) : [];
  let nextActions = inv && Array.isArray(inv.next_actions) ? inv.next_actions.filter(Boolean).map(String) : [];
  if (!nextActions.length && Array.isArray(c.next_actions)) nextActions = c.next_actions.filter(Boolean).map(String);
  if (!inv || (!agents.length && !stages.length && !inv.summary)) {
    return (
      <section className="panel" id="council" aria-labelledby="council-title">
        <header className="panel-head">
          <div>
            <p className="eyebrow">Investigation trace</p>
            <h3 className="panel-title" id="council-title">Trust Council</h3>
          </div>
        </header>
        <div className="panel-empty"><Icon name="users" /><span>No Trust Council investigation trace is attached to this case file. Older cases created before the council was enabled may not include one.</span></div>
      </section>
    );
  }
  const invSt = agentStatusInfo(inv.status || "complete");
  const invConf = num(inv.confidence, null);
  return (
    <section className="panel" id="council" data-testid="council" aria-labelledby="council-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Investigation trace</p>
          <h3 className="panel-title" id="council-title">Trust Council</h3>
          <p className="panel-sub">Specialists investigate and recommend. Deterministic policy decides.</p>
        </div>
        <div className="council-head-meta">
          {inv.run_id ? <span className="run-pill" title={"Investigation run ID: " + inv.run_id}>{String(inv.run_id)}</span> : null}
          {inv.status ? <span className={"agent-status " + invSt.cls}><Icon name={invSt.icon} />{invSt.label}</span> : null}
          {invConf != null ? <span className="hold-pill">Confidence <strong>{pct(invConf)}</strong></span> : null}
        </div>
      </header>
      <div className="council-body">
        {agents.length ? (
          <div className="agents" id="agents" data-testid="agents">
            {agents.map((a, i) => <AgentCard a={a} idx={i} key={(a.id || "agent") + "-" + i} />)}
          </div>
        ) : null}
        {stages.length ? (
          <div className="trace-block">
            <div className="trace-block-head">
              <span className="trace-block-title">How the council got there</span>
              <span className="trace-block-sub">Ordered stages · actor → tool → observation</span>
            </div>
            <ol className="trace" id="trace" aria-label="Ordered investigation stages">
              {stages.map((st, i) => (
                <li className="trace-step" data-testid="trace-step" key={i}>
                  <span className="trace-num" aria-hidden="true">{String(st.step != null ? st.step : i + 1)}</span>
                  <div className="trace-body">
                    <div className="trace-head">
                      <strong className="trace-actor">{st.actor || "Council"}</strong>
                      {st.tool ? <span className="trace-tool" title="Tool">{String(st.tool)}</span> : null}
                    </div>
                    {st.observation ? <p className="trace-obs">{String(st.observation)}</p> : null}
                    {st.evidence ? <p className="trace-ev"><b>Evidence</b><span>{String(st.evidence)}</span></p> : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="empty-inline" style={{ marginTop: "10px" }}><Icon name="users" /><span>No ordered stage trace was recorded for this investigation.</span></div>
        )}
        {nextActions.length ? (
          <div className="next-actions">
            <span className="next-actions-label">Recommended next actions</span>
            <ul className="next-actions-list">
              {nextActions.map((x, i) => <li key={i}><Icon name="arrow-right" /><span>{x}</span></li>)}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ timeline / alerts / evidence */
function Timeline({ c }) {
  const events = (Array.isArray(c.timeline) ? c.timeline : []).filter(Boolean).slice();
  events.sort((a, b) => {
    const ta = a.ts ? Date.parse(a.ts) : NaN;
    const tb = b.ts ? Date.parse(b.ts) : NaN;
    if (!isFinite(ta) || !isFinite(tb)) return 0;
    return ta - tb;
  });
  return (
    <section className="panel" id="timeline-panel" aria-labelledby="timeline-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Chronology</p>
          <h3 className="panel-title" id="timeline-title">Case timeline</h3>
        </div>
        <span className="panel-meta">{events.length + (events.length === 1 ? " event" : " events")}</span>
      </header>
      {!events.length ? (
        <div className="panel-empty"><Icon name="clock" /><span>No timeline events have been recorded for this case yet.</span></div>
      ) : (
        <ol className="timeline" id="timeline" aria-label="Case events in chronological order">
          {events.map((ev, i) => {
            const latest = i === events.length - 1;
            const label = EVENT_LABEL[ev.event] || pretty(ev.event || "Event");
            return (
              <li className={"tl-item" + (latest ? " is-latest" : "")} data-event={ev.event || ""} key={i}>
                <div className="tl-head">
                  <span className="tl-event">{label}</span>
                  {ev.ts ? <time className="tl-time" dateTime={ev.ts} title={fmtDateTime(ev.ts)}>{fmtClock(ev.ts)}</time> : null}
                </div>
                {ev.detail ? <p className="tl-detail">{String(ev.detail)}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Alerts({ c }) {
  const alerts = (Array.isArray(c.alerts) ? c.alerts : []).filter(Boolean);
  return (
    <section className="panel" id="alerts-panel" aria-labelledby="alerts-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Notifications</p>
          <h3 className="panel-title" id="alerts-title">Trusted-contact alerts</h3>
        </div>
        <span className="panel-meta">{alerts.length + (alerts.length === 1 ? " alert" : " alerts")}</span>
      </header>
      {!alerts.length ? (
        <div className="panel-empty" id="alerts-empty"><Icon name="bell" /><span>No trusted-contact alerts sent for this case. Use “Alert trusted contact” to record a simulated alert.</span></div>
      ) : (
        <ul className="alerts-list" id="alerts">
          {alerts.map((a, i) => {
            const st = alertStatusInfo(a.status);
            return (
              <li className="alert-item" data-testid="alert-item" key={a.id || i}>
                <span className="alert-ico" aria-hidden="true"><Icon name="bell" /></span>
                <div className="alert-body">
                  <div className="alert-head">
                    <span className="alert-to">{a.to ? String(a.to) : "Trusted contact"}</span>
                    <span className={"alert-status " + st.cls}>{st.label}</span>
                  </div>
                  {a.message ? <p className="alert-msg">{"“" + String(a.message) + "”"}</p> : null}
                  <div className="alert-meta">
                    <span>{pretty(a.channel || "trusted_contact")}</span>
                    {a.created_at ? <span className="sep" aria-hidden="true">·</span> : null}
                    {a.created_at ? <time dateTime={a.created_at} title={fmtDateTime(a.created_at)}>{fmtDateTime(a.created_at)}</time> : null}
                    {a.id ? <span className="sep" aria-hidden="true">·</span> : null}
                    {a.id ? <span title="Alert ID">{String(a.id)}</span> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Evidence({ c }) {
  const ev = c.evidence && typeof c.evidence === "object" ? c.evidence : {};
  const chain = ev.chain_valid;
  const seqs = ev.audit_event_seqs;
  let chainNode;
  if (chain === true) chainNode = <span className="chain-pill is-ok" id="chain-status"><Icon name="link" />Intact · hash chain verified</span>;
  else if (chain === false) chainNode = <span className="chain-pill is-danger" id="chain-status" role="alert"><Icon name="alert" />Mismatch detected</span>;
  else chainNode = <span className="chain-pill is-neutral" id="chain-status"><Icon name="link" />Not reported</span>;
  const exportHref = typeof ev.export_url === "string" && ev.export_url.indexOf("/api/") === 0 ? ev.export_url : "/api/audit/export?limit=500";
  return (
    <section className="panel" id="evidence-panel" aria-labelledby="evidence-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Chain of custody</p>
          <h3 className="panel-title" id="evidence-title">Evidence &amp; audit</h3>
        </div>
        <span className="meta-mono">Tamper-evident</span>
      </header>
      <div className="ev-body">
        <div className="ev-row"><span className="ev-label">Audit chain</span>{chainNode}</div>
        <div className="ev-row">
          <span className="ev-label">Linked audit events</span>
          <span className="ev-val" id="evidence-seqs" title={Array.isArray(seqs) ? "Event sequence numbers: " + seqs.join(", ") : ""}>{seqLabel(seqs)}</span>
        </div>
        <div className="ev-row"><span className="ev-label">Case record</span><span className="ev-val">{String(c.case_id || "—")}</span></div>
        <a className="btn btn-outline btn-block ev-export" id="audit-export-link" href={exportHref} target="_blank" rel="noopener" data-testid="audit-export-link">
          <Icon name="download" />Export audit trail (JSON)
        </a>
        <p className="ev-note"><Icon name="lock" /><span>Hash-chained evidence log. The export contains the full trail for offline verification; operator actions are appended as events.</span></p>
        {chain === false ? (
          <div className="resolution-strip is-report" role="alert">
            <Icon name="alert" /><span><strong>Chain mismatch. </strong>The audit chain did not verify for this case. Treat the evidence as unverified and escalate before relying on it.</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ case file */
export default function CaseFile({ c, playbooks, policy, busyAction, onAction }) {
  const hold = holdDeadline(c, policy);
  return (
    <>
      <Hero c={c} hold={hold} playbooks={playbooks} />
      <div className="why-grid" id="why-grid">
        <div className="why-col">
          <ReasonsPanel c={c} />
          <GuidancePanel c={c} playbooks={playbooks} />
        </div>
        <div className="why-col">
          <TrustPanel c={c} />
          <SignalsPanel c={c} />
        </div>
      </div>
      <DecisionCard c={c} hold={hold} policy={policy} busyAction={busyAction} onAction={onAction} />
      <BriefCard c={c} />
      <Council c={c} />
      <div className="case-bottom">
        <Timeline c={c} />
        <div className="bottom-side">
          <Alerts c={c} />
          <Evidence c={c} />
        </div>
      </div>
    </>
  );
}
