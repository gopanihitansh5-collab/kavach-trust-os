/* One family's vault, kept on this device.  Practice mode: the rules are the contract's rules, but
   they run in the browser and are not sealed. */
import { MockVaultWorld } from './rules.js';
import { verifyChain } from './receipts.js';

const ID = 'household';
const memory = new Map();
const fallback = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
function storage() { try { return globalThis.localStorage || fallback; } catch { return fallback; } }

export const slug = (text) => String(text || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);

export function openPracticeVault(name, { store = storage(), clock, rules } = {}) {
  const key = 'kavach.vault.' + name;
  const world = new MockVaultWorld(clock ? { clock } : {});
  const member = world.member(ID);
  let receipts = [];
  try {
    const saved = JSON.parse(store.getItem(key) || 'null');
    if (saved?.v === 1) {
      Object.assign(member, saved.member, { ledgers: new Map(saved.member.ledgers), holds: new Map(saved.member.holds), executed: new Set(saved.member.executed) });
      receipts = saved.receipts;
    }
  } catch { /* unreadable copy: start again with an empty vault */ }

  const save = () => {
    try { store.setItem(key, JSON.stringify({ v: 1, receipts, member: { ...member, ledgers: [...member.ledgers], holds: [...member.holds], executed: [...member.executed] } })); }
    catch { /* storage full or blocked: the vault still works until the page closes */ }
  };
  const ask = async (role, payment) => {
    const out = await world[role](ID).invoke('check-payment', payment);
    if (out.receipt) receipts = [...receipts, { ...out.receipt, reasons: out.reasons, by: role }];
    save();
    return out;
  };
  const vault = {
    async setRules(policy) { await world.owner(ID).invoke('set-policy', policy); save(); },
    status: () => world.owner(ID).invoke('status'),
    check: (payment) => ask('agent', payment),
    approve: (payment) => ask('owner', { ...payment, guardian_approved: true }),
    async forget() { const out = await world.owner(ID).invoke('forget'); receipts = []; save(); return out; },
    receipts: () => receipts,
    verify: () => verifyChain(receipts),
  };
  vault.ready = rules && !member.policy ? vault.setRules(rules) : Promise.resolve();
  return vault;
}

const TEXT = {
  auto_approve: 'Within the automatic limit',
  guardian_approved: 'The owner approved it',
  guardian_approval_required: 'The owner must approve this amount',
  approval_requires_owner: 'Only the owner can approve, not the agent',
  hold_expired: 'The earlier request ran out of time',
  hold_mismatch: 'The details changed after approval was requested',
  duplicate_payment: 'This payment was already made',
  currency_mismatch: 'The rules are for another currency',
  merchant_blocked: 'This payee is on the blocked list',
  merchant_not_allowed: 'This payee is not on the allowed list',
  category_not_allowed: 'This kind of spending is not allowed',
  amount_above_hold_limit: 'Above the most the rules ever allow',
  monthly_limit_exceeded: 'It would go over the monthly limit',
  daily_limit_reached: 'The daily number of payments is used up',
  no_policy: 'No rules have been saved yet',
};
export const reasonText = (code) => TEXT[code] || String(code).replaceAll('_', ' ');
