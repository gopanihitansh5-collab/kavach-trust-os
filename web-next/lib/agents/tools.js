/* The tools an outside agent gets over MCP.  There is no tool that releases, approves or pays, so an
   agent that has been talked into something cannot talk its way past Kavach. */
import { analyze, MAX_TEXT } from '../shield/analyze.js';
import { MockVaultWorld } from '../vault/rules.js';
import { slug } from '../vault/session.js';

const text = (description, extra) => ({ type: 'string', ...(description && { description }), ...extra });
const paise = (description) => ({ type: 'integer', minimum: 0, description });

export const TOOLS = [
  { name: 'check_payment', title: 'Check a payment', annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'Ask Kavach before paying. Returns allowed=true only when the payment may go ahead now. If allowed is false, do not pay: the account holder must finish a short safety check in person.',
    inputSchema: { type: 'object', required: ['payee_vpa', 'payee_name', 'amount'], additionalProperties: false, properties: {
      payee_vpa: text('UPI ID of the payee', { minLength: 3 }), payee_name: text(), amount: { type: 'number', exclusiveMinimum: 0, description: 'Rupees' }, note: text(),
      on_call: { type: 'boolean', description: 'Is the account holder on a phone call right now?' }, screen_share: { type: 'boolean' } } } },
  { name: 'check_message', title: 'Check a message', annotations: { readOnlyHint: true },
    description: 'Check a message, invoice or payment request for known scam patterns before acting on it. The text is not stored. A result of probably_fine is not proof of who sent it.',
    inputSchema: { type: 'object', required: ['text'], additionalProperties: false, properties: {
      text: text('The message, as received', { minLength: 1, maxLength: MAX_TEXT }), language: { type: 'string', enum: ['en', 'hi'], default: 'en' } } } },
  { name: 'test_rules', title: 'Test spending rules', annotations: { readOnlyHint: true },
    description: 'Try spending rules against one payment before the owner saves them. Returns ALLOW, HOLD or BLOCK with a reason. A test only: nothing is saved and it is not permission to pay.',
    inputSchema: { type: 'object', required: ['rules', 'payment'], additionalProperties: false, properties: {
      rules: { type: 'object', required: ['currency', 'auto_approve_cents', 'hold_limit_cents', 'monthly_limit_cents', 'allowed_categories'], properties: {
        currency: text('ISO code, for example INR'), auto_approve_cents: paise('Up to this, pay without asking (paise)'), hold_limit_cents: paise('Up to this, the owner must approve (paise)'),
        monthly_limit_cents: paise('Most per month (paise)'), allowed_categories: { type: 'array', items: text() }, allowed_merchants: { type: 'array', items: text() },
        blocked_merchants: { type: 'array', items: text() }, daily_limit: { type: 'integer', minimum: 1 }, hold_ttl_secs: { type: 'integer', minimum: 60 } } },
      payment: { type: 'object', required: ['amount_cents', 'currency', 'merchant', 'category'], properties: {
        amount_cents: paise('Paise'), currency: text(), merchant: text('Lowercase, for example big-basket'), category: text() } } } } },
  { name: 'get_case', title: 'Look up a case', annotations: { readOnlyHint: true }, description: 'Status and decision of a payment Kavach has checked.',
    inputSchema: { type: 'object', required: ['case_id'], additionalProperties: false, properties: { case_id: text() } } },
  { name: 'get_receipt', title: 'Get a receipt', annotations: { readOnlyHint: true }, description: 'The decision receipt for a case. Verify it offline with: python -m kavach.receipt FILE',
    inputSchema: { type: 'object', required: ['case_id'], additionalProperties: false, properties: { case_id: text() } } },
];

const TYPES = {
  string: (v) => typeof v === 'string', number: (v) => typeof v === 'number' && Number.isFinite(v), integer: Number.isInteger,
  boolean: (v) => typeof v === 'boolean', array: Array.isArray, object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
};

/** The first problem with the arguments, or '' when they fit the schema. */
export function problem(schema, value, at = 'arguments') {
  if (!TYPES[schema.type](value)) return `${at} must be ${/^[aeio]/.test(schema.type) ? 'an' : 'a'} ${schema.type}`;
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of: ${schema.enum.join(', ')}`;
  if (schema.minLength && value.trim().length < schema.minLength) return `${at} is too short`;
  if (schema.maxLength && value.length > schema.maxLength) return `${at} is too long`;
  if (schema.minimum !== undefined && value < schema.minimum) return `${at} must be at least ${schema.minimum}`;
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) return `${at} must be more than ${schema.exclusiveMinimum}`;
  if (schema.type === 'array') {
    for (const [i, v] of value.entries()) { const p = problem(schema.items, v, `${at}[${i}]`); if (p) return p; }
  }
  if (schema.type === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) return `Missing: ${k}`;
    for (const [k, v] of Object.entries(value)) {
      if (!Object.hasOwn(schema.properties, k)) return `Unknown field: ${k}`;
      const p = problem(schema.properties[k], v, k);
      if (p) return p;
    }
  }
  return '';
}

export async function callTool(name, args, api, sealed) {
  if (name === 'check_message') return analyze(args.text, args.language || 'en');
  if (name === 'test_rules') {
    const world = new MockVaultWorld();
    await world.owner().invoke('set-policy', args.rules);
    const { verdict, reasons } = await world.agent().invoke('check-payment', args.payment);
    return { verdict, reasons, test_only: true };
  }
  if (name === 'check_payment') {
    const out = await api('/api/payments/assess', { payee_vpa: args.payee_vpa, payee_name: args.payee_name, amount: args.amount, note: args.note || '', context: { on_call: !!args.on_call, screen_share: !!args.screen_share } });
    const clear = out.action === 'release';
    /* The payee is fine.  When the owner's sealed rules are connected, they must agree as well. */
    const rules = clear && sealed ? await sealed({ amount_cents: Math.round(args.amount * 100), currency: 'INR', merchant: slug(args.payee_name) || slug(args.payee_vpa), category: 'agent-payment', payment_id: String(out.payment_id).toLowerCase() }) : null;
    const allowed = clear && (!rules || rules.verdict === 'ALLOW');
    return { allowed, case_id: out.case_id, risk_score: out.risk_score, reasons: (out.reasons || []).filter((r) => r.contribution > 0).slice(0, 4).map((r) => r.label),
      ...(rules && { owner_rules: rules }),
      next_step: allowed ? 'Payment may go ahead.' : rules ? 'Do not pay. The rules the account holder set do not allow this without them.' : 'Do not pay. Ask the account holder to complete the Kavach safety check themselves.' };
  }
  const path = '/api/cases/' + encodeURIComponent(args.case_id);
  if (name === 'get_receipt') return api(path + '/receipt');
  const { case: c } = await api(path);
  return { case_id: c.case_id, status: c.status, action: c.action, amount: c.amount, headline: c.headline };
}
