/* The owner's side of the contract.  Needs the owner's key, so run it on your own computer, never on a server.

     T3N_API_KEY=... node seal.mjs                show what is sealed now
     T3N_API_KEY=... node seal.mjs policy.json    replace the rules for this member

   One member has one set of rules: sealing new ones replaces the old ones. */
import { readFileSync } from 'node:fs';
import { T3nClient, createEthAuthInput, eth_get_address, loadWasmComponent, metamask_sign, resolveTrustAnchor, setEnvironment } from '@terminal3/t3n-sdk';

const key = process.env.T3N_API_KEY;
if (!key) { console.error('Set T3N_API_KEY to the owner key first.'); process.exit(1); }
const policy = process.argv[2] && JSON.parse(readFileSync(process.argv[2], 'utf8'));

setEnvironment('testnet');
const address = eth_get_address(key);
const t3n = new T3nClient({ trustAnchor: await resolveTrustAnchor('testnet'), wasmComponent: await loadWasmComponent(), handlers: { EthSign: metamask_sign(address, undefined, key) } });
await t3n.handshake();
const who = await t3n.authenticate(createEthAuthInput(address));
const did = String(who.value ?? who);
const contract_id = `z:${did.replace('did:t3n:', '')}:pausevault`;
const ask = (function_name, input = {}) => t3n.executeAndDecode({ contract_id, contract_version: '0.1.1', function_name, input });

console.log('member', did, '\ncontract', contract_id);
if (policy) console.log('set-policy', JSON.stringify(await ask('set-policy', policy)));
console.log('status', JSON.stringify(await ask('status'), null, 2));
