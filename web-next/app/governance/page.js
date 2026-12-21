import Link from 'next/link';
import ControlStatus from '@/components/ControlStatus';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import './governance.css';

export const metadata = { title: 'Governance and compliance', description: 'Who decides, which controls are working, and where Kavach stands on each rule.' };

const WHO = ['AI and agents', 'Viewer', 'Analyst', 'Administrator'];
const CAN = [
  ['Investigate and explain a payment', [1, 0, 1, 1]],
  ['See cases and the audit trail', [0, 1, 1, 1]],
  ['Release or cancel a payment on hold', [0, 0, 1, 1]],
  ['Report fraud or alert the trusted contact', [0, 0, 1, 1]],
  ['Pause every safety check', [0, 0, 0, 1]],
  ['Release a blocked payment', [0, 0, 0, 0]],
  ['Change the risk limits from the app', [0, 0, 0, 0]],
];
const CONTROLS = [
  ['scale', 'Fixed policy decides', 'The same risk always gives the same outcome. No AI model can release, hold or block a payment, and a paying agent cannot skip a check.'],
  ['chat', 'Every sentence is checked', 'Seven rules run before a customer hears anything. Kavach cannot call a risky payment safe, ask for a PIN, or pose as the police or a bank.'],
  ['lock', 'Secrets are removed', 'An OTP, PIN, CVV or card number the customer types is stripped out before anything is stored or sent to a model.'],
  ['link', 'Records show tampering', 'Each audit entry is sealed to the one before it. A receipt lets a bank check a decision without access to Kavach.'],
  ['users', 'Actions carry a name', 'With staff keys set up, the audit trail records who resolved a case or paused checks, and the pause records why.'],
  ['shield-alert', 'Hostile text is contained', 'Instructions hidden in a payee name or note are withheld from the AI. A payment asked for inside a message is never followed, and made-up amounts are rejected.'],
];
const RULES = [
  ['RBI proposal on delayed payments', 'April 2026, not yet final', 'Hold with a cancel window, and a trusted contact. The 24-hour wait before changing that contact is not built.', 'Partly'],
  ['RBI authentication directions', 'April 2026', 'Kavach adds a check and never handles the PIN. Not yet connected to a payment app.', 'By design'],
  ['RBI payment data storage', '2018', 'Payment data must be stored in India. Where our AI and speech providers process data is not confirmed yet.', 'Open'],
  ['NPCI rules for UPI apps', 'Current', 'UPI itself is unchanged. The sponsoring bank must approve holding a payment before it is sent.', 'Open'],
  ['DPDP Act and Rules', 'Main duties from 13 May 2027', 'Kavach stores no audio and masks exports. Notice, consent, withdrawal and deletion are designed, not built.', 'Partly'],
  ['RBI FREE-AI framework', 'August 2025, guidance', 'Decisions are explained and people can step in. Bias testing on real customers has not been done.', 'Partly'],
  ['Customer grievances', 'Current', 'The customer is told why a payment was stopped. A complaint and escalation route is not built.', 'Partly'],
  ['CERT-In incident reporting', '2022', 'Cyber incidents must be reported within 6 hours. The reporting process is not set up.', 'Open'],
];
const TONE = { 'By design': 'is-ok', Partly: 'is-amber', Open: 'is-red' };
const GATES = [
  ['Written approval from the sponsoring bank', 'Bank partner'],
  ['Data protection impact assessment and legal review', 'Compliance'],
  ['Consent, withdrawal, deletion and complaints, in every language offered', 'Product'],
  ['AI and speech providers under contract, with data kept in India', 'Procurement'],
  ['Staff sign-in through the bank, encrypted storage and backups', 'Engineering'],
  ['Independent security test', 'Outside firm'],
  ['Bias and accuracy checks on real, consented data', 'Risk team'],
];
const INCIDENT = [
  ['Pause', 'An administrator pauses checks and records why. Payments then go through unchecked.'],
  ['Preserve', 'Export the audit trail and the receipts for the affected cases.'],
  ['Tell', 'Inform the bank’s compliance team, who handle any report to a regulator.'],
  ['Resume', 'Fix, test, then turn checks back on. That is recorded too.'],
];

export default function GovernancePage() {
  return (
    <main className="v3-page k-read gv">
      <PageHeader title="Governance and compliance" actions={<a className="v3-btn v3-btn-primary" href="/api/audit/export?limit=500&redact=1" target="_blank" rel="noopener"><Icon name="download" />Masked audit export</a>}>Who decides, what keeps it in check, and where we stand on each rule.</PageHeader>

      <section aria-labelledby="now-h"><h2 id="now-h">Right now</h2><ControlStatus /></section>

      <section aria-labelledby="who-h"><h2 id="who-h">Who can do what</h2>
        <p className="k-text">AI gathers evidence and talks. Policy decides. People handle the exceptions. The bank stays responsible for the payment.</p>
        <div className="v3-card k-scroll"><table className="v3-table gv-who"><thead><tr><th>Action</th>{WHO.map((w) => <th key={w}>{w}</th>)}</tr></thead><tbody>{CAN.map(([a, cells]) => <tr key={a}><td><strong>{a}</strong></td>{cells.map((y, i) => <td key={WHO[i]} className={y ? 'is-yes' : ''}>{y ? <><Icon name="check" />Yes</> : 'No'}</td>)}</tr>)}</tbody></table></div>
        <p className="k-text gv-note">Roles apply once staff keys are set up. This demo runs without them. Risk limits are set on the server, outside the app.</p>
      </section>

      <section aria-labelledby="con-h"><h2 id="con-h">Controls working today</h2>
        <div className="gv-controls">{CONTROLS.map(([icon, t, d]) => <div key={t}><Icon name={icon} /><h3>{t}</h3><p>{d}</p></div>)}</div>
        <p className="k-text gv-note">Each one is covered by automated tests. <Link href="/verify">Run live checks yourself</Link>.</p>
      </section>

      <section aria-labelledby="reg-h"><h2 id="reg-h">Where we stand on each rule</h2>
        <div className="v3-card k-scroll"><table className="v3-table gv-rules"><thead><tr><th>Rule</th><th>Kavach today</th><th>Status</th></tr></thead><tbody>{RULES.map(([r, when, d, s]) => <tr key={r}><td><strong>{r}</strong><span>{when}</span></td><td>{d}</td><td><span className={'v3-pill ' + TONE[s]}>{s}</span></td></tr>)}</tbody></table></div>
      </section>

      <section aria-labelledby="inc-h"><h2 id="inc-h">If something goes wrong</h2>
        <p className="k-text">Our proposed plan. It needs named owners and a rehearsal before a pilot.</p>
        <ol className="gv-steps">{INCIDENT.map(([t, d]) => <li key={t} className="v3-card"><h3>{t}</h3><p className="k-text">{d}</p></li>)}</ol>
      </section>

      <section aria-labelledby="gate-h"><h2 id="gate-h">Before any real customer</h2>
        <div className="v3-card"><ol className="gv-gates">{GATES.map(([t, who]) => <li key={t}><strong>{t}</strong><span>{who}</span></li>)}</ol></div>
      </section>

      <p className="k-text">Kavach is a prototype on simulated data. It holds no certification, and this page is not legal advice. Full detail: <a href="/docs/ENTERPRISE_READINESS.md">enterprise readiness</a>.</p>
    </main>
  );
}
