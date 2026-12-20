'use client';
import { num, pct, pretty } from '@/lib/ops';
import './parts';
import usePolicy from './usePolicy';

/* The service words each factor for the customer, in the customer's language.  This desk is read by
   the fraud team, so each factor is restated here for them, keeping the recorded numbers.
   Each entry is [words when it raises risk, words when it lowers risk]. */
const digits = (s) => (String(s || '').match(/\d+/) || [])[0];
const quoted = (s) => (String(s || '').match(/\('([^']+)'\)/) || [])[1];
const WORDS = {
  log_payee_age_days: [(s) => (digits(s) ? 'Payee account is ' + digits(s) + (digits(s) === '1' ? ' day' : ' days') + ' old' : 'Payee account is new'), () => 'Payee account is well established'],
  first_time_payee: [() => 'First payment to this payee', () => 'Customer has paid this payee before'],
  payee_distinct_payers_24h: [(s) => 'Payee was paid by ' + (digits(s) || 'many') + ' unrelated people in 24 hours', () => 'Payee receives a normal number of payments'],
  payee_fraud_reports: [(s) => (digits(s) ? digits(s) + (digits(s) === '1' ? ' earlier fraud report' : ' earlier fraud reports') : 'Earlier fraud reports') + ' against the payee', () => 'No fraud reports against the payee'],
  log_amount_ratio: [(s) => (Number(digits(s)) > 1 ? digits(s) + ' times the customer’s usual amount' : 'More than the customer’s usual amount'), () => 'In line with the customer’s usual amount'],
  amount_over_10k: [() => 'Amount is above ₹10,000', () => 'Small amount'],
  live_call: [() => 'Customer was on a phone call while paying', () => 'Customer was not on a long call'],
  screen_share: [() => 'A screen-sharing app was open', () => 'No screen sharing'],
  impersonation_text: [(s) => 'Name or note sounds like an authority' + (quoted(s) ? ' (“' + quoted(s) + '”)' : ''), () => 'Name and note do not imitate an authority'],
  known_biller: [() => 'Name or note mentions a bill or utility', () => 'Looks like a regular bill or utility'],
  night_time: [() => 'Unusual time of day', () => 'Normal time of day'],
  verified_merchant: [() => 'Payee is not a verified merchant', () => 'Payee is a verified merchant'],
};
function factorWords(r) {
  const pair = WORDS[r.feature];
  return pair ? pair[num(r.contribution, 0) >= 0 ? 0 : 1](r.label) : r.label || pretty(r.feature);
}

const signed = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);

export default function RiskFactors({ reasons }) {
  const rows = reasons.map((r) => ({ r, v: num(r.contribution, 0) })).sort((a, b) => b.v - a.v);
  const up = Math.max(0, ...rows.map((x) => x.v));
  const down = Math.max(0, ...rows.map((x) => -x.v));
  /* Both directions share one scale.  The quieter side keeps some room so the zero line always shows. */
  const least = Math.max(up, down, 0.1) * 0.42;
  const left = Math.max(down, least);
  const width = left + Math.max(up, least);
  return (
    <>
      <div className="ch-factors" style={{ '--zero': (left / width) * 100 + '%' }}>
        <div className="ch-factors-head" aria-hidden="true"><span /><span className="ch-dir"><b>Lowers</b><b>Raises</b></span><span>Points</span></div>
        <ul aria-label="What raised or lowered the risk, in points">
          {rows.map(({ r, v }, i) => (
            <li key={(r.feature || r.label) + i}>
              <span className="ch-factor-name">{factorWords(r)}</span>
              <span className="ch-factor-plot" aria-hidden="true"><i className={v >= 0 ? 'is-up' : 'is-down'} style={{ width: (Math.abs(v) / width) * 100 + '%' }} /></span>
              <span className="ch-factor-value"><span className="ch-sr">{v >= 0 ? 'raises risk, ' : 'lowers risk, '}</span>{signed(v)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="ch-note">{up && !down ? 'Only the main factors that raised the risk are recorded. ' : 'Only the main factors are recorded. '}Points from every factor are added up and turned into the percentage below.</p>
    </>
  );
}

/* The two readings on one 0 to 100% scale, against the limits that decide the outcome. */
export function RiskLimits({ before, after, pending }) {
  const policy = usePolicy();
  const low = num(policy?.release_below, null);
  const high = num(policy?.block_above, null);
  const limits = low != null && high != null;
  const at = (x) => ({ left: x * 100 + '%' });
  const wide = (x) => ({ width: x * 100 + '%' });
  return (
    <div className="ch-limits" role="group" aria-label="Risk score against the decision limits">
      {limits && <div className="ch-zones" aria-hidden="true"><b style={wide(low)}>Let through</b><b style={wide(high - low)}>Hold</b><b style={wide(1 - high)}>Block</b></div>}
      {[['When paying', before], ['After the check', after]].map(([name, v]) => (
        <div className="ch-limits-row" key={name}>
          <p><span>{name}</span><strong>{v != null ? pct(v) : pending ? 'Waiting for answers' : 'Not needed'}</strong></p>
          <div className="ch-limits-track" aria-hidden="true">
            {v != null && <i style={wide(Math.max(0.01, v))} />}
            {limits && [low, high].map((x) => <em key={x} style={at(x)} />)}
          </div>
        </div>
      ))}
      {limits && <div className="ch-scale" aria-hidden="true"><span style={at(0)}>0%</span><span style={at(low)}>{pct(low)}</span><span style={at(high)}>{pct(high)}</span><span style={at(1)}>100%</span></div>}
      {limits && <p className="ch-note">The risk after the check decides: below {pct(low)} the payment goes through, at {pct(high)} or more it is blocked, and in between it is held.</p>}
    </div>
  );
}
