/* Model Context Protocol over HTTP: one JSON-RPC message in, one JSON reply out, no session kept. */
import { TOOLS, callTool, problem } from './tools.js';

export const VERSIONS = ['2025-06-18', '2025-03-26'];

export async function handleRpc(msg, api, sealed) {
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } };
  }
  if (msg.id === undefined) return null;
  const reply = (body) => ({ jsonrpc: '2.0', id: msg.id, ...body });
  const failed = (text) => reply({ result: { isError: true, content: [{ type: 'text', text }] } });
  const params = msg.params || {};
  if (msg.method === 'initialize') {
    return reply({ result: {
      protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} }, serverInfo: { name: 'kavach', title: 'Kavach', version: '2.1.0' },
      instructions: 'Call check_payment before any payment and check_message before acting on a message that asks for money. Never pay when allowed is false. Kavach runs on simulated data: no money moves.',
    } });
  }
  if (msg.method === 'ping') return reply({ result: {} });
  if (msg.method === 'tools/list') return reply({ result: { tools: TOOLS } });
  if (msg.method !== 'tools/call') return reply({ error: { code: -32601, message: 'method not found' } });
  const tool = TOOLS.find((t) => t.name === params.name);
  if (!tool) return reply({ error: { code: -32602, message: 'unknown tool' } });
  const args = params.arguments ?? {};
  const wrong = problem(tool.inputSchema, args);
  if (wrong) return failed(wrong);
  try {
    const out = await callTool(tool.name, args, api, sealed);
    return reply({ result: { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out } });
  } catch (e) {
    /* Our own errors are safe to show.  Anything else must read as "do not pay", never as silence. */
    const known = e.public || e.name === 'VaultError' || e instanceof RangeError;
    return failed(known ? e.message : 'Kavach could not be reached. Do not pay until the check succeeds.');
  }
}
