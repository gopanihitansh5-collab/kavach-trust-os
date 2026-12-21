import Link from 'next/link';
import Icon from '@/components/Icon';
import AgentRun from '@/components/AgentRun';
import Motion from '@/components/landing/Motion';
import PaymentFlow from '@/components/landing/PaymentFlow';
import HowItWorks from '@/components/landing/HowItWorks';
import TypedCode from '@/components/landing/TypedCode';
import FamilyCase from '@/components/landing/FamilyCase';
import Slider from '@/components/Slider';
import BusinessCase from '@/components/BusinessCase';
import { Brand } from '@/components/Shell';
import './landing.css';

const SCAMS = ['Digital arrest', 'Fake KYC', 'Screen sharing', 'Task and reward', 'Family impersonation', 'Investment and job offers', 'Utility bill threats', 'Marketplace buyers'];

const FAQ = [
  ['Does Kavach move or block real money today?', 'No. This is a working prototype. Payments, accounts and alerts are all simulated.'],
  ['Can an AI agent override a decision?', 'No. An agent can ask for a check and read the answer. It has no way to approve, release or skip one. If your rules need you, it waits for you.'],
  ['Which agents can use it?', 'Any that support the Model Context Protocol, such as Claude Code, Cursor, VS Code and Codex. Anything else can send a plain web request.'],
  ['Does Kavach ask for a PIN or OTP?', 'Never. If a customer types or says one by mistake, it is hidden before anything is stored.'],
  ['What happens if the language model is down?', 'Scoring and policy do not depend on it. Customers see approved, pre-written questions instead.'],
  ['What would a pilot involve?', 'Fifty thousand customers with Kavach and fifty thousand without, for 45 days, with limits agreed in advance that would end it early.'],
];

function PhonePreview() {
  return (
    <div className="lp-mock lp-mock-phone" aria-hidden="true">
      <div className="lp-mini-phone">
        <header><b>Your payment is paused</b><span>1 of 4</span></header>
        <p className="is-k">Is someone on a call asking you to make this payment?</p>
        <p className="is-me">Yes, a police officer</p>
        <p className="is-k">Police never take money over a call. Please hang up.</p>
      </div>
    </div>
  );
}

function QueuePreview() {
  const rows = [['Safe Custody Account', 'Digital arrest', '₹48,000', 'Blocked', 'red'], ['Rohit Kumar', 'Family impersonation', '₹15,000', 'On hold', 'amber'], ['Sharma Kirana Store', 'Known shop', '₹480', 'Released', 'green']];
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mini-list">{rows.map(([n, p, a, s, t]) => <div key={n}><span><b>{n}</b><em>{p}</em></span><strong>{a}</strong><i className={'is-' + t}>{s}</i></div>)}</div>
    </div>
  );
}

function ReceiptPreview() {
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mini-receipt">
        <header><Icon name="shield-check" /><b>Receipt verified</b></header>
        <dl><div><dt>Payee</dt><dd>Safe Custody Account</dd></div><div><dt>Decision</dt><dd>Blocked</dd></div><div><dt>Decided by</dt><dd>Fixed policy</dd></div><div><dt>Record</dt><dd>Unchanged</dd></div></dl>
      </div>
    </div>
  );
}

function GraphPreview() {
  const dots = [[60, 40], [60, 104], [60, 168]];
  return (
    <div className="lp-mock" aria-hidden="true">
      <svg className="lp-mini-graph" viewBox="0 0 300 208">
        {dots.map(([x, y]) => <path key={y} d={`M${x} ${y}C120 ${y} 110 104 166 104`} />)}
        <path className="is-hot" d="M166 104H250" />
        {dots.map(([x, y]) => <circle key={y} cx={x} cy={y} r="13" />)}
        <circle className="is-hub" cx="166" cy="104" r="21" /><rect className="is-out" x="236" y="90" width="28" height="28" rx="8" />
        <text x="166" y="148">Collects</text><text x="250" y="140">Cashes out</text><text x="60" y="202">People paying</text>
      </svg>
    </div>
  );
}

function LanguagePreview() {
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mini-langs"><p>Is someone on a call asking you to pay?</p><p lang="hi">क्या कोई कॉल पर आपसे भुगतान करने को कह रहा है?</p><p lang="mr">कोणी कॉलवर तुम्हाला पैसे भरायला सांगत आहे का?</p></div>
    </div>
  );
}

