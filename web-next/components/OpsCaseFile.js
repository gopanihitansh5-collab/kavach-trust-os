'use client';
import Link from 'next/link';
import Icon from './Icon';
import LikenessMeter from './charts/LikenessMeter';
import RiskFactors, { RiskLimits } from './charts/RiskFactors';
import { AGENT_ICONS, BAND_LABEL, EVENT_LABEL, GRAPH_SIGNAL_LABELS, SIGNAL_LABELS, agentStatusInfo, alertStatusInfo, bandOf, clamp, fmtClock, fmtDateTime, fmtDuration, hasBriefContent, num, pct, pretty, seqLabel, splitParagraphs, trustLevelInfo, typologyLabel } from '../lib/ops';

/* ------------------------------------------------------------------ why: reasons / trust / signals / guidance */
export function ReasonsPanel({ c }) {
  const risk = c.risk && typeof c.risk === "object" ? c.risk : {};
  const reasons = (Array.isArray(risk.reasons) ? risk.reasons : []).filter((r) => r && (r.label || r.feature));
  const score = num(risk.score, num(c.risk_score, null));
  const band = risk.band || c.band || (score != null ? bandOf(score) : "");
  return (
    <section className="panel" id="reasons-panel" aria-labelledby="why-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Explainable risk</p>
          <h3 className="panel-title" id="why-title">What raised or lowered the risk</h3>
        </div>
        <div className="panel-head-meta">
          {score != null ? <span className="ch-meta">{(BAND_LABEL[band] || pretty(band)) + " risk"}</span> : null}
        </div>
      </header>
      <div className="panel-body">
        {!reasons.length ? (
          <div className="empty-inline"><Icon name="shield" /><span>No risk factors were recorded for this case file.</span></div>
        ) : (
          <RiskFactors reasons={reasons} />
        )}
        {score != null ? <RiskLimits before={score} after={num(c.decision && c.decision.posterior, null)} pending={c.status === "in_review"} /> : null}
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

/* Good news green, warnings red, plain facts grey. */
function factTone(text, level) {
  if (/verified|repeat|paid this|paid before/i.test(text) && !/unverified|not |no |never/i.test(text)) return ' is-good';
  if (/payer/i.test(text) && /trusted|established/i.test(String(level))) return ' is-plain';
  return '';
}

export function TrustPanel({ c }) {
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
  return (
    <section className="panel" id="trust-panel" aria-labelledby="trust-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Beneficiary intelligence</p>
          <h3 className="panel-title" id="trust-title">About the payee</h3>
        </div>
        <div className="panel-head-meta">
          {lvl ? <span className={"trust-level " + lvl.cls} title="Beneficiary trust level">{lvl.label}</span> : null}
          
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
                    <div className="trust-signals-label">What we know</div>
                    <div className="chips-wrap">
                      {bReasons.map((r, i) => <span className={"chip-static is-signal" + factTone(r, ben?.trust_level)} key={i}><span className="chip-dot" aria-hidden="true" />{r}</span>)}
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
            {graph ? (
              <>
                {ms != null ? (
                  <LikenessMeter value={ms} />
                ) : null}
                {gs.length ? (
                  <div className="signal-block">
                    <div className="trust-signals-label">Network signals</div>
                    <div className="chips-wrap">
                      {gs.map((g, i) => <span className={"chip-static is-signal" + factTone(GRAPH_SIGNAL_LABELS[g] || g, ben?.trust_level)} key={i}><span className="chip-dot" aria-hidden="true" />{GRAPH_SIGNAL_LABELS[g] || pretty(g)}</span>)}
                    </div>
                  </div>
                ) : null}
                {net && (net.ring_name || netEv.length) ? (
                  <div className="signal-block" style={{ marginTop: "11px" }}>
                    <div className="trust-signals-label">Linked accounts</div>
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
                      <Link className="btn btn-outline" href={"/graph?case=" + encodeURIComponent(c.case_id)}>Open in trust graph</Link>
                    ) : null}
                  </div>
                ) : (c.case_id ? (
                  <div style={{ marginTop: "10px" }}>
                    <Link className="btn btn-outline" href={"/graph?case=" + encodeURIComponent(c.case_id)}>Open in trust graph</Link>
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

export function SignalsPanel({ c }) {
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
          <h3 className="panel-title" id="signals-title">What the customer told us</h3>
        </div>
        <div className="panel-head-meta">
          <span className="meta-mono">{active.length ? active.length + " found" : "Nothing yet"}</span>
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

export function GuidancePanel({ c, playbooks }) {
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

export function BriefCard({ c }) {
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
  const when = b.generated_at ? fmtDateTime(b.generated_at) : "";
  return (
    <article className="panel brief-card" id="brief-card" data-testid="brief-card" aria-labelledby="brief-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Analyst narrative</p>
          <h3 className="panel-title" id="brief-title">Case brief</h3>
          <p className="panel-sub">A draft for the analyst. It does not change the decision.</p>
        </div>
        {when ? <span className="brief-time" id="brief-time">{when}</span> : null}
      </header>
      <div className="brief-body" id="brief-body">{nodes}</div>
    </article>
  );
}

/* ------------------------------------------------------------------ trust council */
function AgentCard({ a, idx }) {
  const st = agentStatusInfo(a.status);
  const id = String(a.id || "").toLowerCase();
  const conf = num(a.confidence, null);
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
      {conf != null ? (
        <div className="agent-foot">
          {conf != null ? (
            <span className="agent-conf" title="Agent confidence">
              <span className="agent-conf-label">Confidence</span>
              <span className="mini-track" aria-hidden="true"><span style={{ width: clamp(conf * 100, 3, 100).toFixed(0) + "%" }} /></span>
              <strong>{pct(conf)}</strong>
            </span>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function Council({ c }) {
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
          <h3 className="panel-title" id="council-title">How the agents investigated</h3>
          <p className="panel-sub">Six agents investigate and recommend. Fixed policy decides.</p>
        </div>
        <div className="council-head-meta">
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
export function Timeline({ c }) {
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

export function Alerts({ c }) {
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

export function Evidence({ c }) {
  const ev = c.evidence && typeof c.evidence === "object" ? c.evidence : {};
  const chain = ev.chain_valid;
  const seqs = ev.audit_event_seqs;
  let chainNode;
  if (chain === true) chainNode = <span className="chain-pill is-ok" id="chain-status"><Icon name="link" />Intact</span>;
  else if (chain === false) chainNode = <span className="chain-pill is-danger" id="chain-status" role="alert"><Icon name="alert" />Mismatch detected</span>;
  else chainNode = <span className="chain-pill is-neutral" id="chain-status"><Icon name="link" />Not reported</span>;
  const exportHref = typeof ev.export_url === "string" && ev.export_url.indexOf("/api/") === 0 ? ev.export_url : "/api/audit/export?limit=500";
  return (
    <section className="panel" id="evidence-panel" aria-labelledby="evidence-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">Chain of custody</p>
          <h3 className="panel-title" id="evidence-title">Audit record</h3>
        </div>
        
      </header>
      <div className="ev-body">
        <div className="ev-row"><span className="ev-label">Audit chain</span>{chainNode}</div>
        <div className="ev-row">
          <span className="ev-label">Linked audit events</span>
          <span className="ev-val" id="evidence-seqs" title={Array.isArray(seqs) ? "Event sequence numbers: " + seqs.join(", ") : ""}>{seqLabel(seqs)}</span>
        </div>
        <div className="ev-row"><span className="ev-label">Case record</span><span className="ev-val">{String(c.case_id || "—")}</span></div>
        <a className="btn btn-outline btn-block ev-export" id="audit-export-link" href={exportHref} target="_blank" rel="noopener" data-testid="audit-export-link">
          <Icon name="download" />Export the full trail
        </a>
        <p className="ev-note"><Icon name="lock" /><span>To prove this one decision to someone else, use Receipt. Anyone can check it without access to Kavach.</span></p>
        {chain === false ? (
          <div className="resolution-strip is-report" role="alert">
            <Icon name="alert" /><span><strong>Chain mismatch. </strong>The audit chain did not verify for this case. Treat the evidence as unverified and escalate before relying on it.</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
