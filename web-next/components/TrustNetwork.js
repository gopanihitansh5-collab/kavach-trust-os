'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GraphCanvas from '@/components/graph/GraphCanvas';
import TruthInspector from '@/components/graph/TruthInspector';
import { computeVisibleNodeIds, inrCompact } from '@/components/graph/graphModel';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'rings', label: 'Rings' },
  { key: 'reported', label: 'Reported' },
  { key: 'legit', label: 'Legit' },
];

function fmtGenerated(value) {
  const s = String(value || '');
  const m = s.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]} UTC` : s;
}

function LoadingStage() {
  return (
    <div className="tg-stage tg-stage-state" aria-busy="true">
      <div className="tg-loading">
        <span className="tg-loading-pulse" aria-hidden="true" />
        <span>Loading the trust network…</span>
      </div>
    </div>
  );
}

function InspectorSkeleton() {
  return (
    <aside className="tg-inspector" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="tg-card tg-skel-card">
          <div className="tg-skel-line w30" />
          <div className="tg-skel-line w75" />
          <div className="tg-skel-line w55" />
          <div className="tg-skel-line w65" />
        </div>
      ))}
    </aside>
  );
}

export default function TrustNetwork() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [caseData, setCaseData] = useState(null);
  const [caseError, setCaseError] = useState(null);
  const [mode, setMode] = useState('all');
  const [view, setView] = useState(null);
  const [fitSignal, setFitSignal] = useState(null);
  const [retryKey, setRetryKey] = useState(0);
  const fitSeqRef = useRef(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        ctrl.abort();
      } catch (e) {
        /* noop */
      }
    }, 20000);

    setLoading(true);
    setError(null);
    setCaseData(null);
    setCaseError(null);

    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    const caseId = params.get('case');
    const vpa = params.get('vpa');

    (async () => {
      try {
        let res;
        try {
          res = await fetch('/api/graph', {
            method: 'GET',
            signal: ctrl.signal,
            cache: 'no-store',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          });
        } catch (fe) {
          if (fe && fe.name === 'AbortError') {
            if (!alive) return;
            if (timedOut) throw new Error('The Kavach API took too long to answer.');
            return;
          }
          throw new Error("Can't reach the Kavach API.");
        }
        let json = null;
        try {
          json = await res.json();
        } catch (e) {
          json = null;
        }
        if (!res.ok) {
          const detail = json && json.detail ? String(json.detail) : '';
          throw new Error(detail || `Request failed (HTTP ${res.status}).`);
        }
        if (!json) throw new Error('The Kavach API returned an empty response.');
        if (!alive) return;

        let caseJson = null;
        if (caseId) {
          try {
            const cr = await fetch('/api/graph/case/' + encodeURIComponent(caseId), {
              method: 'GET',
              signal: ctrl.signal,
              cache: 'no-store',
              credentials: 'same-origin',
              headers: { Accept: 'application/json' },
            });
            if (cr.ok) {
              try {
                caseJson = await cr.json();
              } catch (e) {
                caseJson = null;
              }
              if (!caseJson && alive) setCaseError(`Case ${caseId} could not be read. Showing the full network.`);
            } else if (alive) {
              setCaseError(
                cr.status === 404
                  ? `Case ${caseId} was not found. Showing the full network.`
                  : `Could not load case ${caseId}. Showing the full network.`
              );
            }
          } catch (ce) {
            if (ce && ce.name === 'AbortError') {
              if (!alive) return;
              if (timedOut) throw new Error('The Kavach API took too long to answer.');
              return;
            }
            if (alive) setCaseError(`Could not load case ${caseId}. Showing the full network.`);
          }
        }
        if (!alive) return;

        setData(json);
        setCaseData(caseJson);

        if (caseJson && caseJson.focus_id && (json.nodes || []).some((n) => n.id === caseJson.focus_id)) {
          setView({ type: 'node', id: caseJson.focus_id });
        } else if (vpa) {
          const match = (json.nodes || []).find((n) => n.type === 'payee' && (n.vpa === vpa || n.id === 'payee:' + vpa));
          if (match) {
            setView({ type: 'node', id: match.id });
            fitSeqRef.current += 1;
            setFitSignal({ kind: 'node', id: match.id, k: 1.35, n: fitSeqRef.current });
          }
        }
        setLoading(false);
      } catch (e) {
        if (!alive) return;
        if (e && e.name === 'AbortError') return;
        setError(e && e.message ? e.message : "Can't reach the Kavach API.");
        setLoading(false);
      } finally {
        clearTimeout(timer);
      }
    })();

    return () => {
      alive = false;
      clearTimeout(timer);
      try {
        ctrl.abort();
      } catch (e) {
        /* noop */
      }
    };
  }, [retryKey]);

  const visibleIds = useMemo(() => computeVisibleNodeIds(data, mode), [data, mode]);

  useEffect(() => {
    if (!data || !view) return;
    if (view.type === 'node' && !visibleIds.has(view.id)) setView(null);
    else if (view.type === 'ring' && mode !== 'all' && mode !== 'rings') setView(null);
  }, [mode, data, visibleIds, view]);

  const focusNodes = useMemo(() => {
    if (!caseData) return null;
    const ids = new Set();
    for (const n of caseData.nodes || []) if (n && n.id) ids.add(n.id);
    for (const id of caseData.path_node_ids || []) if (id) ids.add(id);
    if (caseData.focus_id) ids.add(caseData.focus_id);
    return ids;
  }, [caseData]);

  const handleCanvasSelect = useCallback((next) => {
    if (!next) {
      setView(null);
      return;
    }
    if (next.type === 'node' || next.type === 'ring') setView({ type: next.type, id: next.id });
  }, []);
  const handleSelectNode = useCallback((id) => setView({ type: 'node', id }), []);
  const handleSelectRing = useCallback((id) => setView({ type: 'ring', id }), []);
  const handleClear = useCallback(() => setView(null), []);
  const handleFitRing = useCallback((id) => {
    fitSeqRef.current += 1;
    setFitSignal({ kind: 'ring', id, n: fitSeqRef.current });
  }, []);

  const retry = useCallback(() => {
    setData(null);
    setCaseData(null);
    setCaseError(null);
    setView(null);
    setError(null);
    setLoading(true);
    setRetryKey((k) => k + 1);
  }, []);

  const stats = data ? data.stats || {
    nodes: (data.nodes || []).length,
    edges: (data.edges || []).length,
    rings: (data.rings || []).length,
    reported_payees: (data.nodes || []).filter((n) => n.type === 'payee' && n.reported).length,
    unreported_in_rings: (data.nodes || []).filter((n) => n.type === 'payee' && n.ring_id && !n.reported).length,
    value_at_risk: (data.rings || []).reduce((sum, r) => sum + (Number(r.value_at_risk) || 0), 0),
  } : null;

  const insights = (data && Array.isArray(data.insights) && data.insights) || [];
  const syntheticNote = data
    ? [
        data.synthetic === false ? 'Graph snapshot' : 'Synthetic demo network',
        data.generated_at ? `generated ${fmtGenerated(data.generated_at)}` : null,
        data.version ? `API v${data.version}` : null,
        `deterministic layout seed ${data.layout_seed != null ? data.layout_seed : 7}`,
        'not real customer data',
      ].filter(Boolean).join(' · ')
    : '';

  const showLoading = loading && !data;
  const showError = !loading && error && !data;
  const hasData = !!data;

  return (
    <main className="tg-page">
      <header className="tg-hero">
        <p className="eyebrow is-gold">Trust Graph · Synthetic demo network</p>
        <h1>Every payment is a node. <em>Fraud lives in the edges.</em></h1>
        <p className="tg-lede">
          Payers, payees, shared handsets and aggregated payer cohorts form one network: money moves through mule hubs to cash-out points, and three fraud rings surface in the edges a single-payment check can miss.
        </p>
        {stats && (
          <div className="tg-pills" aria-label="Network summary">
            <span className="tg-pill">{stats.nodes} entities</span>
            <span className="tg-pill">{stats.edges} links</span>
            <span className="tg-pill">{stats.rings} rings</span>
            <span className="tg-pill">{inrCompact(stats.value_at_risk)} value at risk</span>
            <span className="tg-pill">{stats.reported_payees} reported payees</span>
            <span className="tg-pill is-accent">
              {stats.unreported_in_rings} unreported {Number(stats.unreported_in_rings) === 1 ? 'account' : 'accounts'} found in the graph
            </span>
          </div>
        )}
      </header>

      <div className="tg-toolbar">
        <div className="tg-seg" role="group" aria-label="Network filters">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={mode === f.key ? 'is-active' : ''}
              aria-pressed={mode === f.key}
              onClick={() => setMode(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="tg-hint">Drag to pan · scroll to zoom · click a node to inspect · double-click to focus</p>
      </div>

      <div className="tg-grid">
        {showLoading ? (
          <LoadingStage />
        ) : showError ? (
          <div className="tg-stage tg-stage-state">
            <div className="tg-error-card" role="alert">
              <p className="tg-eyebrow">Connection error</p>
              <h2>Can't reach the Kavach API.</h2>
              {error && error !== "Can't reach the Kavach API." && <p className="tg-error-detail">{error}</p>}
              <p className="tg-error-hint">Is the FastAPI server on :8000 running?</p>
              <button type="button" className="btn btn-gold" onClick={retry}>Try again</button>
            </div>
          </div>
        ) : hasData && (data.nodes || []).length === 0 ? (
          <div className="tg-stage tg-stage-state">
            <div className="tg-error-card">
              <p className="tg-eyebrow">Empty graph</p>
              <h2>No entities in this network yet.</h2>
              <p className="tg-error-hint">The API answered, but there are no nodes to draw.</p>
            </div>
          </div>
        ) : hasData ? (
          <GraphCanvas
            data={data}
            view={view}
            onSelect={handleCanvasSelect}
            mode={mode}
            caseData={caseData}
            focusNodes={focusNodes}
            fitSignal={fitSignal}
          />
        ) : null}

        {showLoading ? (
          <InspectorSkeleton />
        ) : showError ? (
          <aside className="tg-inspector">
            <section className="tg-card">
              <p className="tg-sec-h">Inspector</p>
              <h2 className="tg-card-title">Network unavailable</h2>
              <p className="tg-empty-line">The inspector fills in once /api/graph responds.</p>
            </section>
          </aside>
        ) : hasData ? (
          <TruthInspector
            data={data}
            view={view}
            onSelectNode={handleSelectNode}
            onSelectRing={handleSelectRing}
            onClear={handleClear}
            onFitRing={handleFitRing}
            caseData={caseData}
            caseError={caseError}
          />
        ) : null}
      </div>

      {hasData && (
        <footer className="tg-insights">
          {insights.length > 0 && (
            <div className="tg-insight-grid">
              {insights.map((ins, i) => {
                const tone = ['risk', 'warn', 'info', 'ok'].includes(ins.tone) ? ins.tone : 'info';
                return (
                  <article key={i} className={`tg-insight tg-insight-${tone}`}>
                    <span className="tg-insight-mark" aria-hidden="true" />
                    <div>
                      <h3>{ins.title}</h3>
                      <p>{ins.text}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <p className="tg-synthetic">{syntheticNote}</p>
        </footer>
      )}
    </main>
  );
}
