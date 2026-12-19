/* Kavach Trust Graph — pure graph model, deterministic layout and geometry helpers. */

export const RING_COLOR_BY_ID = {
  'ring-1': '#ff6b4a',
  'ring-2': '#f4c369',
  'ring-3': '#b48cff',
};
export const RING_FALLBACK_COLORS = ['#ff6b4a', '#f4c369', '#b48cff', '#7fb8ff', '#ff9d7a'];

export function ringColor(ringId, index = 0) {
  return RING_COLOR_BY_ID[ringId] || RING_FALLBACK_COLORS[index % RING_FALLBACK_COLORS.length];
}

export function mulberry32(seed) {
  let a = (Number(seed) || 7) >>> 0;
  return function rand() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  const s = String(str == null ? '' : str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function truncate(str, max = 18) {
  const s = String(str == null ? '' : str).trim();
  if (s.length <= max) return s;
  return s.slice(0, Math.max(1, max - 1)).trimEnd() + '…';
}

export function inr(value) {
  const n = Number(value);
  if (value == null || !isFinite(n)) return '—';
  try {
    return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  } catch (e) {
    return '₹' + String(Math.round(n));
  }
}

function trimOne(n) {
  const s = Number(n).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}

export function inrCompact(value) {
  const n = Number(value);
  if (value == null || !isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e7) return '₹' + trimOne(n / 1e7) + 'Cr';
  if (abs >= 1e5) return '₹' + trimOne(n / 1e5) + 'L';
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

export function pct(value) {
  const n = Number(value);
  if (value == null || !isFinite(n)) return '—';
  const v = n <= 1 ? n * 100 : n;
  return Math.round(clamp(v, 0, 100)) + '%';
}

export const ROLE_LABELS = {
  mule_hub: 'Mule hub',
  mule_shell: 'Collection account',
  cashout: 'Cash-out point',
  merchant: 'Verified merchant',
  relative: 'Family',
  biller: 'Biller',
  landlord: 'Landlord',
  new_account: 'New account',
  small_business: 'Small business',
  unknown: 'Unknown',
};

export function roleLabel(role) {
  if (ROLE_LABELS[role]) return ROLE_LABELS[role];
  const s = String(role || '').replace(/[_-]+/g, ' ').trim();
  if (!s) return 'Unknown';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const TRUST_LABELS = {
  trusted: 'Trusted',
  established: 'Established',
  new: 'New',
  unknown: 'Unknown',
  high_risk: 'High risk',
};

export function trustLabel(level) {
  if (TRUST_LABELS[level]) return TRUST_LABELS[level];
  const s = String(level || '').replace(/[_-]+/g, ' ').trim();
  if (!s) return 'Unknown';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function trustTone(level) {
  if (level === 'high_risk') return 'danger';
  if (level === 'new' || level === 'unknown') return 'warn';
  return 'ok';
}

export function riskTone(label) {
  const l = String(label || '').toLowerCase();
  if (l === 'critical') return 'danger';
  if (l === 'high') return 'warn';
  return 'gold';
}

export function riskLabelFor(ring) {
  if (ring && ring.risk_label) return ring.risk_label;
  const risk = Number(ring && ring.risk) || 0;
  if (risk >= 0.8) return 'Critical';
  if (risk >= 0.5) return 'High';
  return 'Elevated';
}

export function riskPercent(risk) {
  const n = Number(risk);
  if (!isFinite(n)) return 0;
  return Math.round(clamp(n, 0, 1) * 100);
}

export function statusLabel(status) {
  const s = String(status || '—').replace(/[_-]+/g, ' ').trim();
  if (!s) return '—';
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusTone(status) {
  const s = String(status || '');
  if (s === 'blocked' || s === 'failed') return 'danger';
  if (s === 'held' || s === 'in_review') return 'warn';
  if (s === 'released' || s === 'released_after_hold' || s === 'cancelled_hold' || s === 'reported') return 'ok';
  return 'neutral';
}

export function edgeRestLength(a, b) {
  if (!a || !b) return 85;
  if (a.type === 'customer' && b.type === 'payee') return 95;
  if (a.type === 'cohort' && b.type === 'payee') return 85;
  if (a.type === 'payee' && b.type === 'payee') return 90;
  if ((a.type === 'payee' && b.type === 'device') || (a.type === 'device' && b.type === 'payee')) return 46;
  return 85;
}

/* ------------------------------------------------------------------ visibility filters */

export function computeVisibleNodeIds(data, mode) {
  const nodes = (data && data.nodes) || [];
  const edges = (data && data.edges) || [];
  const ids = new Set();
  if (!mode || mode === 'all') {
    nodes.forEach((n) => ids.add(n.id));
    return ids;
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (mode === 'rings') {
    for (const n of nodes) {
      const inRing = n.ring_id || (Array.isArray(n.ring_ids) && n.ring_ids.length > 0);
      if (!inRing) continue;
      if (n.type === 'payee' || n.type === 'device' || n.type === 'cohort') ids.add(n.id);
    }
    // Any handset touched by a ring payee is part of the ring view too.
    for (const e of edges) {
      if (e.type !== 'shared_device') continue;
      const s = byId.get(e.source);
      const t = byId.get(e.target);
      if (!s || !t) continue;
      if (s.type === 'device' && t.type === 'payee' && ids.has(t.id)) ids.add(s.id);
      if (t.type === 'device' && s.type === 'payee' && ids.has(s.id)) ids.add(t.id);
    }
    return ids;
  }
  if (mode === 'reported') {
    for (const n of nodes) {
      if (n.type === 'payee' && (n.reported || n.trust_level === 'high_risk')) ids.add(n.id);
    }
    for (const e of edges) {
      if (e.type !== 'shared_device') continue;
      const s = byId.get(e.source);
      const t = byId.get(e.target);
      if (!s || !t) continue;
      if (s.type === 'device' && ids.has(t.id)) ids.add(s.id);
      if (t.type === 'device' && ids.has(s.id)) ids.add(t.id);
    }
    return ids;
  }
  if (mode === 'legit') {
    const legitRoles = new Set(['merchant', 'relative', 'biller', 'landlord', 'new_account', 'small_business']);
    for (const n of nodes) {
      if (n.type === 'customer') ids.add(n.id);
      else if (n.type === 'payee' && legitRoles.has(n.role)) ids.add(n.id);
      else if (n.type === 'cohort' && !n.ring_id && !(Array.isArray(n.ring_ids) && n.ring_ids.length > 0)) ids.add(n.id);
    }
    return ids;
  }
  nodes.forEach((n) => ids.add(n.id));
  return ids;
}

/* ------------------------------------------------------------------ deterministic force layout */

export function buildGraphLayout(data, targetAspect = 1.55) {
  const rawNodes = Array.isArray(data && data.nodes) ? data.nodes : [];
  const rawEdges = Array.isArray(data && data.edges) ? data.edges : [];
  const seed = data && data.layout_seed != null ? data.layout_seed : 7;
  const rand = mulberry32(seed);

  const nodes = rawNodes.map((n) => ({ ...n }));
  const indexById = new Map();
  nodes.forEach((n, i) => indexById.set(n.id, i));
  const edges = rawEdges.filter((e) => indexById.has(e.source) && indexById.has(e.target)).map((e) => ({ ...e }));

  const cohortCounts = new Map();
  for (const e of edges) {
    if (e.type !== 'payment') continue;
    cohortCounts.set(e.source, (cohortCounts.get(e.source) || 0) + (Number(e.count) || 0));
  }

  const payees = nodes.filter((n) => n.type === 'payee');
  let maxLog = 0.001;
  let maxDeg = 1;
  for (const p of payees) {
    const lp = Math.log10(1 + Math.max(0, Number(p.payers_24h) || 0));
    if (lp > maxLog) maxLog = lp;
    const dg = Math.max(0, Number(p.degree) || 0);
    if (dg > maxDeg) maxDeg = dg;
  }
  for (const n of nodes) {
    if (n.type === 'payee') {
      const lp = Math.log10(1 + Math.max(0, Number(n.payers_24h) || 0)) / maxLog;
      const dg = Math.max(0, Number(n.degree) || 0) / maxDeg;
      const t = clamp(0.72 * lp + 0.28 * dg, 0, 1);
      n.r = 9 + 13 * t;
    } else if (n.type === 'customer') n.r = 12;
    else if (n.type === 'device') n.r = 8;
    else if (n.type === 'cohort') n.r = 14;
    else n.r = 10;
    n.cohortCount = cohortCounts.get(n.id) || 0;
  }

  const N = nodes.length;
  nodes.forEach((n, i) => {
    const ang = (i / Math.max(1, N)) * Math.PI * 2 + (rand() - 0.5) * 1.15;
    const rad = 110 + rand() * 210;
    n.x = Math.cos(ang) * rad;
    n.y = Math.sin(ang) * rad;
  });

  const restByEdge = edges.map((e) => {
    const s = nodes[indexById.get(e.source)];
    const t = nodes[indexById.get(e.target)];
    return edgeRestLength(s, t);
  });

  const TICKS = 420;
  for (let tick = 0; tick < TICKS; tick++) {
    const alpha = Math.max(0.02, Math.pow(0.98, tick));
    const fx = new Float64Array(N);
    const fy = new Float64Array(N);

    for (let i = 0; i < N; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < N; j++) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.25) {
          dx = 0.4 + (i - j) * 0.03;
          dy = 0.3 + (j - i) * 0.02;
          d2 = dx * dx + dy * dy;
        }
        const d = Math.sqrt(d2);
        const ux = dx / d;
        const uy = dy / d;
        const rep = (1500 + (a.r + b.r) * 26) / Math.max(d2, 64);
        fx[i] -= ux * rep;
        fy[i] -= uy * rep;
        fx[j] += ux * rep;
        fy[j] += uy * rep;
      }
    }

    for (let k = 0; k < edges.length; k++) {
      const e = edges[k];
      const si = indexById.get(e.source);
      const ti = indexById.get(e.target);
      const a = nodes[si];
      const b = nodes[ti];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const f = (d - restByEdge[k]) * 0.04;
      const ux = dx / d;
      const uy = dy / d;
      fx[si] += ux * f;
      fy[si] += uy * f;
      fx[ti] -= ux * f;
      fy[ti] -= uy * f;
    }

    for (let i = 0; i < N; i++) {
      fx[i] -= nodes[i].x * 0.0075;
      fy[i] -= nodes[i].y * 0.0075;
    }

    for (let i = 0; i < N; i++) {
      nodes[i].x += clamp(fx[i], -22, 22) * alpha;
      nodes[i].y += clamp(fy[i], -22, 22) * alpha;
    }

    // Collision resolution keeps labels and devices from overlapping.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < N; j++) {
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let d = Math.sqrt(dx * dx + dy * dy);
          const minD = a.r + b.r + (a.type === 'device' || b.type === 'device' ? 10 : 16);
          if (d < minD) {
            if (d < 0.01) {
              dx = (i - j) * 0.5 + 0.7;
              dy = (j - i) * 0.3 + 0.5;
              d = Math.sqrt(dx * dx + dy * dy);
            }
            const push = (minD - d) / 2;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            b.x += (dx / d) * push;
            b.y += (dy / d) * push;
          }
        }
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }
  if (N > 0) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (const n of nodes) {
      n.x -= cx;
      n.y -= cy;
    }
    const rawW = Math.max(1, maxX - minX);
    const rawH = Math.max(1, maxY - minY);
    const aspect = rawW / rawH;
    const target = targetAspect && isFinite(targetAspect) && targetAspect > 0 ? targetAspect : 1.55;
    let sx = 1;
    if (aspect < target) sx = target / Math.max(aspect, 0.05);
    else if (aspect > target) sx = Math.max(0.55, target / aspect);
    sx = clamp(sx, 0.55, 3.2);
    if (sx !== 1) {
      for (const n of nodes) n.x *= sx;
      // re-center after horizontal stretch
      let loX = Infinity;
      let hiX = -Infinity;
      for (const n of nodes) {
        if (n.x < loX) loX = n.x;
        if (n.x > hiX) hiX = n.x;
      }
      const shift = (loX + hiX) / 2;
      for (const n of nodes) n.x -= shift;
    }
  }

  const adjacency = new Map();
  nodes.forEach((n) => adjacency.set(n.id, new Set()));
  for (const e of edges) {
    if (adjacency.has(e.source)) adjacency.get(e.source).add(e.target);
    if (adjacency.has(e.target)) adjacency.get(e.target).add(e.source);
  }
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const edgeById = new Map(edges.map((e) => [e.id, e]));

  return { nodes, edges, nodeById, edgeById, adjacency, seed };
}

/* ------------------------------------------------------------------ geometry */

export function convexHull(points) {
  const pts = points
    .filter((p) => p && isFinite(p.x) && isFinite(p.y))
    .map((p) => ({ x: p.x, y: p.y }))
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  if (pts.length <= 2) return pts;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function inflatedHull(points, padding = 28) {
  if (!points || !points.length) return [];
  const ringPts = [];
  for (const p of points) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ringPts.push({ x: p.x + Math.cos(a) * padding, y: p.y + Math.sin(a) * padding });
    }
  }
  return convexHull(ringPts);
}

export function computeEdgeCurve(source, target, edge) {
  const sx = source.x;
  const sy = source.y;
  const tx = target.x;
  const ty = target.y;
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const h = hashString(edge.id || edge.source + '>' + edge.target);
  const bend = edge.type === 'shared_device' ? 0 : (h % 23 - 11) * 0.9;
  const cx = (sx + tx) / 2 + nx * bend;
  const cy = (sy + ty) / 2 + ny * bend;

  let ux = cx - sx;
  let uy = cy - sy;
  const du = Math.sqrt(ux * ux + uy * uy) || 1;
  ux /= du;
  uy /= du;
  const startPad = (source.r || 10) + (edge.type === 'shared_device' ? 2 : 1.5);
  const sX = sx + ux * startPad;
  const sY = sy + uy * startPad;

  let vx = cx - tx;
  let vy = cy - ty;
  const dv = Math.sqrt(vx * vx + vy * vy) || 1;
  vx /= dv;
  vy /= dv;
  const endPad = (target.r || 10) + (edge.type === 'payment' ? 7 : 2);
  const eX = tx + vx * endPad;
  const eY = ty + vy * endPad;
  return { sx: sX, sy: sY, cx, cy, ex: eX, ey: eY };
}

export function quadPoint(curve, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * curve.sx + 2 * mt * t * curve.cx + t * t * curve.ex,
    y: mt * mt * curve.sy + 2 * mt * t * curve.cy + t * t * curve.ey,
  };
}

export function hexToRgba(hex, alpha) {
  const h = String(hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
