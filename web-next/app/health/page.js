'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import '../intel.css';

export default function HealthPage() {
  const [h, setH] = useState(null); const [policy, setPolicy] = useState(null); const [err, setErr] = useState(''); const [at, setAt] = useState(null);
  async function load() {
    try {
      const [hr, sr] = await Promise.all([
        fetch('/api/health', { cache: 'no-store' }),
        fetch('/api/ops/summary', { cache: 'no-store' }),
      ]);
      if (!hr.ok) throw new Error('health failed (' + hr.status + ')');
      setH(await hr.json());
      if (sr.ok) {
        const sj = await sr.json();
        setPolicy(sj.policy || null);
      }
      setAt(new Date()); setErr('');
    } catch (e) { setErr(String(e.message || e)); }
  }
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  const llm = h?.llm || {}; const p = h?.providers || {}; const f = h?.features || {}; const cs = h?.case_store || {};
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Evidence &amp; Proof · System Health</p>
          <h1>Providers, policy &amp; <em>observability</em></h1>
          <p>Live status across AI providers, active policy thresholds, feature controls, and case storage — {h?.status === 'ok' ? 'all core services healthy' : 'checking services…'}{at ? ' · updated ' + at.toLocaleTimeString('en-IN', { hour12: false }) : ''}.</p>
        </div>
        <div className="v3-header-actions">
          <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={load}><Icon name="refresh" /> Refresh</button>
          <a className="v3-btn v3-btn-primary v3-btn-sm" href="/api/health" target="_blank" rel="noopener"><Icon name="link" /> Health payload ↗</a>
        </div>
      </header>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <div className="in-health-grid" style={{ marginTop: 16 }}>
        <article className="in-hcard"><h3><Icon name="shield-check" /> Runtime</h3><div className="in-kv">
          <div className="in-kv-row"><span>status</span><strong>{h?.status || '—'}</strong></div>
          <div className="in-kv-row"><span>version</span><strong>{h?.version || '—'}</strong></div>
          <div className="in-kv-row"><span>offline</span><strong>{h ? String(!!h.offline) : '—'}</strong></div>
          <div className="in-kv-row"><span>llm.mode</span><strong>{llm.mode || '—'}</strong></div>
          <div className="in-kv-row"><span>last_model</span><strong>{llm.last_model || 'no model call yet'}</strong></div>
          <div className="in-kv-row"><span>last_latency_ms</span><strong>{llm.last_latency_ms != null ? llm.last_latency_ms + ' ms' : '—'}</strong></div>
          <div className="in-kv-row"><span>calls / fallbacks</span><strong>{(p.calls ?? 0) + ' / ' + (p.fallbacks ?? 0)}</strong></div>
          <div className="in-kv-row"><span>failures</span><strong>{p.failures ?? 0}</strong></div>
        </div></article>
        <article className="in-hcard"><h3><Icon name="graph" /> Provider chain</h3><div className="in-chain">
          {(p.chain || llm.chain || []).length === 0 ? <p className="v3-mono">No provider configured — offline templates active.</p> : (p.chain || llm.chain || []).map((name, i) => <div key={name} className={'in-chain-row' + (i > 0 ? ' is-fallback' : '')}><i />{name}</div>)}
        </div>
        <p className="v3-mono" style={{ marginTop: 8 }}>Ordered fallback with per-target cooldown. Keys are server-side only; the browser never sees them. Configured targets: {(p.configured || []).length}.</p>
        <div className="in-kv" style={{ marginTop: 8 }}>{(p.configured || []).map((c) => <div key={c.name} className="in-kv-row"><span>{c.provider}</span><strong>{c.name} {c.cooldown_s > 0 ? '· cooldown ' + c.cooldown_s + 's' : '· ready'}</strong></div>)}</div>
        </article>
        <article className="in-hcard"><h3><Icon name="doc" /> Case store</h3><div className="in-kv">
          <div className="in-kv-row"><span>store</span><strong>{cs.path || 'cases.db'}</strong></div>
          <div className="in-kv-row"><span>total cases</span><strong>{cs.cases ?? 0}</strong></div>
          {cs.counts && Object.entries(cs.counts).filter(([k]) => k !== 'total').map(([k, v]) => <div key={k} className="in-kv-row"><span>{k}</span><strong>{v}</strong></div>)}
        </div>
        <p className="v3-mono" style={{ marginTop: 8 }}>SQLite on this machine. On serverless deployments the store is per-instance (/tmp); durable cloud cases need a managed database.</p>
        </article>
        <article className="in-hcard"><h3><Icon name="eye" /> Feature switches</h3><div className="in-kv">
          {Object.entries(f).filter(([, v]) => typeof v === 'boolean').map(([k, v]) => <div key={k} className="in-kv-row"><span>{k.replaceAll('_', ' ')}</span><strong>{v ? 'enabled' : 'disabled'}</strong></div>)}
          <div className="in-kv-row"><span>operator key</span><strong>{f.operator_key ? 'required (X-Kavach-Key)' : 'off (local demo)'}</strong></div>
          <div className="in-kv-row"><span>rate limit</span><strong>{f.rate_limit_per_min ? f.rate_limit_per_min + ' req/min' : 'off'}</strong></div>
        </div></article>
        <article className="in-hcard"><h3><Icon name="scale" /> Policy</h3><div className="in-kv">
          <div className="in-kv-row"><span>voice_check_threshold</span><strong>{policy?.voice_threshold != null ? '≥ ' + Number(policy.voice_threshold).toFixed(2) : '—'}</strong></div>
          <div className="in-kv-row"><span>release_below</span><strong>{policy?.release_below != null ? '< ' + Number(policy.release_below).toFixed(2) : '—'}</strong></div>
          <div className="in-kv-row"><span>block_above</span><strong>{policy?.block_above != null ? '≥ ' + Number(policy.block_above).toFixed(2) : '—'}</strong></div>
          <div className="in-kv-row"><span>hold_minutes</span><strong>{policy?.hold_minutes != null ? policy.hold_minutes : '—'}</strong></div>
          <div className="in-kv-row"><span>max_turns</span><strong>{policy?.max_turns != null ? policy.max_turns : '—'}</strong></div>
          <div className="in-kv-row"><span>guardrail</span><strong>G1–G7 deterministic, code-only</strong></div>
        </div>
        <p className="v3-mono" style={{ marginTop: 8 }}>Active control-plane configuration. Policy thresholds are enforced strictly in code.</p></article>
        <article className="in-hcard"><h3><Icon name="target" /> Health checks</h3><div className="in-kv">
          <div className="in-kv-row"><span>API</span><strong><Link href="/verify">run live →</Link></strong></div>
          <div className="in-kv-row"><span>audit chain</span><strong><Link href="/audit">view evidence →</Link></strong></div>
          <div className="in-kv-row"><span>trust graph</span><strong><Link href="/graph">open network →</Link></strong></div>
          <div className="in-kv-row"><span>portfolio</span><strong><Link href="/analytics">analytics →</Link></strong></div>
          <div className="in-kv-row"><span>voice service</span><strong><a href="http://127.0.0.1:8010/voice/health" target="_blank" rel="noopener">:8010/voice/health ↗</a></strong></div>
        </div></article>
      </div>
      <footer className="v3-foot"><p><strong>System health</strong> · no secrets exposed · offline mode is deterministic by design.</p><div><Link href="/">Command Centre</Link><Link href="/judge">Judge & proof</Link></div></footer>
    </main>
  );
}
