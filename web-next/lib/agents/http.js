/* Shared by the public JSON routes. */
const API_ORIGIN = process.env.KAVACH_API_ORIGIN || 'http://127.0.0.1:8000';
const LIMIT = 32 * 1024;
const refuse = (status, detail) => Response.json({ detail }, { status });

/** The parsed body, or a Response explaining why it was refused. */
export async function readJson(request) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return refuse(415, 'Send application/json.');
  const chunks = [];
  let size = 0;
  for await (const c of request.body || []) {
    size += c.length;
    if (size > LIMIT) return refuse(413, 'Request too large.');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return refuse(400, 'That is not valid JSON.'); }
}

/** A client for the Python API that carries the caller's own key and address, and nothing of ours. */
export function backend(request, client) {
  const headers = { 'Content-Type': 'application/json', 'X-Kavach-Client': client };
  for (const h of ['x-kavach-key', 'x-forwarded-for']) if (request.headers.get(h)) headers[h] = request.headers.get(h);
  return async (path, body) => {
    const r = await fetch(API_ORIGIN + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (r.ok) return r.json();
    const why = { 401: 'This needs an operator key.', 404: 'No case with that ID.', 422: 'Kavach did not accept those details.', 429: 'Too many requests. Wait a minute.' }[r.status] || `Kavach answered ${r.status}.`;
    throw Object.assign(new Error(body ? why + ' Do not pay until the check succeeds.' : why), { public: true });
  };
}
