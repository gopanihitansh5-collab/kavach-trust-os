import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';

export const metadata = { title: 'Results and pilot' };

const RESULTS = [
  ['131 of 144', 'scams held or blocked', '95% range: 85% to 95%'],
  ['119 of 120', 'genuine payments let through', 'One was held; none were blocked'],
  ['50 of 50', 'unsafe replies handled', '33 stopped, 17 safe ones passed'],
];
const GATES = [
  ['Less money lost to fraud, per 10,000 users', '40% less or better', 'Under 20% less'],
  ['People who give up on a genuine payment', 'Under 1.5%', 'Over 3% in any week'],
  ['Time to finish a check, 9 in 10 customers', 'Under 30 seconds', 'Reviewed weekly'],
  ['Unsafe replies that reach a customer', 'None', 'Any'],
];
const BUILT = [
  ['Risk score with reasons', 'Working', 'Trained on synthetic data'],
  ['Questions chosen by what would change the decision', 'Working', 'Up to four per payment'],
  ['Six-agent investigation', 'Working', 'Rules and evidence, no model in the decision'],
  ['Live web intelligence (Exa)', 'Working', 'Graph Analyst runs a real-time Exa search on risky payments; findings land in the evidence file'],
  ['Hold, block, release and report', 'Simulated', 'No real payment rail is connected'],
  ['Alerts to a trusted contact', 'Simulated', 'Recorded, not sent'],
  ['Audit trail and decision receipts', 'Working', 'Verifiable offline'],
  ['Roles, pause switch, safe retries', 'Working', 'Single sign-on is a ready connection point, not configured'],
  ['Voice', 'Working', 'Uses the speech service in the browser'],
  ['Connection for paying agents (MCP)', 'Working', 'Claude Code, Cursor and others can ask for a check, and cannot override one'],
  ['Our own paying agents', 'Working', 'Three agents with their own rules. The payments are simulated'],
  ['Message check', 'Working', 'Runs on the device, in English and Hindi'],
  ['Family rules', 'Working', 'Limits, approvals and receipts, kept in the browser'],
  ['Rules sealed on Terminal 3', 'Test network', 'With an agent key set, the server asks the contract before an agent may pay. /api/vault/check shows if it is on'],
];
const OPEN = [
  ['Live search in real time (Exa)', 'On risky payments, the Graph Analyst searches the web in real time with Exa for fresh scam reports and adds what it finds to the evidence file. Fixed policy still makes the call: searched text cannot move thresholds or release a payment.'],
  ['Built to read a payment network graph', 'Today the connector reads public web reports. In a Paytm-scale pilot the same stage would query the internal payee and mule graph instead of the open web; that connector is not wired in this prototype.'],
  ['Not tested on real customers', 'Every result here comes from simulated conversations. The pilot exists to find out whether they hold up.'],
  ['Language review is outstanding', 'A native speaker has not yet reviewed the Hindi and Marathi wording.'],
  ['No certification', 'Kavach has not been through a security, RBI or data protection audit.'],
];

export default function ResultsPage() {
  return (
    <main className="v3-page k-read">
      <PageHeader title="Results and pilot" actions={<Link className="v3-btn v3-btn-primary" href="/verify">Run the checks yourself</Link>}>What works today, what we measured, and how a pilot would prove it or end it.</PageHeader>

      <section aria-labelledby="r-h"><h2 id="r-h">Measured results</h2>
        <div className="v3-kpis is-three">{RESULTS.map(([n, l, s]) => <div key={l} className="v3-kpi"><div className="v3-kpi-value">{n}</div><span className="v3-kpi-label">{l}</span><p className="v3-kpi-cap">{s}</p></div>)}</div>
        <p className="k-text">The first two use 264 simulated conversations kept apart from tuning, with different wording, languages and mixed-up answers.</p>
      </section>

      <section aria-labelledby="w-h"><h2 id="w-h">Why a payment app would want this</h2>
        <div className="k-two">
          <div className="v3-card"><h3>The PIN does not help</h3><p className="k-text">A coached customer approves the payment themselves. Reported UPI fraud reached about ₹805 crore in FY26 up to November, and digital arrest scams cost ₹1,935 crore in 2024.</p></div>
          <div className="v3-card"><h3>Delaying everyone is expensive</h3><p className="k-text">The RBI’s April 2026 paper proposes a one-hour delay above ₹10,000. Kavach aims the delay at the payments that deserve it, and records why.</p></div>
        </div>
      </section>

      <section aria-labelledby="p-h"><h2 id="p-h">The pilot</h2>
        <p className="k-text">45 days, 50,000 customers with Kavach and 50,000 without, chosen at random from people who opt in. The result is read on day 75, once fraud reports have settled. Estimated cost: ₹15 to 20 lakh.</p>
        <div className="v3-card k-scroll"><table className="v3-table"><thead><tr><th>What we watch</th><th>Carry on if</th><th>Stop if</th></tr></thead><tbody>{GATES.map(([a, b, c]) => <tr key={a}><td><strong>{a}</strong></td><td>{b}</td><td>{c}</td></tr>)}</tbody></table></div>
      </section>

      <section aria-labelledby="b-h"><h2 id="b-h">What is built</h2>
        <div className="v3-card k-scroll"><table className="v3-table"><thead><tr><th>Part</th><th>Status</th><th>Note</th></tr></thead><tbody>{BUILT.map(([a, b, c]) => <tr key={a}><td><strong>{a}</strong></td><td><span className={'v3-pill ' + (b === 'Working' ? 'is-ok' : 'is-amber')}>{b}</span></td><td>{c}</td></tr>)}</tbody></table></div>
      </section>

      <section aria-labelledby="l-h"><h2 id="l-h">Live search and open questions</h2>
        <div className="k-two">{OPEN.map(([t, d]) => <div key={t} className="v3-card"><h3>{t}</h3><p className="k-text">{d}</p></div>)}</div>
      </section>
      <p className="k-text">Further reading: <a href="/docs/BUSINESS_BLUEPRINT.md">business plan</a>, <a href="/docs/PILOT_PLAYBOOK.md">pilot playbook</a>, <a href="/docs/ENTERPRISE_READINESS.md">enterprise readiness</a>.</p>
    </main>
  );
}
