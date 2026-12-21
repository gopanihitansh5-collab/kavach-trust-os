/* Server only.  Asks the owner's rules sealed in the Terminal 3 contract about one payment.

   The agent key can call check-payment and nothing else, so this file can never change the rules or
   approve a payment.  Anything but a well-formed answer is an error, and callers must not pay. */
import { NODE_URLS, invoke } from '@terminal3/t3n-client';
import { computeHead } from './receipts.js';

const TENANT = '6ec29eeb5cb122d05e006391d2c954b2390032ed';
export const CONTRACT = { network: 'testnet', name: `z:${TENANT}:pausevault`, version: '0.1.1', id: 1315 };

const refuse = (message) => Object.assign(new Error(message + ' Do not pay until the check succeeds.'), { public: true });

export const sealedReady = () => Boolean(process.env.T3N_AGENT_API_KEY);

export async function askSealed({ amount_cents, currency, merchant, category, payment_id }, send = invoke) {
  let out;
  try {
    out = await send({
      baseUrl: NODE_URLS[CONTRACT.network], apiKey: process.env.T3N_AGENT_API_KEY, timeoutMs: 20000,
      request: { contract_id: CONTRACT.name, contract_version: CONTRACT.version, function_name: 'check-payment',
        pii_did: process.env.T3N_MEMBER_DID || 'did:t3n:' + TENANT, input: { amount_cents, currency, merchant, category, payment_id } },
    });
  } catch (e) {
    console.error('terminal3 check failed', e?.status ?? '', e?.reason ?? '');
    throw refuse('The sealed rules could not be checked.');
  }
  const { verdict, reasons, receipt } = out || {};
  if (!['ALLOW', 'HOLD', 'BLOCK'].includes(verdict) || !Array.isArray(reasons)) throw refuse('The sealed rules gave no clear answer.');
  /* An ALLOW must carry a receipt for exactly this payment, and the receipt must add up. */
  const matches = receipt && receipt.verdict === verdict && receipt.amount_cents === amount_cents && receipt.currency === currency
    && receipt.merchant === merchant && receipt.category === category && receipt.payment_id === payment_id && computeHead(receipt.prev_head, receipt) === receipt.head;
  if (verdict === 'ALLOW' && !matches) throw refuse('The sealed rules returned a receipt that does not match this payment.');
  return { verdict, reasons, receipt: receipt || null, contract: CONTRACT };
}
