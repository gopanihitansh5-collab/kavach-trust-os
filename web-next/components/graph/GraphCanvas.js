'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildGraphLayout,
  clamp,
  computeEdgeCurve,
  computeVisibleNodeIds,
  hashString,
  hexToRgba,
  inflatedHull,
  pct,
  quadPoint,
  ringColor,
  riskLabelFor,
  riskPercent,
  roleLabel,
  truncate,
  inr,
} from '@/components/graph/graphModel';

/* ------------------------------------------------------------------ drawing helpers */

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function traceCurve(ctx, curve) {
  ctx.beginPath();
  ctx.moveTo(curve.sx, curve.sy);
  ctx.quadraticCurveTo(curve.cx, curve.cy, curve.ex, curve.ey);
}

function drawArrow(ctx, curve, color, size) {
  const ang = Math.atan2(curve.ey - curve.cy, curve.ex - curve.cx);
  ctx.save();
  ctx.translate(curve.ex, curve.ey);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, size * 0.52);
  ctx.lineTo(-size * 0.76, 0);
  ctx.lineTo(-size, -size * 0.52);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawGraphEdge(ctx, edge, curve, alpha, opts) {
  const source = opts.source;
  const weight = Number(edge.weight) || 0;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (edge.type === 'shared_device') {
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(227,138,126,.6)';
    traceCurve(ctx, curve);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (source && source.type === 'cohort') {
    const toneRisk = edge.tone === 'risk' || edge.tone === 'mule';
    const toneWarn = edge.tone === 'warn';
    ctx.setLineDash([1.5, 3.5]);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = toneRisk ? 'rgba(220,82,91,.38)' : toneWarn ? 'rgba(229,163,59,.45)' : 'rgba(24,182,164,.35)';
    traceCurve(ctx, curve);
    ctx.stroke();
    ctx.setLineDash([]);
    const pt = quadPoint(curve, 0.55);
    const text = '×' + (Number(edge.count) || 0);
    ctx.font = '600 10px "Spline Sans Mono", ui-monospace, monospace';
    const tw = ctx.measureText(text).width;
    const pw = tw + 10;
    const ph = 16;
    const badgeRect = { x: pt.x - pw / 2, y: pt.y - ph / 2, w: pw, h: ph };
    const placedBadges = opts.placed || [];
    for (const pr of placedBadges) {
      if (badgeRect.x < pr.x + pr.w && badgeRect.x + badgeRect.w > pr.x && badgeRect.y < pr.y + pr.h && badgeRect.y + badgeRect.h > pr.y) {
        ctx.restore();
        return;
      }
    }
    placedBadges.push(badgeRect);
    roundRectPath(ctx, pt.x - pw / 2, pt.y - ph / 2, pw, ph, 8);
    ctx.fillStyle = 'rgba(10,24,48,.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = toneRisk ? 'rgba(244,120,127,.95)' : toneWarn ? '#e5a33b' : 'rgba(94,234,212,.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, pt.x, pt.y + 0.5);
    ctx.restore();
    return;
  }

  const isSubtype = edge.subtype === 'cashout' || edge.subtype === 'layering';
  let stroke = 'rgba(45,212,191,.38)';
  let dash = null;
  let width = 1 + weight * 2.2;
  if (isSubtype) {
    dash = [5, 4];
    stroke = '#d9606a';
    width = 1.2 + weight * 2.4;
  } else if (edge.tone === 'warn') {
    stroke = 'rgba(229,163,59,.62)';
  } else if (edge.tone === 'risk' || edge.tone === 'mule') {
    stroke = 'rgba(220,82,91,.55)';
  }
  if (dash) ctx.setLineDash(dash);
  ctx.lineWidth = width;
  ctx.strokeStyle = stroke;
  if (opts.selectedEdge) {
    ctx.save();
    ctx.globalAlpha = alpha * 0.24;
    ctx.lineWidth = width + 6;
    ctx.strokeStyle = isSubtype ? 'rgba(217,96,106,.8)' : 'rgba(45,212,191,.85)';
    traceCurve(ctx, curve);
    ctx.stroke();
    ctx.restore();
  }
  traceCurve(ctx, curve);
  ctx.stroke();

  const arrowColor = isSubtype
    ? '#e08a8f'
    : edge.tone === 'warn'
      ? 'rgba(229,163,59,.85)'
      : edge.tone === 'risk' || edge.tone === 'mule'
        ? 'rgba(230,110,116,.85)'
        : 'rgba(45,212,191,.55)';
  drawArrow(ctx, curve, arrowColor, 6.2 + weight * 1.4);

  if (opts.isCasePath) {
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = opts.reduced ? 0 : -((opts.time / 42) % 12);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#2dd4bf';
    traceCurve(ctx, curve);
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = alpha * 0.22;
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#2dd4bf';
    traceCurve(ctx, curve);
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawGraphNode(ctx, n, alpha, opts) {
  const { selected, hovered, searchMatch, pathNode, flash, time, reduced } = opts;
  ctx.save();
  ctx.globalAlpha = alpha * (n.type === 'cohort' ? 0.75 : 1);

  if (pathNode) {
    const t = reduced ? 0.65 : 0.5 + 0.5 * Math.sin(time / 320);
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 6 + 2 * t, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(45,212,191,${0.4 + 0.42 * t})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (flash > 0 && n.role === 'cashout') {
    const glow = ctx.createRadialGradient(n.x, n.y, n.r * 0.4, n.x, n.y, n.r + 24);
    glow.addColorStop(0, `rgba(45,212,191,${0.36 * flash})`);
    glow.addColorStop(1, 'rgba(45,212,191,0)');
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 24, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 6, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(45,212,191,${0.55 * flash})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  if (hovered) {
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  if (searchMatch) {
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 6, 0, Math.PI * 2);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(45,212,191,.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (selected) {
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 7, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(45,212,191,.26)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (n.type === 'payee') {
    const isRed = n.trust_level === 'high_risk' || n.role === 'mule_hub' || n.role === 'mule_shell' || n.role === 'cashout';
    const isNew = !isRed && (n.trust_level === 'new' || n.trust_level === 'unknown');
    const fill = isRed ? '#3a1620' : isNew ? '#2b2416' : '#10261f';
    const stroke = isRed ? '#e0565f' : isNew ? '#e5a33b' : '#18b6a4';
    if (n.reported) {
      const glowR = n.r + 13;
      const glow = ctx.createRadialGradient(n.x, n.y, n.r * 0.55, n.x, n.y, glowR);
      glow.addColorStop(0, isRed ? 'rgba(220,82,91,.34)' : 'rgba(220,82,91,.22)');
      glow.addColorStop(1, 'rgba(220,82,91,0)');
      ctx.beginPath();
      ctx.arc(n.x, n.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(n.x, n.y, Math.max(2, n.r - 3.5), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (n.verified_merchant) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r + 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(45,212,191,.62)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (n.role === 'cashout') {
      ctx.fillStyle = '#fde8e8';
      ctx.font = 'bold 10px Inter, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('₹', n.x, n.y + 0.5);
    }
    if (n.reported) {
      const a = -Math.PI / 4;
      const bx = n.x + Math.cos(a) * (n.r + 1);
      const by = n.y + Math.sin(a) * (n.r + 1);
      const tx = n.x + Math.cos(a) * (n.r + 7.5);
      const ty = n.y + Math.sin(a) * (n.r + 7.5);
      const px = -Math.sin(a) * 3.4;
      const py = Math.cos(a) * 3.4;
      ctx.beginPath();
      ctx.moveTo(bx + px, by + py);
      ctx.lineTo(bx - px, by - py);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fillStyle = '#dc525b';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(30,8,6,.65)';
      ctx.stroke();
    }
  } else if (n.type === 'customer') {
    roundRectPath(ctx, n.x - 10, n.y - 10, 20, 20, 6);
    ctx.fillStyle = '#1e2d44';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2dd4bf';
    ctx.stroke();
    ctx.fillStyle = '#2dd4bf';
    ctx.font = 'bold 9px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', n.x, n.y + 0.5);
  } else if (n.type === 'device') {
    ctx.beginPath();
    ctx.moveTo(n.x, n.y - 8);
    ctx.lineTo(n.x + 8, n.y);
    ctx.lineTo(n.x, n.y + 8);
    ctx.lineTo(n.x - 8, n.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(227,138,126,.18)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#e38a7e';
    ctx.stroke();
  } else if (n.type === 'cohort') {
    ctx.beginPath();
    ctx.arc(n.x, n.y, 14, 0, Math.PI * 2);
    ctx.setLineDash([2.5, 3.2]);
    ctx.strokeStyle = 'rgba(45,212,191,.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(n.x + Math.cos(a) * 7.5, n.y + Math.sin(a) * 7.5, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(45,212,191,.68)';
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r || 10, 0, Math.PI * 2);
    ctx.fillStyle = '#1e2d44';
    ctx.fill();
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function buildParticles(layout) {
  const eligible = [];
  for (const e of layout.edges) {
    if (e.type !== 'payment') continue;
    if (!(Number(e.amount) >= 5000 || e.subtype === 'cashout')) continue;
    eligible.push(e);
  }
  eligible.sort((a, b) => {
    const sa = a.subtype === 'cashout' ? 1 : 0;
    const sb = b.subtype === 'cashout' ? 1 : 0;
    if (sa !== sb) return sb - sa;
    const wa = Number(a.weight) || 0;
    const wb = Number(b.weight) || 0;
    if (wb !== wa) return wb - wa;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
  return eligible.slice(0, 30).map((e) => {
    const h = hashString(String(e.id || e.source + e.target));
    const phase = ((h >>> 3) % 1000) / 1000;
    let speed = 0.05;
    if (e.subtype === 'cashout' || e.subtype === 'layering') speed = 0.11;
    else if (e.tone === 'risk' || e.tone === 'mule') speed = 0.12;
    else if (e.tone === 'warn') speed = 0.08;
    else speed = 0.05;
    speed *= 0.85 + (h % 40) / 100;
    return { edgeId: e.id, phase, speed };
  });
}

function tooltipMetric(n) {
  if (n.type === 'payee') {
    return `Mule ${pct(n.mule_score)} · ${Number(n.payers_24h) || 0} payers · ${inr(n.amount_in_24h)} in`;
  }
  if (n.type === 'customer') return `Paid ${inr(n.amount_out_24h)} in 24h`;
  if (n.type === 'device') return `Shared handset · ${(n.owners || []).length} accounts`;
  if (n.type === 'cohort') return `×${n.cohortCount || 0} payers · ${inr(n.amount_out_24h)}`;
  return n.sublabel || '';
}

/* ------------------------------------------------------------------ component */

export default function GraphCanvas({ data, view, onSelect, mode, caseData, focusNodes, fitSignal }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const tooltipRef = useRef(null);
  const engineRef = useRef(null);
  const easeRef = useRef(null);
  const rafRef = useRef(0);
  const loopRef = useRef(null);
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0, nodeId: null, pointerId: null });
  const appliedFitRef = useRef(0);
  const lastRingViewRef = useRef(null);
  const replayUntilRef = useRef(0);
  const replayTimerRef = useRef(null);
  const searchBlurRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [readyTick, setReadyTick] = useState(0);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [hover, setHover] = useState(null);
  const [replayOn, setReplayOn] = useState(false);

  const visibleIds = useMemo(() => computeVisibleNodeIds(data, mode), [data, mode]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !data || !Array.isArray(data.nodes)) return [];
    const out = [];
    for (const n of data.nodes) {
      if (visibleIds && !visibleIds.has(n.id)) continue;
      const hay = [n.label, n.vpa, n.sublabel, n.id].filter(Boolean).join(' ').toLowerCase();
      if (hay.indexOf(q) !== -1) out.push(n);
      if (out.length >= 24) break;
    }
    return out;
  }, [data, query, visibleIds]);

  const searchMatchIds = useMemo(() => new Set(searchResults.map((n) => n.id)), [searchResults]);
  const searchMatches = searchResults.slice(0, 6);

  const latestRef = useRef({});
  latestRef.current = {
    data,
    view,
    mode,
    caseData,
    focusNodes,
    fitSignal,
    visibleIds,
    query,
    searchMatchIds,
    onSelect,
  };

  const requestDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame((now) => {
      if (loopRef.current) loopRef.current(now);
    });
  }, []);

  function computeFitFor(eng, ids, padding = 70, maxK = 3.2) {
    if (!eng || !eng.size || !eng.size.w || !eng.size.h) return null;
    const w = eng.size.w;
    const h = eng.size.h;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let count = 0;
    for (const n of eng.layout.nodes) {
      if (ids && !ids.has(n.id)) continue;
      const pad = (n.r || 10) + 6;
      if (n.x - pad < minX) minX = n.x - pad;
      if (n.x + pad > maxX) maxX = n.x + pad;
      if (n.y - pad < minY) minY = n.y - pad;
      if (n.y + pad > maxY) maxY = n.y + pad;
      count++;
    }
    if (!count) return null;
    const bw = Math.max(maxX - minX, 48);
    const bh = Math.max(maxY - minY, 48);
    const pad = Math.min(padding, Math.max(36, Math.min(w, h) * 0.14));
    const availW = Math.max(80, w - pad * 2);
    const availH = Math.max(80, h - pad * 2);
    const k = clamp(Math.min(availW / bw, availH / bh, maxK), 0.4, 3.2);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return { x: w / 2 - cx * k, y: h / 2 - cy * k, k };
  }

  function startEase(target, duration = 350) {
    const eng = engineRef.current;
    if (!eng || !target) return;
    if (eng.reducedMotion || duration <= 0) {
      eng.camera = target;
      easeRef.current = null;
      requestDraw();
      return;
    }
    easeRef.current = { from: { ...eng.camera }, to: target, start: performance.now(), duration };
    requestDraw();
  }

  function fitIds(ids, animate = true) {
    const eng = engineRef.current;
    if (!eng) return;
    const target = computeFitFor(eng, ids, 70);
    if (!target) return;
    if (animate) startEase(target, 350);
    else {
      eng.camera = target;
      easeRef.current = null;
      requestDraw();
    }
  }

  function fitAll(animate = true) {
    const eng = engineRef.current;
    if (!eng) return;
    fitIds(eng.visibleIds, animate);
  }

  function fitRing(ringId, animate = true) {
    const eng = engineRef.current;
    if (!eng) return;
    const ring = eng.ringById.get(ringId);
    if (!ring) return;
    const ids = new Set();
    for (const id of ring.member_ids || []) {
      if (eng.layout.nodeById.has(id)) ids.add(id);
    }
    for (const n of eng.layout.nodes) {
      if (n.type !== 'device' && n.type !== 'cohort') continue;
      if (n.ring_id === ring.id || (Array.isArray(n.ring_ids) && n.ring_ids.includes(ring.id))) ids.add(n.id);
    }
    fitIds(ids, animate);
  }

  function centerOnNode(node, k) {
    const eng = engineRef.current;
    if (!eng || !node || !eng.size.w || !eng.size.h) return;
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) return;
    const kk = clamp(k || Math.max(eng.camera.k, 1.25), 0.4, 3.2);
    const target = { x: eng.size.w / 2 - node.x * kk, y: eng.size.h / 2 - node.y * kk, k: kk };
    startEase(target, 320);
  }

  function focusTwoHop(nodeId) {
    const eng = engineRef.current;
    if (!eng) return;
    const seen = new Set([nodeId]);
    let frontier = [nodeId];
    for (let hop = 0; hop < 2; hop++) {
      const next = [];
      for (const id of frontier) {
        const neigh = eng.layout.adjacency.get(id);
        if (!neigh) continue;
        for (const nb of neigh) {
          if (seen.has(nb)) continue;
          if (eng.visibleIds && !eng.visibleIds.has(nb)) continue;
          seen.add(nb);
          next.push(nb);
        }
      }
      frontier = next;
    }
    const target = computeFitFor(eng, seen, 70, 1.6);
    if (target) startEase(target, 360);
  }

  function zoomBy(factor) {
    const eng = engineRef.current;
    if (!eng || !eng.size.w || !eng.size.h) return;
    const cam = eng.camera;
    const nk = clamp(cam.k * factor, 0.4, 3.2);
    const wx = (eng.size.w / 2 - cam.x) / cam.k;
    const wy = (eng.size.h / 2 - cam.y) / cam.k;
    startEase({ x: eng.size.w / 2 - wx * nk, y: eng.size.h / 2 - wy * nk, k: nk }, 160);
  }

  function initialFit(eng) {
    if (!eng || !eng.size || !eng.size.w || !eng.size.h) return;
    const latest = latestRef.current;
    const fs = latest.fitSignal;
    let target = null;
    if (fs && fs.kind === 'node' && fs.id) {
      const node = eng.layout.nodeById.get(fs.id);
      if (node) {
        const k = clamp(fs.k || 1.35, 0.4, 3.2);
        target = { x: eng.size.w / 2 - node.x * k, y: eng.size.h / 2 - node.y * k, k };
        appliedFitRef.current = fs.n;
      }
    }
    if (!target && eng.focusIds && eng.focusIds.size) target = computeFitFor(eng, eng.focusIds, 70);
    if (!target) target = computeFitFor(eng, eng.visibleIds, 70);
    if (target) {
      eng.camera = target;
      easeRef.current = null;
      eng.needsInitialFit = false;
      requestDraw();
    }
  }

  /* ------------------------------------------------------------------ engine init */

  useEffect(() => {
    if (!data) return;
    const stage = stageRef.current;
    const rect = stage ? stage.getBoundingClientRect() : { width: 0, height: 0 };
    const w = Math.max(0, Math.round(rect.width));
    const h = Math.max(0, Math.round(rect.height));
    const targetAspect = w && h ? clamp((w - 100) / Math.max(1, h - 100), 0.75, 1.9) : 1.55;
    const layout = buildGraphLayout(data, targetAspect);
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const reduced = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
    const rings = Array.isArray(data.rings) ? data.rings : [];
    const ringById = new Map(rings.map((r) => [r.id, r]));
    const particles = buildParticles(layout);
    const latest = latestRef.current;
    const caseNodeIds = latest.caseData
      ? [...(latest.caseData.path_node_ids || []), ...(latest.caseData.focus_id ? [latest.caseData.focus_id] : [])]
      : [];
    const eng = {
      layout,
      rings,
      ringById,
      particles,
      hasParticles: particles.length > 0,
      size: { w, h },
      dpr,
      camera: { x: 0, y: 0, k: 1 },
      view: latest.view || null,
      mode: latest.mode || 'all',
      visibleIds: latest.visibleIds || new Set(layout.nodes.map((n) => n.id)),
      focusIds: latest.focusNodes || null,
      query: latest.query || '',
      searchIds: latest.searchMatchIds || new Set(),
      pathNodeIds: new Set(caseNodeIds),
      pathEdgeIds: new Set(latest.caseData ? latest.caseData.path_edge_ids || [] : []),
      reducedMotion: reduced,
      needsInitialFit: true,
      hoverId: null,
      replayUntil: replayUntilRef.current || 0,
    };
    engineRef.current = eng;
    lastRingViewRef.current = null;
    const canvas = canvasRef.current;
    if (canvas && w && h) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    initialFit(eng);
    setReadyTick((t) => t + 1);
    requestDraw();
  }, [data, requestDraw]);

  /* ------------------------------------------------------------------ canvas sizing */

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const applySize = () => {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const eng = engineRef.current;
      if (eng && eng.size && eng.size.w === w && eng.size.h === h && eng.dpr === dpr) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      if (eng) {
        const oldW = eng.size ? eng.size.w : 0;
        const oldH = eng.size ? eng.size.h : 0;
        eng.size = { w, h };
        eng.dpr = dpr;
        if (eng.needsInitialFit) {
          initialFit(eng);
        } else if (oldW && oldH) {
          const ids = eng.focusIds && eng.focusIds.size ? eng.focusIds : eng.visibleIds;
          const target = computeFitFor(eng, ids, 70);
          if (target) {
            eng.camera = target;
            easeRef.current = null;
          }
        }
        requestDraw();
      }
    };
    applySize();
    const ro = new ResizeObserver(applySize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [requestDraw]);

  /* ------------------------------------------------------------------ prop sync */

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.view = view || null;
    eng.mode = mode || 'all';
    eng.visibleIds = visibleIds;
    eng.focusIds = focusNodes || null;
    eng.query = query;
    eng.searchIds = searchMatchIds;
    eng.pathNodeIds = new Set(
      caseData ? [...(caseData.path_node_ids || []), ...(caseData.focus_id ? [caseData.focus_id] : [])] : []
    );
    eng.pathEdgeIds = new Set(caseData ? caseData.path_edge_ids || [] : []);
    requestDraw();
  }, [view, mode, visibleIds, focusNodes, query, searchMatchIds, caseData, data, requestDraw]);

  /* ------------------------------------------------------------------ fit signal + ring selection */

  useEffect(() => {
    const eng = engineRef.current;
    const fs = fitSignal;
    if (!eng || !fs || !fs.n || appliedFitRef.current === fs.n) return;
    appliedFitRef.current = fs.n;
    if (fs.kind === 'ring' && fs.id) fitRing(fs.id, true);
    else if (fs.kind === 'node' && fs.id) {
      const node = eng.layout.nodeById.get(fs.id);
      if (node) centerOnNode(node, fs.k || Math.max(eng.camera.k, 1.25));
    } else if (fs.kind === 'ids' && fs.ids) {
      fitIds(new Set(fs.ids), true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal, readyTick]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (view && view.type === 'ring') {
      if (lastRingViewRef.current !== view.id) {
        lastRingViewRef.current = view.id;
        fitRing(view.id, true);
      }
    } else {
      lastRingViewRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, readyTick]);

  /* ------------------------------------------------------------------ main draw loop */

  function drawFrame(now) {
    const eng = engineRef.current;
    const canvas = canvasRef.current;
    if (!eng || !canvas) return;
    const time = typeof now === 'number' ? now : performance.now();

    if (easeRef.current) {
      const e = easeRef.current;
      const t = clamp((time - e.start) / e.duration, 0, 1);
      const p = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      eng.camera = {
        x: e.from.x + (e.to.x - e.from.x) * p,
        y: e.from.y + (e.to.y - e.from.y) * p,
        k: e.from.k + (e.to.k - e.from.k) * p,
      };
      if (t >= 1) easeRef.current = null;
    }

    const w = eng.size.w;
    const h = eng.size.h;
    if (!w || !h) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = eng.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cam = eng.camera;
    const visibleIds = eng.visibleIds || new Set();
    const layout = eng.layout;
    const nodeById = layout.nodeById;
    const view = eng.view;
    const mode = eng.mode || 'all';
    const pathNodeIds = eng.pathNodeIds || new Set();
    const pathEdgeIds = eng.pathEdgeIds || new Set();
    const searchIds = eng.searchIds || new Set();
    const reduced = eng.reducedMotion;

    let selNodeId = null;
    let selRing = null;
    if (view && view.type === 'node') selNodeId = view.id;
    else if (view && view.type === 'ring') selRing = eng.ringById.get(view.id) || null;

    let neighbourIds = null;
    if (selNodeId) {
      neighbourIds = new Set([selNodeId]);
      const adj = layout.adjacency.get(selNodeId);
      if (adj) for (const id of adj) neighbourIds.add(id);
    }
    let ringActive = null;
    if (selRing) {
      ringActive = new Set(selRing.member_ids || []);
      for (const n of layout.nodes) {
        if (n.type !== 'device' && n.type !== 'cohort') continue;
        if (n.ring_id === selRing.id || (Array.isArray(n.ring_ids) && n.ring_ids.includes(selRing.id))) ringActive.add(n.id);
      }
    }

    const nodeAlpha = (n) => {
      if (!visibleIds.has(n.id)) return 0;
      if (selRing && ringActive && !ringActive.has(n.id)) return 0.16;
      if (selNodeId && neighbourIds && !neighbourIds.has(n.id)) return 0.16;
      if (eng.focusIds && eng.focusIds.size && !eng.focusIds.has(n.id)) return 0.16;
      return 1;
    };
    const edgeAlphaFor = (e) => {
      if (!visibleIds.has(e.source) || !visibleIds.has(e.target)) return 0;
      if (selRing && ringActive && (!ringActive.has(e.source) || !ringActive.has(e.target))) return 0.16;
      if (selNodeId && e.source !== selNodeId && e.target !== selNodeId) return 0.16;
      if (eng.focusIds && eng.focusIds.size && (!eng.focusIds.has(e.source) || !eng.focusIds.has(e.target))) return 0.16;
      return 1;
    };

    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.k, cam.k);

    /* ---- rings ---- */
    const ringLabels = [];
    if ((mode === 'all' || mode === 'rings') && eng.rings.length) {
      eng.rings.forEach((ring, idx) => {
        const members = (ring.member_ids || []).map((id) => nodeById.get(id)).filter(Boolean);
        if (!members.length) return;
        if (!members.some((n) => visibleIds.has(n.id))) return;
        const color = ringColor(ring.id, idx);
        const hull = inflatedHull(members.map((n) => ({ x: n.x, y: n.y })), 28);
        if (hull.length < 3) return;
        const isSel = !!(selRing && selRing.id === ring.id);
        const ringDim = !!(selNodeId && !members.some((n) => n.id === selNodeId || (ringActive && ringActive.has(n.id))));
        const trace = () => {
          ctx.beginPath();
          hull.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.closePath();
        };
        ctx.save();
        ctx.globalAlpha = ringDim ? 0.35 : 1;
        trace();
        ctx.fillStyle = hexToRgba(color, isSel ? 0.17 : 0.1);
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = (ringDim ? 0.35 : 1) * 0.07;
        ctx.strokeStyle = color;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 18;
        trace();
        ctx.stroke();
        ctx.lineWidth = 10;
        trace();
        ctx.stroke();
        ctx.restore();
        trace();
        ctx.setLineDash(isSel ? [8, 5] : [6, 6]);
        ctx.lineWidth = isSel ? 1.7 : 1.1;
        ctx.strokeStyle = hexToRgba(color, isSel ? 0.72 : 0.35);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        ringLabels.push({ ring, idx, color, members, hull, isSel, dim: ringDim });
      });
    }

    /* ---- edges ---- */
    const edgeGeoms = new Map();
    const frameBadges = [];
    for (const e of layout.edges) {
      const a = edgeAlphaFor(e);
      if (a <= 0) continue;
      const s = nodeById.get(e.source);
      const t = nodeById.get(e.target);
      if (!s || !t) continue;
      const curve = computeEdgeCurve(s, t, e);
      edgeGeoms.set(e.id, { curve, alpha: a });
      const selectedEdge = !!(selNodeId && (e.source === selNodeId || e.target === selNodeId));
      drawGraphEdge(ctx, e, curve, a, {
        source: s,
        target: t,
        time,
        selectedEdge,
        isCasePath: pathEdgeIds.has(e.id),
        reduced,
        placed: frameBadges,
      });
    }

    /* ---- money-flow particles ---- */
    const replayActive = !!(eng.replayUntil && time < eng.replayUntil);
    if (!reduced && eng.particles.length) {
      for (const p of eng.particles) {
        const g = edgeGeoms.get(p.edgeId);
        if (!g || g.alpha < 0.5) continue;
        const sp = p.speed * (replayActive ? 3 : 1);
        const t = (p.phase + (time / 1000) * sp) % 1;
        const pt = quadPoint(g.curve, t);
        ctx.save();
        ctx.fillStyle = 'rgba(45,212,191,.22)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ccfbf1';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
        if (replayActive) {
          const pt2 = quadPoint(g.curve, (t + 0.5) % 1);
          ctx.globalAlpha = 0.65;
          ctx.beginPath();
          ctx.arc(pt2.x, pt2.y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    /* ---- nodes ---- */
    const typeOrder = { cohort: 0, customer: 1, payee: 2, device: 3 };
    const orderedNodes = layout.nodes
      .filter((n) => visibleIds.has(n.id))
      .sort((a, b) => (typeOrder[a.type] == null ? 9 : typeOrder[a.type]) - (typeOrder[b.type] == null ? 9 : typeOrder[b.type]));
    let flash = 0;
    if (replayActive) {
      flash = reduced ? 0.85 : 0.35 + 0.65 * Math.abs(Math.sin(time / 180));
    }
    for (const n of orderedNodes) {
      const a = nodeAlpha(n);
      if (a <= 0) continue;
      drawGraphNode(ctx, n, a, {
        selected: n.id === selNodeId,
        hovered: n.id === eng.hoverId,
        searchMatch: searchIds.has(n.id),
        pathNode: pathNodeIds.has(n.id),
        flash,
        time,
        reduced,
      });
    }

    ctx.restore();

    /* ---- labels (screen space, crisp at every zoom) ---- */
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = 'middle';

    const placedRingLabels = [];
    const placedLabels = [];
    for (const rl of ringLabels) {
      let cx = 0;
      let cy = 0;
      for (const m of rl.members) {
        cx += m.x;
        cy += m.y;
      }
      cx /= rl.members.length;
      cy /= rl.members.length;
      let topY = Infinity;
      for (const p of rl.hull) if (p.y < topY) topY = p.y;
      const sx = cam.x + cx * cam.k;
      const desiredY = cam.y + topY * cam.k - 16;
      const l1 = `RING ${rl.idx + 1} · ${riskLabelFor(rl.ring).toUpperCase()}`;
      const l2 = truncate(rl.ring.name || '', 36);
      ctx.font = '700 9.5px Inter, system-ui, -apple-system, sans-serif';
      const w1 = ctx.measureText(l1).width;
      ctx.font = '700 11px Inter, system-ui, -apple-system, sans-serif';
      const w2 = ctx.measureText(l2).width;
      const pw = Math.max(w1, w2) + 16;
      const ph = 36;
      let x = clamp(sx - pw / 2, 8, Math.max(8, w - pw - 8));
      let y = clamp(desiredY - ph, 54, Math.max(54, h - ph - 8));
      const overlaps = (tx, ty) =>
        placedRingLabels.some(
          (r) => !(tx + pw + 4 < r.x || tx > r.x + r.w + 4 || ty + ph + 4 < r.y || ty > r.y + r.h + 4)
        );
      if (overlaps(x, y)) {
        let placed = false;
        for (const off of [-(ph + 6), ph + 6, -(ph * 2 + 12), ph * 2 + 12]) {
          const ny = clamp(y + off, 54, Math.max(54, h - ph - 8));
          if (!overlaps(x, ny)) {
            y = ny;
            placed = true;
            break;
          }
        }
        if (!placed) {
          for (const dx of [-50, 50, -100, 100]) {
            const nx = clamp(x + dx, 8, Math.max(8, w - pw - 8));
            if (!overlaps(nx, y)) {
              x = nx;
              break;
            }
          }
        }
      }
      placedRingLabels.push({ x, y, w: pw, h: ph });
      placedLabels.push({ x, y, w: pw, h: ph });
      ctx.save();
      ctx.globalAlpha = rl.dim ? 0.4 : 1;
      roundRectPath(ctx, x, y, pw, ph, 8);
      ctx.fillStyle = 'rgba(8,20,40,.84)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = hexToRgba(rl.color, rl.isSel ? 0.85 : 0.45);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '700 9.5px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = hexToRgba(rl.color, 0.92);
      ctx.fillText(l1, x + 8, y + 11);
      ctx.font = '700 11px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = rl.color;
      ctx.fillText(l2, x + 8, y + 25);
      ctx.restore();
    }

    ctx.textBaseline = 'top';
    const labelPriority = (n) => n.id === selNodeId ? 0 : n.id === eng.hoverId ? 1 : searchIds.has(n.id) ? 2 : n.reported ? 3 : n.type === 'device' ? 4 : (n.role === 'mule_hub' || n.role === 'mule_shell' || n.role === 'cashout') ? 5 : n.type === 'payee' ? 6 : n.type === 'cohort' ? 7 : 8;
    const labelNodes = [...orderedNodes].sort((a, b) => labelPriority(a) - labelPriority(b));
    for (const n of labelNodes) {
      const a = nodeAlpha(n);
      if (a < 0.45) continue;
      const isSelected = n.id === selNodeId;
      const isHover = n.id === eng.hoverId;
      const isMatch = searchIds.has(n.id);
      let show = false;
      let text = '';
      let font = '500 10px Inter, system-ui, -apple-system, sans-serif';
      let color = 'rgba(255,255,255,.86)';
      if (n.type === 'payee') {
        show = cam.k >= 0.8 || n.reported || n.role === 'mule_hub' || n.role === 'mule_shell' || n.role === 'cashout' || isSelected || isHover || isMatch;
        text = truncate(n.label || n.vpa || n.id, 18);
      } else if (n.type === 'customer') {
        show = cam.k >= 0.8 || isSelected || isHover || isMatch;
        text = truncate(n.label || n.id, 18);
      } else if (n.type === 'device') {
        show = true;
        text = n.label || '';
        font = '500 9px "Spline Sans Mono", ui-monospace, monospace';
        color = 'rgba(227,138,126,.84)';
      } else if (n.type === 'cohort') {
        show = true;
        text = `×${n.cohortCount || 0} payers`;
        font = '500 9px "Spline Sans Mono", ui-monospace, monospace';
        color = 'rgba(255,255,255,.64)';
      }
      if (!show || !text) continue;
      const sx = cam.x + n.x * cam.k;
      const sy = cam.y + n.y * cam.k;
      const half = n.type === 'customer' ? 10 : n.type === 'device' ? 8 : n.type === 'cohort' ? 14 : n.r || 10;
      const ly = sy + half * cam.k + (n.type === 'device' || n.type === 'cohort' ? 8 : 11);
      // Collision avoidance: priority labels always draw; the rest only when there is room.
      const force = isSelected || isHover || isMatch;
      ctx.font = font;
      const tw = ctx.measureText(text).width;
      const rect = { x: sx - tw / 2 - 3, y: ly - 1, w: tw + 6, h: 14 };
      let collide = false;
      if (!force) {
        for (const pr of placedLabels) {
          if (rect.x < pr.x + pr.w && rect.x + rect.w > pr.x && rect.y < pr.y + pr.h && rect.y + rect.h > pr.y) { collide = true; break; }
        }
        if (!collide) {
          for (const on of labelNodes) {
            if (on === n) continue;
            const ox = cam.x + on.x * cam.k;
            const oy = cam.y + on.y * cam.k;
            const rr = (on.r || 10) * cam.k + 5;
            if (rect.x < ox + rr && rect.x + rect.w > ox - rr && rect.y < oy + rr && rect.y + rect.h > oy - rr) { collide = true; break; }
          }
        }
      }
      if (collide) continue;
      placedLabels.push(rect);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = font;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8,20,40,.78)';
      ctx.strokeText(text, sx, ly);
      ctx.fillStyle = isSelected ? '#ffffff' : color;
      ctx.fillText(text, sx, ly);
      ctx.restore();
    }
  }

  function computeLoopShouldContinue(now) {
    const eng = engineRef.current;
    if (!eng) return false;
    if (easeRef.current) return true;
    if (eng.reducedMotion) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (eng.hasParticles) return true;
    if (eng.pathNodeIds && eng.pathNodeIds.size > 0 && eng.pathEdgeIds && eng.pathEdgeIds.size > 0) return true;
    if (eng.replayUntil && now < eng.replayUntil) return true;
    return false;
  }

  loopRef.current = (now) => {
    rafRef.current = 0;
    drawFrame(now);
    if (computeLoopShouldContinue(now)) {
      rafRef.current = requestAnimationFrame((t) => {
        if (loopRef.current) loopRef.current(t);
      });
    }
  };

  /* ------------------------------------------------------------------ native wheel / keyboard / visibility */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e) => {
      e.preventDefault();
      const eng = engineRef.current;
      if (!eng) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = eng.camera;
      const factor = Math.exp(-e.deltaY * 0.0012);
      const nk = clamp(cam.k * factor, 0.4, 3.2);
      const wx = (sx - cam.x) / cam.k;
      const wy = (sy - cam.y) / cam.k;
      eng.camera = { x: sx - wx * nk, y: sy - wy * nk, k: nk };
      easeRef.current = null;
      requestDraw();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [requestDraw]);

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target && e.target.tagName ? e.target.tagName : '';
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        setSearchOpen(false);
        onSelectRef.current(null);
        return;
      }
      if (inField) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        fitAll(true);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomBy(1.25);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomBy(1 / 1.25);
      }
    };
    const onVis = () => {
      if (!document.hidden) requestDraw();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestDraw]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
      if (searchBlurRef.current) clearTimeout(searchBlurRef.current);
    };
  }, []);

  /* ------------------------------------------------------------------ pointer interaction */

  function hitNodeAt(sx, sy) {
    const eng = engineRef.current;
    if (!eng || !eng.camera || !eng.camera.k) return null;
    const cam = eng.camera;
    const wx = (sx - cam.x) / cam.k;
    const wy = (sy - cam.y) / cam.k;
    const order = ['device', 'payee', 'customer', 'cohort'];
    const list = eng.layout.nodes;
    for (const type of order) {
      for (let i = list.length - 1; i >= 0; i--) {
        const n = list[i];
        if (n.type !== type) continue;
        if (eng.visibleIds && !eng.visibleIds.has(n.id)) continue;
        const r = (n.r || 10) + 6;
        const dx = wx - n.x;
        const dy = wy - n.y;
        if (dx * dx + dy * dy <= r * r) return n;
      }
    }
    return null;
  }

  function selectNodeById(id) {
    onSelectRef.current({ type: 'node', id });
  }

  function onPointerDown(e) {
    const eng = engineRef.current;
    const canvas = canvasRef.current;
    if (!eng || !canvas) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const hit = hitNodeAt(e.clientX - rect.left, e.clientY - rect.top);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      nodeId: hit ? hit.id : null,
      pointerId: e.pointerId,
    };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* noop */
    }
    try {
      canvas.focus({ preventScroll: true });
    } catch (err) {
      /* noop */
    }
    if (e.pointerType !== 'touch') canvas.style.cursor = hit ? 'pointer' : 'grab';
  }

  function onPointerMove(e) {
    const eng = engineRef.current;
    const canvas = canvasRef.current;
    if (!eng || !canvas) return;
    const drag = dragRef.current;
    if (drag.active && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      if (!drag.moved && Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 5) {
        drag.moved = true;
        canvas.style.cursor = 'grabbing';
        if (eng.hoverId) {
          eng.hoverId = null;
          setHover(null);
        }
      }
      if (drag.moved) {
        eng.camera = { ...eng.camera, x: eng.camera.x + dx, y: eng.camera.y + dy };
        easeRef.current = null;
        requestDraw();
      }
      return;
    }
    if (e.pointerType === 'touch') return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const hit = hitNodeAt(sx, sy);
    const id = hit ? hit.id : null;
    if (eng.hoverId !== id) {
      eng.hoverId = id;
      requestDraw();
    }
    canvas.style.cursor = id ? 'pointer' : 'grab';
    if (id) {
      setHover((prev) => (prev && prev.id === id && Math.abs(prev.x - sx) < 1 && Math.abs(prev.y - sy) < 1 ? prev : { id, x: sx, y: sy }));
    } else {
      setHover((prev) => (prev ? null : prev));
    }
  }

  function endDrag(e, cancelled) {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag.active || (e && drag.pointerId !== e.pointerId)) return;
    try {
      if (canvas && e) canvas.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* noop */
    }
    const moved = drag.moved;
    const nodeId = drag.nodeId;
    drag.active = false;
    drag.moved = false;
    drag.nodeId = null;
    drag.pointerId = null;
    if (canvas) {
      const eng = engineRef.current;
      canvas.style.cursor = nodeId ? 'pointer' : 'grab';
      if (eng && eng.hoverId && moved) {
        eng.hoverId = null;
        requestDraw();
      }
    }
    if (cancelled) return;
    if (!moved) {
      if (nodeId) selectNodeById(nodeId);
      else onSelectRef.current(null);
    }
  }

  function onDoubleClick(e) {
    const canvas = canvasRef.current;
    const eng = engineRef.current;
    if (!canvas || !eng) return;
    const rect = canvas.getBoundingClientRect();
    const hit = hitNodeAt(e.clientX - rect.left, e.clientY - rect.top);
    if (!hit) return;
    e.preventDefault();
    onSelectRef.current({ type: 'node', id: hit.id });
    focusTwoHop(hit.id);
  }

  function layoutNodeFor(node) {
    const eng = engineRef.current;
    if (!node || !eng) return null;
    return (eng.layout && eng.layout.nodeById && eng.layout.nodeById.get(node.id)) || null;
  }

  function submitSearch() {
    if (!searchResults.length) return;
    const first = searchResults[0];
    onSelectRef.current({ type: 'node', id: first.id });
    const ln = layoutNodeFor(first);
    if (ln) centerOnNode(ln, Math.max(engineRef.current ? engineRef.current.camera.k : 1, 1.25));
    setSearchOpen(false);
  }

  function pickSearchResult(node) {
    onSelectRef.current({ type: 'node', id: node.id });
    const ln = layoutNodeFor(node);
    if (ln) centerOnNode(ln, Math.max(engineRef.current ? engineRef.current.camera.k : 1, 1.25));
    setSearchOpen(false);
    setQuery('');
  }

  function startReplay() {
    const eng = engineRef.current;
    if (!eng) return;
    onSelectRef.current(null);
    const target = computeFitFor(eng, eng.visibleIds, 70);
    if (target) startEase(target, 420);
    const until = performance.now() + 4000;
    eng.replayUntil = until;
    replayUntilRef.current = until;
    setReplayOn(true);
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current);
    replayTimerRef.current = setTimeout(() => {
      setReplayOn(false);
      replayUntilRef.current = 0;
      const e2 = engineRef.current;
      if (e2) {
        e2.replayUntil = 0;
        requestDraw();
      }
    }, 4500);
    requestDraw();
  }

  const hoverNode = hover && data && Array.isArray(data.nodes)
    ? data.nodes.find((n) => n.id === hover.id) || null
    : null;

  return (
    <div className="tg-stage" ref={stageRef}>
      <canvas
        ref={canvasRef}
        className="tg-canvas"
        tabIndex={0}
        role="application"
        aria-label="Trust network graph. Drag to pan, scroll to zoom, click a node to inspect it. Press F to fit, plus or minus to zoom, Escape to clear selection."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endDrag(e, false)}
        onPointerCancel={(e) => endDrag(e, true)}
        onPointerLeave={() => {
          if (dragRef.current.active) return;
          const eng = engineRef.current;
          if (eng && eng.hoverId) {
            eng.hoverId = null;
            requestDraw();
          }
          setHover((prev) => (prev ? null : prev));
          const canvas = canvasRef.current;
          if (canvas) canvas.style.cursor = 'grab';
        }}
        onDoubleClick={onDoubleClick}
      />

      <div className="tg-search">
        <input
          type="search"
          className="tg-search-input"
          aria-label="Search network"
          placeholder="Search payees, VPAs, handsets…"
          value={query}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setQuery(e.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => {
            if (searchBlurRef.current) clearTimeout(searchBlurRef.current);
            if (query.trim()) setSearchOpen(true);
          }}
          onBlur={() => {
            if (searchBlurRef.current) clearTimeout(searchBlurRef.current);
            searchBlurRef.current = setTimeout(() => setSearchOpen(false), 120);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submitSearch();
            } else if (e.key === 'Escape') {
              setSearchOpen(false);
              e.currentTarget.blur();
            }
          }}
        />
        {searchOpen && query.trim() && searchMatches.length > 0 && (
          <div className="tg-search-drop" role="listbox" aria-label="Network search matches">
            {searchMatches.map((n) => (
              <button
                key={n.id}
                type="button"
                role="option"
                aria-selected="false"
                className="tg-search-item"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickSearchResult(n)}
              >
                <strong>{n.label || n.vpa || n.id}</strong>
                <span>
                  {n.type} {n.vpa ? `· ${n.vpa}` : n.sublabel ? `· ${n.sublabel}` : ''}
                </span>
              </button>
            ))}
          </div>
        )}
        {searchOpen && query.trim() && searchMatches.length === 0 && (
          <div className="tg-search-drop tg-search-empty">No visible match.</div>
        )}
      </div>

      <div className="tg-zoom" role="group" aria-label="Graph zoom controls">
        <button type="button" aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoomBy(1.25)}>+</button>
        <button type="button" aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoomBy(1 / 1.25)}>−</button>
        <button type="button" className="tg-zoom-fit" aria-label="Fit graph to view" title="Fit all (F)" onClick={() => fitAll(true)}>Fit</button>
      </div>

      <div className="tg-legend" aria-label="Canvas legend">
        <span className="tg-chip"><i className="sw sw-payee" />Payee</span>
        <span className="tg-chip"><i className="sw sw-risk" />High risk</span>
        <span className="tg-chip"><i className="sw sw-customer" />Customer</span>
        <span className="tg-chip"><i className="sw sw-device" />Handset</span>
        <span className="tg-chip"><i className="sw sw-cohort" />Cohort</span>
      </div>

      <button type="button" className={'tg-replay' + (replayOn ? ' is-on' : '')} onClick={startReplay} aria-label="Replay money flow">
        ▶ Replay money flow
      </button>

      {replayOn && (
        <div className="tg-toast" role="status">
          Money moves from 118 unrelated payers → 2 hubs → 3 collection accounts → 1 cash-out point in under an hour (synthetic).
        </div>
      )}

      {hoverNode && hover && (
        <div
          ref={tooltipRef}
          className="tg-tooltip"
          style={{
            left: Math.max(8, Math.min(hover.x + 14, (engineRef.current ? engineRef.current.size.w : 600) - 230)),
            top: Math.max(8, hover.y + 16),
          }}
        >
          <strong>{hoverNode.label || hoverNode.vpa || hoverNode.id}</strong>
          <span className="tg-tooltip-role">
            {hoverNode.type === 'payee' ? `${roleLabel(hoverNode.role)} · ${hoverNode.sublabel || hoverNode.vpa || ''}` : hoverNode.type === 'device' ? 'Shared handset fingerprint' : hoverNode.type === 'cohort' ? 'Aggregated payer cohort' : hoverNode.type === 'customer' ? 'Payer' : hoverNode.type}
          </span>
          <span className="tg-tooltip-metric">{tooltipMetric(hoverNode)}</span>
        </div>
      )}
    </div>
  );
}
