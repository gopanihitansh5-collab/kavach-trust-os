import { readJson } from '@/lib/agents/http';
import { analyze } from '@/lib/shield/analyze';

/* The website checks messages on the device and never calls this.  It is for other software. */
export async function POST(request) {
  const body = await readJson(request);
  if (body instanceof Response) return body;
  try { return Response.json(analyze(body?.text, body?.language || 'en'), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return Response.json({ detail: e.message }, { status: 422 });
  }
}
