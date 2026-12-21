import { backend, readJson } from '@/lib/agents/http';
import { handleRpc } from '@/lib/agents/mcp';
import { askSealed, sealedReady } from '@/lib/vault/sealed';

export const maxDuration = 60;

/* Claude Code, Cursor and other agents connect here.  Keeps no session. */
export async function POST(request) {
  const msg = await readJson(request);
  if (msg instanceof Response) {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: (await msg.json()).detail } }, { status: msg.status });
  }
  const name = (request.headers.get('user-agent') || '').split(/[/\s(]/)[0].replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40);
  const out = await handleRpc(msg, backend(request, name ? 'mcp:' + name : 'mcp'), sealedReady() ? askSealed : null);
  return out ? Response.json(out, { headers: { 'Cache-Control': 'no-store' } }) : new Response(null, { status: 202 });
}

/* No server-sent events are offered, which the protocol answers with 405. */
export function GET() { return new Response(null, { status: 405, headers: { Allow: 'POST' } }); }
