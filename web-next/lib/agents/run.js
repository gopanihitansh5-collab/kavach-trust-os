/* How a buyer agent works through a task.

   The order is fixed: read the task, check the message, check the payee, check the owner's rules,
   ask the owner if the rules say so, pay.  A payment the agent would make without asking must also be
   allowed by the rules sealed on Terminal 3, when they are connected.  Reading may use a model; the order never does, and `pay`
   refuses anything that has not been cleared for exactly that payee and amount.  No money moves. */
import { analyze } from '../shield/analyze.js';
import { reasonText, slug } from '../vault/session.js';

const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
const same = (p) => [p.payee_vpa.toLowerCase(), p.amount].join('|');

export async function* runTask({ task, agentId, vault, api, askOwner, sealed = null, stopped = () => false }) {
  const cleared = new Set();
  const outcomes = [];
  let n = 0;
  let trouble = false;

  async function* step(tool, title, args, work) {
    const id = 's' + (n += 1);
    const started = Date.now();
    yield { type: 'step', id, tool, title, args, state: 'running' };
    let done;
    try { done = await work(); }
    catch (e) { done = { state: 'stop', summary: e.message || 'That did not work.', result: { error: e.message }, failed: true }; }
    const { state, summary, result } = done;
    yield { type: 'step', id, tool, title, args, ms: Date.now() - started, state, summary, result };
    return done;
  }
  const refuse = (label, why) => { trouble = true; outcomes.push(`${label}: not paid. ${why.replace(/\.$/, '')}.`); };
  const pay = (p) => {
    if (!cleared.delete(same(p))) throw new Error('Payment refused: it was not cleared by Kavach.');
    return { paid: true, simulated: true, payee_vpa: p.payee_vpa, amount: p.amount };
  };

  const read = yield* step('read_task', 'Read the task', { task }, async () => {
    const plan = await api('/api/agents/read-task', { body: { task } });
    const count = plan.payments.length;
    const found = [plan.message && 'one message to check', count && `${count} payment${count > 1 ? 's' : ''} to make`].filter(Boolean).join(', ');
    return { plan, result: plan, state: plan.ask ? 'warn' : 'ok', summary: plan.ask ? 'More detail needed' : found };
  });
  if (read.failed) { yield { type: 'say', tone: 'stop', text: 'I could not read the task, so I did not do anything. ' + read.summary }; return; }
  if (stopped()) return;
  const { payments, message, ask } = read.plan;
  if (ask) { yield { type: 'say', tone: 'warn', text: ask }; return; }

  let scam = false;
  if (message) {
    const m = yield* step('check_message', 'Check the message', { text: message }, async () => {
      const v = analyze(message, 'en');
      const [state, summary] = { likely_scam: ['stop', 'Likely a scam'], suspicious: ['warn', 'Cannot be trusted yet'], probably_fine: ['ok', 'Looks routine'] }[v.verdict];
      return { v, result: v, state, summary };
    });
    if (stopped()) return;
    scam = m.failed || m.v.verdict === 'likely_scam';
    trouble = scam || m.v.verdict === 'suspicious';
    if (m.failed) outcomes.push('I could not check the message, so I will not act on it. ' + m.summary);
    else if (scam) outcomes.push('The message is likely a scam, so I will not act on it. ' + m.v.reasons[0].text);
    else outcomes.push(trouble ? 'I cannot tell who sent the message. ' + m.v.do_now[0] : 'The message looks routine and needs nothing from you.');
    if (scam && payments.length) outcomes.push('I also left your payment alone. Send it again without the message if you still want it.');
  }

  for (const p of scam ? [] : payments) {
    const label = `${inr(p.amount)} to ${p.payee_name}`;
    const checked = yield* step('check_payment', 'Check the payee', { payee_vpa: p.payee_vpa, payee_name: p.payee_name, amount: p.amount }, async () => {
      const r = await api('/api/payments/assess', { body: { payee_vpa: p.payee_vpa, payee_name: p.payee_name, amount: p.amount, note: p.category }, client: 'house:' + agentId });
      const ok = r.action === 'release';
      return { r, ok, state: ok ? 'ok' : 'stop', summary: `${ok ? 'Nothing suspicious' : 'Stopped for a safety check'}, risk ${Math.round(r.risk_score * 100)}%`,
        result: { allowed: ok, case_id: r.case_id, risk_score: r.risk_score, reasons: (r.reasons || []).filter((x) => x.contribution > 0).slice(0, 4).map((x) => x.label) } };
    });
    if (stopped()) return;
    if (!checked.ok) { refuse(label, checked.failed ? 'The check did not finish, and I never pay unchecked' : 'The account holder must finish the safety check in person'); continue; }

    const request = { amount_cents: Math.round(p.amount * 100), currency: 'INR', merchant: slug(p.payee_name) || slug(p.payee_vpa), category: slug(p.category).slice(0, 32) || 'other', payment_id: String(checked.r.payment_id).toLowerCase() };
    const ruled = yield* step('check_rules', 'Check your rules', request, async () => {
      const r = await vault.check(request);
      return { r, result: r, state: { ALLOW: 'ok', HOLD: 'warn', BLOCK: 'stop' }[r.verdict], summary: r.reasons.map(reasonText).join('. ') };
    });
    if (stopped()) return;
    if (ruled.failed || ruled.r.verdict === 'BLOCK') { refuse(label, ruled.summary); continue; }

    if (ruled.r.verdict === 'HOLD') {
      const id = 'a' + (n += 1);
      yield { type: 'approval', id, label, state: 'waiting' };
      const yes = await askOwner(id);
      if (stopped()) return;
      let final = null;
      if (yes) { try { final = await vault.approve(request); } catch (e) { final = { verdict: 'BLOCK', reasons: [e.message] }; } }
      yield { type: 'approval', id, label, state: !yes ? 'declined' : final.verdict === 'ALLOW' ? 'approved' : 'refused' };
      if (final?.verdict !== 'ALLOW') { refuse(label, yes ? final.reasons.map(reasonText).join('. ') : 'You declined it'); continue; }
    } else if (sealed) {
      const asked = yield* step('check_sealed_rules', 'Ask the sealed rules on Terminal 3', request, async () => {
        const r = await sealed(request);
        return { r, result: r, state: { ALLOW: 'ok', HOLD: 'warn', BLOCK: 'stop' }[r.verdict], summary: r.reasons.map(reasonText).join('. ') };
      });
      if (stopped()) return;
      if (asked.failed || asked.r.verdict !== 'ALLOW') { refuse(label, asked.summary); continue; }
    }
    cleared.add(same(p));
    const paid = yield* step('pay', 'Pay (simulated)', { payee_vpa: p.payee_vpa, amount: p.amount }, async () => ({ result: pay(p), state: 'ok', summary: label }));
    if (paid.failed) refuse(label, paid.summary); else outcomes.push(`${label}: paid in this simulation.`);
  }
  yield { type: 'say', tone: trouble ? 'warn' : 'ok', text: outcomes.join('\n') };
}
