import { readJson } from '@/lib/agents/http';
import { CONTRACT, askSealed, sealedReady } from '@/lib/vault/sealed';

const headers = { 'Cache-Control': 'no-store' };
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/* Is the Terminal 3 contract being asked, and which one? */
export function GET() { return Response.json({ live: sealedReady(), contract: CONTRACT }, { headers }); }

export async function POST(request) {
  const body = await readJson(request);
  if (body instanceof Response) return body;
  if (!sealedReady()) return Response.json({ detail: 'The sealed rules are not connected here.' }, { status: 503, headers });
  const { amount_cents, currency, merchant, category, payment_id } = body || {};
  if (!Number.isSafeInteger(amount_cents) || amount_cents < 1 || [currency, merchant, category, payment_id].some((v) => typeof v !== 'string' || !v || v.length > 64)) {
    return Response.json({ detail: 'Send amount_cents, currency, merchant, category and payment_id.' }, { status: 422, headers });
  }
  try { return Response.json(await askSealed({ amount_cents, currency, merchant, category, payment_id }), { headers }); }
  catch (e) {
    if (!e.public) throw e;
    return Response.json({ detail: e.message }, { status: 502, headers });
  }
}
