import { SIGNAL_LABELS, pretty } from './ops';

const LANG = { en: 'English', hi: 'Hindi', mr: 'Marathi' };
const ACTION = { release: 'Let through', voice_check: 'The customer is asked', hold: 'Put on hold', block: 'Blocked', block_and_alert: 'Blocked, and the trusted contact alerted' };
const did = (a) => ACTION[String(a).toLowerCase()] || pretty(a);

/* Turns a stored audit line into a sentence.  The stored line is what the fingerprint
   covers, so the page still offers it, and anything unrecognised is shown as it is. */
export function auditText(e) {
  const s = String(e.summary || '').replaceAll('\u2192', '->');
  let m;
  if ((m = s.match(/^Rs ([\d,.]+) to (\S+) -> risk (\d+)% \((\w+)\)/))) return `\u20b9${m[1]} to ${m[2]}. Risk ${m[3]}%. ${did(m[4])}.`;
  if ((m = s.match(/^Trust Council: (\d+) specialists/))) return `${m[1]} agents investigated the payment.`;
  if ((m = s.match(/^Voice check started \((\w+)\), prior (\d+)%/))) return `Questions started in ${LANG[m[1]] || m[1]}. Risk was ${m[2]}%.`;
  if ((m = s.match(/^Turn (\d+): (.*) -> (\d+)%/))) {
    const facts = m[2].split(/,\s*/).map((x) => x.split('=')).filter((x) => x.length === 2 && x[1] !== 'None').map(([k, v]) => (SIGNAL_LABELS[k] || pretty(k)) + ': ' + (v === 'True' ? 'yes' : v === 'False' ? 'no' : v));
    return `Answer ${m[1]}. ${facts.length ? facts.join('. ') + '. ' : ''}Risk is now ${m[3]}%.`;
  }
  if ((m = s.match(/^([A-Z_]+) at (\d+)%/))) return `${did(m[1])} at ${m[2]}% risk.`;
  if ((m = s.match(/^Case \S+ -> (\w+)/))) return `Case is now ${pretty(m[1]).toLowerCase()}.`;
  if ((m = s.match(/^Demo portfolio seeded: (\d+) cases/))) return `${m[1]} sample cases loaded.`;
  return s;
}