function AgentPreview() {
  const rows = [['Check the payee', 'Nothing suspicious', 'Passed', 'green'], ['Check your rules', 'Above the automatic limit', 'Ask owner', 'amber'], ['Pay ₹1,450', 'Sharma Kirana Store', 'Waiting', 'amber']];
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mini-list">{rows.map(([n, p, s, t]) => <div key={n}><span><b>{n}</b><em>{p}</em></span><strong /><i className={'is-' + t}>{s}</i></div>)}</div>
    </div>
  );
}

function SealedPreview() {
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mini-receipt">
        <header><Icon name="lock" /><b>Rules sealed on Terminal 3</b></header>
        <dl><div><dt>Limits</dt><dd>Hidden from agent</dd></div><div><dt>Agent asks</dt><dd>May I pay ₹1,450?</dd></div><div><dt>Agent hears</dt><dd>Wait for the owner</dd></div><div><dt>Receipt</dt><dd>Linked and checkable</dd></div></dl>
      </div>
    </div>
  );
}

function MessagePreview() {
  return (
    <div className="lp-mock" aria-hidden="true">
      <div className="lp-mini-langs"><p>“Your KYC expires today. Share your OTP.”</p><p><b>This looks like a scam</b></p><p>It asks for a private code.</p></div>
    </div>
  );
}

const PRODUCTS = [
  [PhonePreview, 'For customers', 'A calm question at the right moment', 'In a coached scam the customer approves the payment, so the PIN passes. Kavach asks what is really going on.', '/customer', 'Try the safety check'],
  [AgentPreview, 'For AI agents', 'An agent that asks before it pays', 'Give an agent a task and a limit. It checks the payee and your rules first, and comes to you when it should.', '/agents', 'Watch an agent work'],
  [SealedPreview, 'With Terminal 3', 'Limits an agent cannot give away', 'The contract keeps your rules sealed on the Terminal 3 test network. An agent only hears yes, wait or no.', '#terminal-3', 'See what Terminal 3 adds'],
  [MessagePreview, 'For families', 'Is this message a scam?', 'Paste an SMS or WhatsApp message and get a plain answer in English or Hindi. It never leaves the phone.', '/check', 'Check a message'],
  [QueuePreview, 'For fraud teams', 'One desk for every risky payment', 'See what needs a decision, why it was flagged, and which accounts are linked to it.', '/ops', 'Open the command centre'],
  [GraphPreview, 'For investigators', 'See who is behind the account', 'Follow shared phones and money trails to accounts nobody has reported yet.', '/graph', 'Explore the trust graph'],
  [LanguagePreview, 'For every customer', 'Ask in the language they think in', 'English, Hindi or Marathi, by speaking, tapping or typing.', '/voice', 'Try the voice check'],
  [ReceiptPreview, 'For compliance', 'Proof for every decision', 'An auditor can check a receipt on their own machine, without access to Kavach.', '/audit', 'See the audit trail'],
];

