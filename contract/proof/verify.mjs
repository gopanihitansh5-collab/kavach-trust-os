/* Recompute every saved Terminal 3 receipt chain, offline:  node contract/proof/verify.mjs
   Household 1 was saved as a log only, so its 17 receipts are not in this count. */
import { readFileSync, readdirSync } from 'node:fs';
import { verifyChain } from '../../web-next/lib/vault/receipts.js';

const here = new URL('./', import.meta.url);
const files = readdirSync(here).filter((f) => /^household\d+\.json$/.test(f)).sort((a, b) => parseInt(a.slice(9)) - parseInt(b.slice(9)));
let total = 0;
let bad = 0;
for (const f of files) {
  const run = JSON.parse(readFileSync(new URL(f, here), 'utf8'));
  const { ok, detail } = verifyChain(run.receipts);
  /* The head the contract itself reported at the end of the run. */
  const same = run.status.chain.head === run.receipts.at(-1).head;
  total += run.receipts.length;
  if (!ok || !same) bad += 1;
  console.log(ok && same ? 'ok  ' : 'BAD ', f.padEnd(18), detail);
}
console.log(`${total} receipts in ${files.length} chains, ${bad} broken`);
process.exit(bad || !files.length ? 1 : 0);
