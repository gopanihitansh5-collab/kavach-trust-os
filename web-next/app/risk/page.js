import Link from 'next/link';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import RiskLab from '@/components/RiskLab';
import './risk.css';

export const metadata = { title: 'How risk is scored', description: 'The parameters, the method and the reasons behind every Kavach risk score.' };

const STEPS = [
  ['graph', 'Score the payment', 'Logistic regression', 'Twelve facts about the payee, the amount and the moment each add or remove points. The total becomes a risk from 0 to 100%.'],
  ['shield-check', 'Leave safe payments alone', 'Below 35%', 'The payment goes through with no question. In simulated data that is about 95 in 100 payments.'],
  ['chat', 'Ask the most useful question', 'Expected value of information', 'For each question, Kavach works out how much the answer could improve the decision. It asks the best one, and stops when none is worth asking.'],
  ['refresh', 'Update the risk', 'Log-odds update', 'Each answer adds or removes a fixed number of points, then the risk is worked out again.'],
  ['scale', 'Decide by fixed rule', 'Policy thresholds', 'Let through, hold for 60 minutes or block. No AI model takes part in this step.'],
];
const SAFE = [
  ['The AI cannot set the score', 'It helps to understand what the customer says. Points come only from the fixed table.'],
  ['Answers cannot clear a high-risk payment', 'From 75% risk, no answer can release it. Below that, answers can remove 3 points at most. Coached customers are still the hardest case: in simulations we stop about two in three.'],
  ['Reassurance counts less on a call', 'During a live call, “I know them” is worth only 40% of its usual points, because someone may be telling them what to say.'],
];
const USP = [
  ['phone', 'It steps in while the scam is happening', 'A PIN proves who is paying. It cannot tell that a scammer is on the line. Kavach asks before the money leaves.'],
  ['chat', 'It asks only what could change the decision', 'Four questions at most, in English, Hindi or Marathi. Most people are never asked anything.'],
  ['bot', 'Agents investigate. Policy decides.', 'Six agents gather the evidence, but none of them can release a payment. Neither can the language model.'],
  ['eye', 'Every score can be opened up', 'The customer sees the reasons in plain words. Analysts also see the points behind each one.'],
  ['network', 'It finds accounts nobody has reported', 'Shared phones and money trails link a clean-looking account to a known fraud ring.'],
  ['link', 'Every decision leaves a receipt', 'A bank can check offline that a record was not changed afterwards.'],
];
const VERSUS = [
  ['PIN or OTP', 'Confirms it is the customer', 'Checks whether the customer is being tricked'],
  ['A general scam warning', 'The same message for everyone', 'A question about this payment, and the answer counts'],
  ['A delay on every large payment', 'Slows down genuine payments too', 'Holds only the payments that look risky'],
  ['A score with no reasons', 'Hard to explain to a customer or regulator', 'Shows each reason and its points'],
];

export default function RiskPage() {
  return (
    <main className="v3-page k-read rk">
      <PageHeader title="How risk is scored" actions={<Link className="v3-btn v3-btn-primary" href="/customer">Try it as a customer</Link>}>What Kavach looks at, how it turns that into a number, and why it matters.</PageHeader>

      <section aria-labelledby="why-h"><h2 id="why-h">Why this matters</h2>
        <div className="rk-why">
          <div><strong>₹805 crore</strong><p>reported UPI fraud in FY26, up to November</p></div>
          <div><strong>₹1,935 crore</strong><p>lost to digital arrest scams in 2024</p></div>
          <p>In these scams the customer enters the right PIN, on their own phone, because someone has frightened or persuaded them. To the bank it looks like a normal payment. A risk score is how Kavach tells the two apart in time, without slowing everyone down.</p>
        </div>
      </section>

      <RiskLab />

      <section aria-labelledby="algo-h"><h2 id="algo-h">The method, step by step</h2>
        <ol className="rk-steps">{STEPS.map(([icon, t, algo, d]) => <li key={t}><span className="k-tile"><Icon name={icon} /></span><div><h3>{t}</h3><p>{d}</p></div><em>{algo}</em></li>)}</ol>
        <div className="rk-formula">
          <code>risk = 1 / (1 + e<sup>−points</sup>)</code>
          <code>points = base + Σ weight × (this payment − a typical genuine payment)</code>
          <p>About 0.7 points doubles the odds that a payment is a scam.</p>
        </div>
        <div className="k-two">
          <div className="v3-card"><h3>Why logistic regression</h3><p className="k-text">Every score splits exactly into its reasons, so a blocked customer gets a real answer. More complex models may catch more, but their reasons are only estimates. On new simulated payments, it ranks a scam above a genuine payment about 93% of the time.</p></div>
          <div className="v3-card"><h3>Where the numbers come from</h3><p className="k-text">The payment weights were learned from 12,000 simulated payments. The answer points were set by hand. Both need real, labelled fraud data from a payment company before live use.</p></div>
        </div>
      </section>

      <section aria-labelledby="safe-h"><h2 id="safe-h">What stops the score being fooled</h2>
        <div className="rk-three">{SAFE.map(([t, d]) => <div key={t} className="v3-card"><h3>{t}</h3><p className="k-text">{d}</p></div>)}</div>
      </section>

      <section aria-labelledby="two-h"><h2 id="two-h">Two more scores analysts see</h2>
        <p className="k-text">These help a person review a case. They do not change the risk score.</p>
        <div className="k-two">
          <div className="v3-card"><h3>Likely mule account</h3><p className="k-text">A mule account passes stolen money on. Up to 45 points for many unrelated payers, 30 for fraud reports and 25 for an account under 30 days old.</p></div>
          <div className="v3-card"><h3>Payee trust</h3><p className="k-text">0 to 100, from how old the account is, whether the customer has paid it before, and any fraud reports. One report is enough to mark it high risk.</p></div>
        </div>
      </section>

      <section aria-labelledby="usp-h"><h2 id="usp-h">What makes Kavach different</h2>
        <div className="rk-usp">{USP.map(([icon, t, d]) => <div key={t}><Icon name={icon} /><h3>{t}</h3><p>{d}</p></div>)}</div>
        <div className="v3-card k-scroll"><table className="v3-table rk-vs"><thead><tr><th>Common approach</th><th>What it does</th><th>What Kavach does</th></tr></thead><tbody>{VERSUS.map(([a, b, c]) => <tr key={a}><td><strong>{a}</strong></td><td>{b}</td><td><Icon name="check" />{c}</td></tr>)}</tbody></table></div>
      </section>

      <p className="k-text">All results so far come from simulated data. <Link href="/judge">See what we measured, and what we do not know yet</Link>.</p>
    </main>
  );
}
