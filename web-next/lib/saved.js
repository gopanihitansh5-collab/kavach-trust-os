/* Answers kept on this device, so a page opens at once and then brings itself up to date.

   Only lists and reference data are kept.  Payment checks, single cases, the audit proof and system
   health always come from Kavach: an old copy of those could mislead.  Nothing read with a staff key
   is ever kept, and any change made here clears the lot. */
const PREFIX = 'kavach.saved.';
const KEEP = /^\/api\/(cases\?|ops\/dashboard$|ops\/summary$|playbooks$|demo\/scenarios$|risk\/model$|graph$)/;
const FRESH_MS = 5000;
const MAX_MS = 24 * 60 * 60 * 1000;
let version = 0;
const loading = new Map();

const reply = (text) => new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } });
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
function read(url) {
  try { const x = JSON.parse(store().getItem(PREFIX + url)); return Date.now() - x.at < MAX_MS ? x : null; } catch { return null; }
}

export function forgetSaved() {
  version += 1;
  loading.clear();
  try { const s = store(); Object.keys(s).filter((k) => k.startsWith(PREFIX)).forEach((k) => s.removeItem(k)); } catch { /* storage is blocked */ }
}

/** GET through the saved copy.  `load` does the real request; `changed` is told when newer data has arrived. */
export async function getSaved(url, load, changed) {
  if (!KEEP.test(url) || !store()) return load();
  const old = read(url);
  if (old && Date.now() - old.at < FRESH_MS) return reply(old.text);
  let job = loading.get(url);
  if (!job) {
    const started = version;
    job = (async () => {
      const r = await load();
      if (!r.ok) return { r };
      const text = await r.text();
      if (started === version) {
        try { store().setItem(PREFIX + url, JSON.stringify({ at: Date.now(), text })); } catch { /* full: carry on without */ }
        if (old && old.text !== text) changed?.();
      }
      return { text };
    })().finally(() => { if (loading.get(url) === job) loading.delete(url); });
    loading.set(url, job);
  }
  if (old) { job.catch(() => {}); return reply(old.text); }
  const { r, text } = await job;
  return r ? r.clone() : reply(text);
}