export default function Landing() {
  return (
    <main className="lp">
      <nav className="lp-nav" aria-label="Main">
        <Brand />
        <div><a href="#product">Product</a><a href="#how">How it works</a><a href="#terminal-3">For agents</a><a href="#value">Business case</a><a href="#results">Results</a><a href="#faq">FAQ</a></div>
        <Link className="lp-btn is-ghost" href="/ops">Open Kavach</Link>
        <i className="lp-progress" aria-hidden="true" />
      </nav>
      <div className="lp-top">
        <PaymentFlow />
        <section className="lp-hero lp-wrap">
          <div className="lp-intro">
            <h1><span>Stop scam payments</span> <span>before the money leaves.</span></h1>
            <div>
              <p>Kavach checks a payment before it goes, whether a person or their AI agent is making it. It looks at the context, asks a question only when the answer matters, and lets fixed policy decide. Every decision leaves a receipt.</p>
              <div className="lp-cta"><Link className="lp-btn is-main" href="/customer">Try it as a customer<Icon name="arrow-right" /></Link><Link className="lp-btn is-ghost" href="/agents">Give an agent a task</Link></div>
            </div>
          </div>
          <AgentRun />
          <small>Working prototype on simulated data. No real money moves.</small>
        </section>
        <section className="lp-facts lp-wrap" aria-label="Size of the problem">
          <div><strong data-count="">₹805 crore</strong><p>lost to reported UPI fraud in FY26, up to November</p></div>
          <div><strong data-count="">₹1,935 crore</strong><p>lost to “digital arrest” scams in 2024</p></div>
          <div><strong>1 hour</strong><p>delay the RBI has proposed for payments above ₹10,000</p></div>
          <small>Government figures reported by Free Press Journal (Dec 2025) and Inc42 (Mar 2025); RBI discussion paper, April 2026.</small>
        </section>
      </div>

      <div className="lp-strip" role="group" aria-label={'Scams Kavach looks for: ' + SCAMS.join(', ')}>
        <div aria-hidden="true">{[...SCAMS, ...SCAMS].map((x, i) => <span key={i}><Icon name="shield-check" />{x}</span>)}</div>
      </div>

      <section className="lp-sec lp-wrap" id="product">
        <div data-rise=""><Slider title={<h2>One check for people, AI agents and fraud teams</h2>} label="Products" glide={46} className="lp-products">
          {PRODUCTS.map(([Preview, who, title, text, href, cta]) => (
            <li key={who}><Preview /><div><em>{who}</em><h3>{title}</h3><p>{text}</p><Link href={href}>{cta}<Icon name="arrow-right" /></Link></div></li>
          ))}
        </Slider></div>
      </section>

      <section className="lp-band" id="how">
        <div className="lp-wrap">
          <HowItWorks />
        </div>
      </section>

      <section className="lp-sec lp-wrap lp-split">
        <div data-rise="">
          <h2>Ready for AI agents that pay</h2>
          <p>AI assistants are starting to make payments for people. Kavach gives them one thing to call first, over the Model Context Protocol.</p>
          <ul><li><Icon name="check" />An agent can ask for a check and read the result.</li><li><Icon name="check" />It cannot release a held payment or turn checks off.</li><li><Icon name="check" />If Kavach cannot be reached, the answer is “do not pay”.</li></ul>
          <Link className="v3-btn v3-btn-primary" href="/agents">See the agents work</Link>
        </div>
        <TypedCode />
      </section>

      <FamilyCase />

      <section className="lp-sec lp-wrap" id="value">
        <h2>Work out what it is worth to you</h2>
        <div data-rise=""><BusinessCase /></div>
      </section>

      <section className="lp-sec lp-wrap" id="results">
        <h2>What we have measured so far</h2>
        <div className="lp-results" data-rise="">
          <div><strong data-count="">131 of 144</strong><p>scam payments held or blocked</p></div>
          <div><strong data-count="">119 of 120</strong><p>genuine payments let through</p></div>
          <div><strong>0</strong><p>genuine payments blocked; one was held for review</p></div>
        </div>
        <p className="lp-lead">These are 264 simulated conversations kept apart from tuning, not field results. On risky payments the Trust Council also runs live web enrichment through Exa, so each evidence file reflects today&apos;s scam reports. <Link href="/judge">Read the results, limits and pilot plan</Link></p>
      </section>

      <section className="lp-sec lp-wrap lp-faq" id="faq">
        <h2>Questions people ask</h2>
        <div data-rise="">{FAQ.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}<Icon name="chevron-down" /></summary><p>{a}</p></details>)}</div>
      </section>

      <div className="lp-bottom">
        <section className="lp-end lp-wrap">
          <div data-rise=""><h2>See it stop a scam</h2><p>It takes about a minute. Nothing to install and no sign-up.</p></div>
          <div className="lp-cta"><Link className="lp-btn is-main" href="/customer">Start a safety check<Icon name="arrow-right" /></Link><Link className="lp-btn is-ghost" href="/agents">Give an agent a task</Link></div>
        </section>
        <footer className="lp-foot lp-wrap"><span>Kavach</span><Motion /><span>A prototype by <a href="https://www.linkedin.com/in/hitanshgopani/" target="_blank" rel="noopener">Hitansh Gopani</a>. Not affiliated with any payment app or bank. <a href="/llms.txt">llms.txt</a> · <a href="https://github.com/gopanihitansh5-collab/kavach-trust-os" target="_blank" rel="noopener">GitHub</a></span></footer>
      </div>
    </main>
  );
}
