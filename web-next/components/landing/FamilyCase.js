import Link from 'next/link';
import Icon from '@/components/Icon';

/* One family, one agent, and what the sealed rules on Terminal 3 change.  The amounts match the
   Agents page, so a visitor can run the same three payments there. */
const DAY = [
  ['₹480 to the local shop', 'Inside Rohit’s limit, and the shop is known.', 'Paid', 'ok'],
  ['₹1,450 to the same shop', 'Above what the agent may pay alone, so Rohit is asked.', 'Waits for Rohit', 'amber'],
  ['₹48,000 to a “safe custody” account', 'A caller told Kamla to send it. The account has fraud reports.', 'Not paid', 'red'],
];
const WITH = [
  ['Who can see the limits', 'The agent has them in its instructions, so a scammer can coax them out.', 'They are sealed in the contract. The agent only hears yes, wait or no.'],
  ['Who can change them', 'Anyone who can talk the agent into it.', 'Only the owner. The agent’s own request to approve is refused.'],
  ['If the agent goes wrong', 'Change every password it was given.', 'Withdraw that one agent’s permission. Nothing else changes.'],
  ['Proving what happened', 'Trust the app’s own log.', 'Each answer has a linked receipt that anyone can check.'],
];

export default function FamilyCase() {
  return (
    <section className="lp-sec lp-wrap" id="terminal-3">
      <div className="lp-case-top" data-rise="">
        <div>
          <h2>Rohit lets an agent pay for his mother’s groceries</h2>
          <p>Kamla is 67 and lives in Nashik. Her son lives in another city, so an AI agent pays the local shop for her. He sets the limits once. Then the scam call comes.</p>
          <Link className="lp-btn is-main" href="/agents">Run these payments<Icon name="arrow-right" /></Link>
        </div>
        <ul className="lp-day">{DAY.map(([what, why, result, tone]) => <li key={what}><div><strong>{what}</strong><p>{why}</p></div><span className={'v3-pill is-' + tone}>{result}</span></li>)}</ul>
      </div>
      <div className="lp-t3" data-rise="">
        <h3>What Terminal 3 adds</h3>
        <table>
          <thead><tr><td /><th scope="col">Rules in the agent’s prompt</th><th scope="col">Rules sealed on Terminal 3</th></tr></thead>
          <tbody>{WITH.map(([q, before, after]) => <tr key={q}><th scope="row">{q}</th><td data-label="In the prompt">{before}</td><td data-label="On Terminal 3">{after}</td></tr>)}</tbody>
        </table>
        <p>The contract runs on Terminal 3’s test network, where a check by an agent costs 300 credits. We have run it with 232 scripted test checks of our own. No families use it yet, and this website runs the same rules in practice mode.</p>
      </div>
    </section>
  );
}
