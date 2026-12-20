'use client';
/* Trust graph: a map of who pays whom, read left to right.
   Wide: customers stand in the middle and money flows outwards to both sides.
   Narrow: everyday payees | customers | groups of payers | ring accounts (collect, pass on, cash out).
   The layout is computed from each entity's role and links, so it is identical on every load. */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { kfetch } from '@/lib/api';
import { computeVisibleNodeIds, inr, inrCompact } from '@/components/graph/graphModel';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'rings', label: 'Rings' },
  { key: 'reported', label: 'Reported' },
  { key: 'legit', label: 'Legit' },
];

/* ================================================================== words */

const plural = (n, one, many = one + 's') => `${Number(n || 0).toLocaleString('en-IN')} ${Number(n) === 1 ? one : many}`;
const listNames = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const inRing = (n) => !!(n && n.ring_id);
const isMoney = (e) => e.type !== 'shared_device';
const ringTitle = (r) => String(r.name || 'Fraud ring').replace(/\s+ring$/i, '');
const severe = (r) => (r.risk_label || '').toLowerCase() === 'critical' || Number(r.risk) >= 0.8;
const severity = (r) => r.risk_label || (Number(r.risk) >= 0.8 ? 'Critical' : 'High');

const ROLE = {
  mule_hub: 'Hub account',
  mule_shell: 'Pass-on account',
  cashout: 'Cash-out account',
  merchant: 'Verified business',
  biller: 'Utility biller',
  relative: 'Family member',
  landlord: 'Landlord',
  new_account: 'New account',
  small_business: 'Small business',
};
function roleName(n) {
  if (n.type === 'customer') return 'Customer';
  if (n.type === 'device') return 'Shared phone';
  if (n.type === 'cohort') return 'Group of payers';
  return ROLE[n.role] || 'Account';
}
const nodeTitle = (n) => (n.type === 'device' ? `Phone ${n.label}` : n.label || n.vpa || n.id);
const shortName = (n) => nodeTitle(n).replace(/\s*\(cash-out\)/i, '');

/* Status decides the symbol, so colour is never the only signal. */
function statusOf(n) {
  if (n.type !== 'payee') return n.type;
  if (n.reported) return 'reported';
  if (inRing(n) || n.trust_level === 'high_risk') return 'suspect';
  return n.trust_level === 'trusted' || n.trust_level === 'established' ? 'ok' : 'plain';
}

function summaryLine(n, net) {
  if (n.type === 'customer') {
    const bad = net.out(n.id).filter((e) => inRing(net.node(e.target)));
    return bad.length ? `Paid ${plural(bad.length, 'ring account')}` : 'No risky payments';
  }
  if (n.type === 'device') return `Used by ${plural((n.owners || []).length, 'account')}`;
  if (n.type === 'cohort') return `${plural(net.payers(n.id), 'person', 'people')} paid ${inrCompact(n.amount_out_24h)}`;
  if (n.reported) return `${plural(n.fraud_reports, 'fraud report')}, ${plural(n.payers_24h, 'payer')} in 24 hours`;
  if (inRing(n)) return 'Never reported. Found through a shared phone';
  return `No fraud reports, ${plural(n.payers_24h, 'payer')} in 24 hours`;
}

function explain(n, ring, net) {
  const member = ring ? ` It is part of the ${ring.name}.` : '';
  if (n.role === 'mule_hub') return 'Victims pay this account first.' + member;
  if (n.role === 'cashout') return 'Money leaves the ring through this account.' + member;
  if (inRing(n)) return (Number(n.amount_out_24h) > 0 ? 'Takes money in and quickly moves it on, which hides where it came from.' : 'Takes money from the hub and from payers directly.') + member;
  if (n.role === 'biller') return 'A long-standing utility biller. A large number of payers is normal here.';
  if (n.verified_merchant) return 'A verified business with a steady pattern of payments and no link to a suspicious account.';
  if (n.role === 'new_account') return 'A recently opened account. New is not suspicious by itself, and nothing links it to a ring.';
  return net.links(n.id).length ? 'Regular payments, and no link to a suspicious account.' : 'No recorded links.';
}

function reasons(n, net) {
  const out = [];
  if (Number(n.fraud_reports) > 0) out.push(`${plural(n.fraud_reports, 'fraud report')} on this account.`);
  for (const e of net.links(n.id)) {
    if (isMoney(e)) continue;
    const phone = net.node(e.source === n.id ? e.target : e.source);
    const others = net.owners(phone).filter((p) => p.id !== n.id).map(shortName);
    if (others.length) out.push(`Shares phone ${phone.label} with ${listNames(others)}.`);
  }
  if (inRing(n) && !n.reported) out.push('Nobody has reported it. Only the shared phone gives it away.');
  if (inRing(n) && n.age_days != null && n.age_days < 30) out.push(`The account is only ${plural(n.age_days, 'day')} old.`);
  if (inRing(n) && Number(n.payers_24h) >= 9) out.push(`${plural(n.payers_24h, 'unrelated person', 'unrelated people')} paid it in the last 24 hours.`);
  for (const e of net.links(n.id)) {
    if (e.subtype !== 'cashout' && e.subtype !== 'layering') continue;
    const other = shortName(net.node(e.source === n.id ? e.target : e.source));
    out.push(e.source === n.id ? `Sent ${inr(e.amount)} on to ${other}.` : `Received ${inr(e.amount)} from ${other}.`);
  }
  return out;
}

function edgeNote(e) {
  if (e.subtype === 'cashout') return `Cashed out in ${plural(e.count, 'transfer')}`;
  if (e.subtype === 'layering') return `Passed on in ${plural(e.count, 'transfer')}`;
  if (String(e.source).startsWith('cohort:')) return plural(e.count, 'payer');
  const note = String(e.note || 'payment').replace(/^(.*?)([a-z])/i, (m, a, b) => a + b.toUpperCase());
  return note + (e.count > 1 ? `, ${e.count} payments` : '');
}

/* ================================================================== network index and layout */

function buildNet(data) {
  const nodes = data.nodes || [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = (data.edges || []).filter((e) => byId.has(e.source) && byId.has(e.target));
  const rings = data.rings || [];
  const links = new Map(nodes.map((n) => [n.id, []]));
  edges.forEach((e) => { links.get(e.source).push(e); links.get(e.target).push(e); });
  const byVpa = new Map(nodes.filter((n) => n.vpa).map((n) => [n.vpa, n]));
  const net = {
    nodes, edges, rings, byId,
    node: (id) => byId.get(id),
    ring: (id) => rings.find((r) => r.id === id) || null,
    ringNo: (id) => rings.findIndex((r) => r.id === id) + 1,
    links: (id) => links.get(id) || [],
    out: (id) => net.links(id).filter((e) => e.source === id && isMoney(e)),
    into: (id) => net.links(id).filter((e) => e.target === id && isMoney(e)),
    payers: (id) => net.out(id).reduce((sum, e) => sum + (Number(e.count) || 0), 0),
    owners: (phone) => ((phone && phone.owners) || []).map((v) => byVpa.get(v)).filter(Boolean),
    members: (r) => (r.member_ids || []).map((id) => byId.get(id)).filter(Boolean),
    phones: (r) => nodes.filter((n) => n.type === 'device' && (n.ring_ids || [n.ring_id]).includes(r.id)),
    near: (id) => { const s = new Set([id]); net.links(id).forEach((e) => { s.add(e.source); s.add(e.target); }); return s; },
    ringSet: (r) => {
      const s = new Set([...net.members(r), ...net.phones(r)].map((n) => n.id));
      net.members(r).forEach((m) => net.links(m.id).forEach((e) => { s.add(e.source); s.add(e.target); }));
      return s;
    },
  };
  return net;
}

const COLS = {
  wide: { both: true, crowd: -468, payee: -215, customer: 0, group: 108, ring: [222, 360, 492], pad: 46, row: 226, gap: 84, above: 50, below: 66 },
  narrow: { crowd: -38, payee: 44, customer: 178, group: 252, ring: [356, 458, 560], pad: 36, row: 192, gap: 62, above: 40, below: 56 },
};
const RADIUS = { mule_hub: 25, cashout: 20, mule_shell: 18 };
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

function buildLayout(net, narrow) {
  const c = narrow ? COLS.narrow : COLS.wide;
  const pos = new Map();
  const put = (n, x, y, r) => pos.set(n.id, { id: n.id, x, y, r });
  const hulls = [];

  const shared = [];
  const everyday = net.nodes.filter((n) => n.type === 'payee' && !inRing(n));
  const block = c.both && everyday.length ? Math.ceil(everyday.length / 2) * 46 + 18 : 0;
  const tops = { '-1': 0, 1: 0 };
  const sideOf = new Map();
  for (const ring of net.rings) {
    const side = !c.both || (hulls.length && tops[-1] + block > tops[1]) ? 1 : -1;
    sideOf.set(ring.id, side);
    const top = tops[side];
    const cols = [[], [], []];
    net.members(ring).filter((m) => m.ring_id === ring.id).forEach((m) => cols[m.role === 'mule_hub' ? 0 : m.role === 'cashout' ? 2 : 1].push(m));
    const rows = Math.max(1, ...cols.map((a) => a.length));
    const height = c.above + c.below + (rows - 1) * c.row + (rows === 1 ? 20 : 0);
    const first = top + c.above;
    /* an account that also pays into another ring goes on the top row, where its link has a clear way out */
    const leaves = (m) => net.out(m.id).some((e) => { const t = net.node(e.target); return inRing(t) && t.ring_id !== ring.id; });
    if (side < 0 && cols[1].length > 1 && leaves(cols[1][cols[1].length - 1])) cols.forEach((col) => col.reverse());
    cols.forEach((col, ci) => col.forEach((m, i) => {
      const at = ci === 2 ? (rows - 1) / 2 + i - (col.length - 1) / 2 : i;
      put(m, side * c.ring[ci], first + at * c.row, RADIUS[m.role] || 18);
    }));
    for (const phone of net.phones(ring)) {
      const own = net.owners(phone).map((o) => pos.get(o.id)).filter(Boolean);
      if (!own.length) { put(phone, side * c.ring[1], first, 13); continue; }
      const x = mean(own.map((p) => p.x));
      const y = mean(own.map((p) => p.y));
      if (own.length === 2) put(phone, narrow ? x + 26 : x, y + (rows === 1 || y <= first + ((rows - 1) * c.row) / 2 ? 45 : -45), 13); // beside the line between its two accounts
      else shared.push({ phone, x, y });
    }
    const inside = cols.flat().map((m) => pos.get(m.id)).filter(Boolean);
    if (inside.length) {
      const x0 = Math.min(...inside.map((p) => p.x)) - c.pad;
      const x1 = Math.max(...inside.map((p) => p.x)) + c.pad;
      hulls.push({ ring, x: x0, y: top, w: x1 - x0, h: height });
    }
    tops[side] += height + c.gap;
  }
  /* a phone used by three or more accounts takes the calmest spot near their centre, away from the money links */
  const flows = net.edges.filter((e) => isMoney(e) && pos.has(e.source) && pos.has(e.target)).flatMap((e) => {
    const a = pos.get(e.source);
    const b = pos.get(e.target);
    const m = (a.x + b.x) / 2;
    return Array.from({ length: 25 }, (_, i) => bezier({ p0: a, p1: { x: m, y: a.y }, p2: { x: m, y: b.y }, p3: b }, i / 24));
  });
  for (const { phone, x, y } of shared) {
    let best = null;
    for (const dx of [0, 0.1, 0.2, -0.1]) for (const dy of [0, 0.12, -0.12, 0.24, -0.24]) {
      const p = { x: x + dx * (c.ring[2] - c.ring[1]), y: y + dy * c.row };
      const room = Math.min(40, ...flows.map((q) => Math.hypot(q.x - p.x, q.y - p.y))) - (Math.abs(dx) + Math.abs(dy)) * 12;
      if (!best || room > best.room) best = { ...p, room };
    }
    put(phone, best.x, best.y, 13);
  }
  const H = Math.max(420, tops[1] - c.gap, block ? tops[-1] + block : tops[-1] - c.gap);
  const spread = (list, x, r) => list.forEach((n, i) => put(n, x, list.length < 2 ? H / 2 : 14 + (i * (H - 28)) / (list.length - 1), r));
  const pull = (n) => {
    const ys = net.links(n.id).map((e) => pos.get(e.source === n.id ? e.target : e.source)).filter(Boolean).map((p) => p.y);
    return ys.length ? mean(ys) : H / 2;
  };
  const sorted = (list) => list.map((n, i) => [pull(n), i, n]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((a) => a[2]);

  spread(sorted(net.nodes.filter((n) => n.type === 'customer')), c.customer, 16);
  let box = null;
  if (block) {
    /* two columns under the left-hand ring */
    const y0 = H - block + 30;
    sorted(everyday).forEach((n, i) => put(n, c.payee - (i % 2) * 110, y0 + Math.floor(i / 2) * 46 + (i % 2) * 14, 14));
    box = { x: -c.ring[2] - c.pad, y: H - block, w: c.ring[2] - c.ring[0] + c.pad * 2, h: block + 14 };
  } else spread(sorted(everyday), c.payee, 14);
  for (const n of net.nodes) {
    if (pos.has(n.id)) continue;
    if (n.type === 'cohort') put(n, inRing(n) ? c.group * (sideOf.get(n.ring_id || (n.ring_ids || [])[0]) ?? (Math.sign(mean(net.out(n.id).map((e) => pos.get(e.target)?.x || 0))) || 1)) : c.crowd, pull(n), 16);
    else put(n, c.customer, H / 2, 14);
  }

  /* curves leave and arrive horizontally, so every account has a clear "in" side and "out" side */
  const curves = new Map();
  for (const e of net.edges) {
    const a = pos.get(e.source);
    const b = pos.get(e.target);
    const dx = b.x - a.x;
    const across = c.both && inRing(net.node(e.source)) && net.node(e.source).type === 'payee' && inRing(net.node(e.target)) && a.x * b.x < 0;
    curves.set(e.id, !isMoney(e) ? { a, b, line: true } : across ? { a, b, over: true } : Math.abs(dx) < 30 ? { a, b, bow: true } : { a, b, dir: Math.sign(dx) });
  }
  return { pos, hulls, curves, cols: c, box };
}

/* ================================================================== drawing */

const INK = '#101b2b';
const C = { text2: '#5b5b62', red: '#b3261e', amber: '#8a5200', green: '#17713a', slate: '#7c8798', accent: '#00726a' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function bezier({ p0, p1, p2, p3 }, t) {
  const m = 1 - t;
  const f = (k) => m * m * m * p0[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t * t * t * p3[k];
  return { x: f('x'), y: f('y') };
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/* Symbols: "!" reported, "?" in a ring but unreported, tick for known good, person, phone. */
function drawSymbol(ctx, kind, x, y, r, big) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'customer') {
    rounded(ctx, x - r, y - r, r * 2, r * 2, r * 0.5);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y - r * 0.24, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y + r * 0.66, r * 0.52, Math.PI, 0);
    ctx.fill();
    return;
  }
  if (kind === 'device') {
    const w = r * 1.35;
    const h = r * 2.2;
    rounded(ctx, x - w / 2, y - h / 2, w, h, r * 0.34);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = Math.max(1.3, r * 0.15);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - r * 0.18, y + h / 2 - r * 0.42);
    ctx.lineTo(x + r * 0.18, y + h / 2 - r * 0.42);
    ctx.stroke();
    return;
  }
  if (big) {
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = C.red;
    ctx.stroke();
  }
  const tone = { reported: C.red, suspect: C.amber, ok: C.green, plain: C.slate }[kind] || C.slate;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = kind === 'reported' ? C.red : '#fff';
  ctx.fill();
  if (kind !== 'reported') {
    ctx.lineWidth = Math.max(1.4, r * 0.14);
    ctx.strokeStyle = tone;
    if (kind === 'suspect') ctx.setLineDash([r * 0.42, r * 0.34]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = kind === 'reported' ? '#fff' : tone;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = Math.max(1.5, r * 0.17);
  ctx.beginPath();
  if (kind === 'reported') {
    ctx.moveTo(x, y - r * 0.45);
    ctx.lineTo(x, y + r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + r * 0.44, Math.max(1, r * 0.11), 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'suspect') {
    ctx.arc(x, y - r * 0.2, r * 0.27, Math.PI, Math.PI * 2.35);
    ctx.lineTo(x, y + r * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + r * 0.47, Math.max(0.9, r * 0.1), 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ok') {
    ctx.moveTo(x - r * 0.36, y + r * 0.02);
    ctx.lineTo(x - r * 0.08, y + r * 0.3);
    ctx.lineTo(x + r * 0.4, y - r * 0.28);
    ctx.stroke();
  }
}

/* The same symbols as a small image for the key and the side panel. */
function Glyph({ kind, size = 22 }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    const d = Math.max(2, window.devicePixelRatio || 1);
    cv.width = size * d;
    cv.height = size * d;
    const ctx = cv.getContext('2d');
    ctx.scale(d, d);
    drawSymbol(ctx, kind, size / 2, size / 2, kind === 'device' ? size * 0.4 : size * 0.42, false);
  }, [kind, size]);
  return <canvas ref={ref} className="tg-sym" style={{ width: size, height: size }} aria-hidden="true" />;
}
function NodeGlyph({ node, size }) {
  return node.type === 'cohort' ? <span className="tg-sym-group" aria-hidden="true"><Icon name="users" /></span> : <Glyph kind={statusOf(node)} size={size} />;
}

const STEP_MS = 2300;
function replaySteps(net, visible, ring) {
  const keep = net.edges.filter((e) => isMoney(e) && visible.has(e.source) && visible.has(e.target)
    && (!ring || [net.node(e.source), net.node(e.target)].some((n) => n.type === 'payee' && n.ring_id === ring.id)));
  let groups = [
    ['Victims pay the ring accounts', keep.filter((e) => e.tone === 'risk')],
    ['The money is passed between accounts', keep.filter((e) => e.subtype === 'layering')],
    ['It is cashed out', keep.filter((e) => e.subtype === 'cashout')],
  ].filter((g) => g[1].length);
  if (!groups.length) groups = [['Customers pay people and businesses they know', keep]];
  return groups.filter((g) => g[1].length).map(([text, edges]) => ({ text, ids: new Set(edges.map((e) => e.id)), total: edges.reduce((s, e) => s + (Number(e.amount) || 0), 0) }));
}

/* ================================================================== map */

function GraphMap({ net, visible, view, focus, onSelect, command, replay, onReplayEnd, hits }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const tipRef = useRef(null);
  const st = useRef({ cam: null, goal: null, w: 0, h: 0, dpr: 1, fitK: 1, hover: null, hoverRing: null, cursor: null, raf: 0, last: 0, fonts: 'sans-serif', auto: true });
  const pointers = useRef(new Map());
  const drag = useRef(null);
  const [narrow, setNarrow] = useState(null);
  const [hover, setHover] = useState(null);
  const [cursor, setCursor] = useState(null);
  const layout = useMemo(() => (narrow == null ? null : buildLayout(net, narrow)), [net, narrow]);
  const focusIds = useMemo(() => {
    if (view?.type === 'node') return net.near(view.id);
    if (view?.type === 'ring') { const r = net.ring(view.id); return r ? net.ringSet(r) : null; }
    return focus && focus.size ? focus : null;
  }, [view, net, focus]);
  const props = useRef({});
  props.current = { net, visible, view, layout, replay, onReplayEnd, hits, narrow, focusIds };

  const draw = useRef(null);
  const request = useCallback(() => {
    const s = st.current;
    if (!s.raf) s.raf = requestAnimationFrame((t) => { s.raf = 0; draw.current?.(t); });
  }, []);

  /* ---------------------------------------------------------------- camera */
  const go = useCallback((goal, jump) => {
    const s = st.current;
    s.goal = goal;
    if (jump || !s.cam || s.reduced) s.cam = { ...goal };
    request();
  }, [request]);

  const fit = useCallback((wanted, jump) => {
    const s = st.current;
    const P = props.current;
    const L = P.layout;
    if (!L || !s.w) return;
    const ids = wanted || P.visible;
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    const grow = (a, b, c, d) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, c); y1 = Math.max(y1, d); };
    ids.forEach((id) => { const p = L.pos.get(id); if (p) grow(p.x - p.r, p.x + p.r, p.y - p.r, p.y + p.r); });
    L.hulls.forEach((h) => { if (P.net.members(h.ring).every((m) => ids.has(m.id))) grow(h.x, h.x + h.w, h.y, h.y + h.h); });
    if (x0 === Infinity) return;
    const px = P.narrow ? 20 : 48;
    const top = P.narrow ? 56 : 88;
    const bottom = P.narrow ? 24 : 34;
    const k = Math.min((s.w - px * 2) / Math.max(1, x1 - x0), (s.h - top - bottom) / Math.max(1, y1 - y0), 1.3);
    if (!wanted) s.fitK = k;
    s.auto = !wanted;
    go({ k, x: s.w / 2 - ((x0 + x1) / 2) * k, y: top + (s.h - top - bottom) / 2 - ((y0 + y1) / 2) * k }, jump);
  }, [go]);

  const zoom = useCallback((factor, cx, cy) => {
    const s = st.current;
    const g = s.goal;
    if (!g) return false;
    const k = clamp(g.k * factor, s.fitK * 0.85, Math.max(3, s.fitK * 4));
    if (Math.abs(k - g.k) < 1e-4) return false;
    const x = cx ?? s.w / 2;
    const y = cy ?? s.h / 2;
    s.auto = false;
    go({ k, x: x - ((x - g.x) / g.k) * k, y: y - ((y - g.y) / g.k) * k });
    return true;
  }, [go]);

  useEffect(() => {
    const s = st.current;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => { s.reduced = mq.matches; };
    on();
    mq.addEventListener('change', on);
    s.fonts = getComputedStyle(document.body).fontFamily;
    document.fonts?.ready.then(request);
    const ro = new ResizeObserver(() => {
      const box = wrapRef.current.getBoundingClientRect();
      const w = Math.round(box.width);
      const h = Math.round(box.height);
      if (!w || !h || (w === s.w && h === s.h)) return;
      s.w = w;
      s.h = h;
      s.dpr = Math.min(2.5, window.devicePixelRatio || 1);
      canvasRef.current.width = w * s.dpr;
      canvasRef.current.height = h * s.dpr;
      setNarrow(w < 560);
      fit(s.auto ? null : props.current.focusIds, true);
    });
    ro.observe(wrapRef.current);
    return () => { ro.disconnect(); mq.removeEventListener('change', on); cancelAnimationFrame(s.raf); s.raf = 0; };
  }, [fit, request]);

  /* first paint, layout change or filter change: show everything that is visible */
  useEffect(() => { if (layout) fit(null, !st.current.cam); }, [layout, visible, fit]);

  /* zoom buttons, rings, and anything picked outside the map */
  useEffect(() => {
    if (!layout || !command) return;
    if (command.kind === 'fit') fit(null);
    else if (command.kind === 'in') zoom(1.35);
    else if (command.kind === 'out') zoom(1 / 1.35);
    else if (command.kind === 'ids') fit(new Set([...command.ids].filter((id) => props.current.visible.has(id))));
  }, [command, layout, fit, zoom]);

  useEffect(() => { request(); });

  /* ---------------------------------------------------------------- one frame */
  draw.current = (now) => {
    const s = st.current;
    const P = props.current;
    const L = P.layout;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !L || !s.cam) return;
    const dt = s.last ? Math.min(50, now - s.last) : 16;
    let moving = false;
    if (Math.abs(s.goal.x - s.cam.x) + Math.abs(s.goal.y - s.cam.y) + Math.abs(s.goal.k - s.cam.k) * 400 > 0.4) {
      const f = 1 - Math.exp(-dt / 85);
      for (const key of ['x', 'y', 'k']) s.cam[key] += (s.goal[key] - s.cam[key]) * f;
      moving = true;
    } else s.cam = { ...s.goal };
    s.last = moving ? now : 0;

    const { x: ox, y: oy, k } = s.cam;
    const X = (v) => ox + v * k;
    const Y = (v) => oy + v * k;
    const size = clamp(k * 1.12, 0.62, 1.7);
    const R = (p) => p.r * size;
    const font = (weight, px) => `${weight} ${px}px ${s.fonts}`;
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.clearRect(0, 0, s.w, s.h);

    const hot = s.hover || s.cursor;
    const selected = P.view?.type === 'node' ? P.view.id : null;
    const focused = P.focusIds;
    const near = hot && !focused ? P.net.near(hot) : null;
    const step = P.replay ? P.replay.steps[P.replay.index] : null;
    const calm = !focused && !near;
    const bright = (id) => !focused || focused.has(id);

    /* ---- rings */
    const titles = [];
    if (L.box && P.net.nodes.some((n) => n.type === 'payee' && !inRing(n) && P.visible.has(n.id))) {
      ctx.globalAlpha = focused ? 0.35 : 1;
      rounded(ctx, X(L.box.x), Y(L.box.y), L.box.w * k, L.box.h * k, 22 * Math.max(0.7, k));
      ctx.fillStyle = 'rgba(23,113,58,.04)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(23,113,58,.26)';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const h of L.hulls) {
      const members = P.net.members(h.ring);
      if (!members.some((m) => P.visible.has(m.id))) continue;
      const on = P.view?.type === 'ring' && P.view.id === h.ring.id;
      const lit = !focused || on || (selected && P.net.node(selected)?.ring_id === h.ring.id) || (!P.view && members.some((m) => focused.has(m.id)));
      const over = s.hoverRing === h.ring.id;
      const rgb = severe(h.ring) ? '179,38,30' : '160,96,0';
      ctx.globalAlpha = lit ? 1 : 0.35;
      rounded(ctx, X(h.x), Y(h.y), h.w * k, h.h * k, 22 * Math.max(0.7, k));
      ctx.fillStyle = `rgba(${rgb},${on ? 0.07 : 0.04})`;
      ctx.fill();
      ctx.lineWidth = on || over ? 1.8 : 1;
      ctx.strokeStyle = `rgba(${rgb},${on ? 0.75 : over ? 0.55 : 0.28})`;
      ctx.stroke();
      ctx.globalAlpha = 1;
      titles.push({ h, lit });
    }

    /* ---- links */
    const samples = [];
    const geo = new Map();
    for (const e of P.net.edges) {
      if (!P.visible.has(e.source) || !P.visible.has(e.target)) continue;
      const c = L.curves.get(e.id);
      const ra = P.net.node(e.source).type === 'cohort' ? 17 : R(c.a);
      const rb = R(c.b);
      const A = { x: X(c.a.x), y: Y(c.a.y) };
      const B = { x: X(c.b.x), y: Y(c.b.y) };
      let g;
      if (c.line) g = { p0: A, p1: { x: (A.x * 2 + B.x) / 3, y: (A.y * 2 + B.y) / 3 }, p2: { x: (A.x + B.x * 2) / 3, y: (A.y + B.y * 2) / 3 }, p3: B };
      else if (c.over) {
        /* a link between the two sides passes over the top, clear of everything else */
        const roof = Y(-125);
        g = { p0: { x: A.x, y: A.y - ra - 1 }, p1: { x: A.x + (B.x - A.x) * 0.12, y: roof }, p2: { x: B.x, y: roof }, p3: { x: B.x, y: B.y - rb - 6 } };
      } else if (c.bow) {
        const way = Math.sign(B.y - A.y) || 1;
        const p0 = { x: A.x + ra * 0.6, y: A.y + ra * 0.8 * way };
        const p3 = { x: B.x + rb * 0.6, y: B.y - (rb * 0.8 + 6) * way };
        g = { p0, p1: { x: p0.x + 22 * size, y: p0.y + 30 * k * way }, p2: { x: p3.x + 22 * size, y: p3.y - 30 * k * way }, p3 };
      } else {
        const hub = P.net.node(e.target).role === 'mule_hub' ? 4 : 0;
        const p0 = { x: A.x + (ra + 1) * c.dir, y: A.y };
        const p3 = { x: B.x - (rb + hub + 6) * c.dir, y: B.y };
        const reach = Math.max(14, Math.abs(p3.x - p0.x) * 0.5) * c.dir;
        g = { p0, p1: { x: p0.x + reach, y: p0.y }, p2: { x: p3.x - reach, y: p3.y }, p3 };
      }
      geo.set(e.id, g);

      const own = selected ? e.source === selected || e.target === selected : bright(e.source) && bright(e.target);
      const touches = near && (e.source === hot || e.target === hot);
      let alpha = 1;
      if (focused) alpha = own ? 1 : 0.1;
      else if (near) alpha = touches ? 1 : 0.35;
      else if (step) alpha = step.ids.has(e.id) ? 1 : 0.5;
      const strong = touches || (focused && own) || (calm && step && step.ids.has(e.id));
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(g.p0.x, g.p0.y);
      ctx.bezierCurveTo(g.p1.x, g.p1.y, g.p2.x, g.p2.y, g.p3.x, g.p3.y);
      if (!isMoney(e)) {
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = strong ? 1.7 : 1.2;
        ctx.strokeStyle = strong ? INK : '#8a93a1';
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const width = (0.9 + 3 * Math.sqrt(Math.min(1, (Number(e.amount) || 0) / 400000))) * clamp(size, 0.75, 1.3);
        const color = e.tone === 'mule' ? C.red : e.tone === 'risk' ? (strong ? '#c4564d' : '#dfa5a0') : strong ? '#56627a' : '#c3c9d2';
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
        const t = bezier(g, 0.94);
        const a = 4.2 + width * 0.8;
        ctx.save();
        ctx.translate(g.p3.x, g.p3.y);
        ctx.rotate(c.bow || c.over ? Math.atan2(g.p3.y - t.y, g.p3.x - t.x) : c.dir > 0 ? 0 : Math.PI);
        ctx.beginPath();
        ctx.moveTo(a * 0.95, 0);
        ctx.lineTo(-a * 0.5, a * 0.72);
        ctx.lineTo(-a * 0.5, -a * 0.72);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (!focused || alpha > 0.3) for (let i = 1; i < 18; i += 1) samples.push(bezier(g, i / 18));
    }

    /* ---- replayed money */
    if (step && !s.reduced) {
      const t = (now - P.replay.start) / STEP_MS;
      for (const e of P.net.edges) {
        if (!step.ids.has(e.id) || !geo.has(e.id) || (focused && !(selected ? e.source === selected || e.target === selected : bright(e.source) && bright(e.target)))) continue;
        const dots = 2 + Math.min(3, Math.floor((Number(e.amount) || 0) / 60000));
        for (let i = 0; i < dots; i += 1) {
          const u = (t - i * 0.1) / 0.6;
          if (u <= 0 || u >= 1) continue;
          const p = bezier(geo.get(e.id), u * u * (3 - 2 * u));
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
          ctx.fillStyle = INK;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#fff';
          ctx.stroke();
        }
      }
    }

    /* ---- entities */
    const boxes = [];
    for (const n of P.net.nodes) {
      if (!P.visible.has(n.id)) continue;
      const p = L.pos.get(n.id);
      const x = X(p.x);
      const y = Y(p.y);
      const r = R(p);
      ctx.globalAlpha = bright(n.id) ? 1 : 0.16;
      let bw = r;
      let bh = r;
      if (n.type === 'cohort') {
        ctx.font = font(650, 12);
        const text = P.net.payers(n.id).toLocaleString('en-IN');
        bw = ctx.measureText(text).width / 2 + 8;
        bh = 11;
        rounded(ctx, x - bw, y - bh, bw * 2, bh * 2, 11);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y + 0.5);
      } else {
        drawSymbol(ctx, statusOf(n), x, y, r, n.role === 'mule_hub');
        if (n.type === 'device') { bw = r * 0.75; bh = r * 1.15; } else if (n.role === 'mule_hub') { bw += 4; bh += 4; }
      }
      const mark = n.id === selected ? C.accent : n.id === hot ? INK : P.hits?.has(n.id) ? C.accent : null;
      if (mark) {
        rounded(ctx, x - bw - 5, y - bh - 5, bw * 2 + 10, bh * 2 + 10, n.type === 'customer' || n.type === 'device' ? r * 0.7 + 4 : 99);
        ctx.lineWidth = n.id === selected ? 3 : 2;
        ctx.strokeStyle = mark;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      p.box = { x, y, bw, bh };
      if (bright(n.id)) boxes.push({ x: x - bw - 2, y: y - bh - 2, w: bw * 2 + 4, h: bh * 2 + 4, id: n.id });
    }

    /* ---- text, kept clear of symbols and of other text */
    const clash = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const write = (text, x, y, color, alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      ctx.globalAlpha = 1;
    };
    ctx.textBaseline = 'middle';

    /* column headings stay at the top while the map moves */
    const shownPayees = P.net.nodes.filter((n) => n.type === 'payee' && P.visible.has(n.id));
    const heads = [];
    const ringHeads = (sign) => ['Collect', 'Pass on', 'Cash out'].map((t, i) => [sign * L.cols.ring[i], t]);
    if (L.cols.both && shownPayees.some(inRing)) heads.push(...ringHeads(-1).reverse());
    if (!L.cols.both && shownPayees.some((n) => !inRing(n))) heads.push([L.cols.payee, P.narrow ? 'Payees' : 'Everyday payees']);
    if (P.net.nodes.some((n) => n.type === 'customer' && P.visible.has(n.id))) heads.push([L.cols.customer, 'Customers']);
    if (shownPayees.some(inRing)) {
      if (P.narrow && k < 0.8) heads.push([L.cols.ring[1], 'Fraud rings']);
      else heads.push(...ringHeads(1));
    }
    ctx.font = font(600, 12);
    ctx.textAlign = 'center';
    let edge = -99;
    for (const [wx, text] of heads) {
      const w = ctx.measureText(text).width;
      const x = X(wx);
      if (x - w / 2 < Math.max(6, edge + 10) || x + w / 2 > s.w - 6) continue;
      edge = x + w / 2;
      const box = { x: x - w / 2 - 6, y: 6, w: w + 12, h: 20 };
      boxes.push(box);
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      rounded(ctx, box.x, box.y, box.w, box.h, 6);
      ctx.fill();
      ctx.fillStyle = C.text2;
      ctx.fillText(text, x, 16.5);
    }

    ctx.textAlign = 'left';
    if (L.box && shownPayees.some((n) => !inRing(n))) {
      ctx.font = font(650, 13);
      const x = X(L.box.x) + 2;
      const y = Y(L.box.y) - 12;
      write('Everyday payees', x, y, INK, focused ? 0.35 : 1);
      boxes.push({ x: x - 4, y: y - 12, w: ctx.measureText('Everyday payees').width + 10, h: 24 });
    }
    for (const { h, lit } of titles) {
      const widest = P.narrow ? h.w : Math.max(...L.hulls.map((q) => q.w));
      const no = `Ring ${P.net.ringNo(h.ring.id)}`;
      const x = X(h.x) + 2;
      const y = Y(h.y) - 12;
      const sev = severity(h.ring);
      ctx.font = font(600, 12);
      const wSev = ctx.measureText(sev).width;
      ctx.font = font(650, 13);
      const full = `${no}  ${ringTitle(h.ring)}`;
      const text = ctx.measureText(full).width + wSev + 18 <= widest * k ? full : no;
      const w = ctx.measureText(text).width;
      write(text, x, y, INK, lit ? 1 : 0.35);
      ctx.font = font(600, 12);
      write(sev, x + w + 9, y, severe(h.ring) ? C.red : C.amber, lit ? 1 : 0.35);
      h.title = { x: x - 4, y: y - 12, w: w + wSev + 20, h: 24 };
      boxes.push(h.title);
    }

    const anyRing = shownPayees.some(inRing);
    const few = focused && focused.size < 16;
    const roomy = (from) => few || k >= (P.narrow ? 0.95 : from);
    const rank = (n) => {
      if (n.id === selected) return 0;
      if (n.id === hot) return 1;
      if (P.hits?.has(n.id)) return 2;
      if (focused && !bright(n.id)) return 99;
      if (near?.has(n.id)) return 3;
      if (n.role === 'mule_hub') return 4;
      if (n.role === 'cashout') return 5;
      if (n.type === 'payee' && inRing(n)) return 6;
      if (n.type === 'customer') return roomy(0.5) ? 7 : 99;
      if (n.type === 'payee') return roomy(0.75) || !anyRing ? 8 : 99;
      if (n.type === 'device') return k >= 1.05 || (focused && selected && focused.size < 10) ? 9 : 99;
      return 99;
    };
    const order = P.net.nodes.filter((n) => P.visible.has(n.id)).map((n) => [rank(n), n]).filter((a) => a[0] < 99).sort((a, b) => a[0] - b[0]);
    for (const [pr, n] of order) {
      const { x, y, bw, bh } = L.pos.get(n.id).box;
      ctx.font = font(pr <= 1 || n.role === 'mule_hub' ? 650 : 500, 12);
      const name = n.type === 'cohort' ? 'payers' : shortName(n);
      const words = name.split(' ');
      const forms = [[name]];
      if (words.length > 2 || (P.narrow && words.length > 1)) { const cut = Math.ceil(words.length / 2); forms.push([words.slice(0, cut).join(' '), words.slice(cut).join(' ')]); }
      if (P.narrow && words.length === 3) forms.push(words);
      let best = null;
      forms.forEach((lines, fi) => {
        const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
        const h = lines.length * 14;
        [[x - w / 2, y + bh + 5], [x - w / 2, y - bh - h - 5], [x + bw + 7, y - h / 2], [x - bw - 7 - w, y - h / 2], [x + bw * 0.6, y + bh + 3], [x + bw * 0.6, y - bh - h - 3]].forEach(([bx, by], i) => {
          const box = { x: bx - 2, y: by - 1, w: w + 4, h: h + 2 };
          if (box.x < 3 || box.y < 3 || box.x + box.w > s.w - 3 || box.y + box.h > s.h - 3) return;
          if (boxes.some((b) => b.id !== n.id && clash(box, b))) return;
          const crossed = samples.reduce((c, q) => c + (q.x > box.x && q.x < box.x + box.w && q.y > box.y && q.y < box.y + box.h ? 1 : 0), 0);
          const straddles = L.hulls.some((q) => [X(q.x), X(q.x + q.w)].some((v) => v > box.x && v < box.x + box.w && box.y < Y(q.y + q.h) && box.y + box.h > Y(q.y)) || [Y(q.y), Y(q.y + q.h)].some((v) => v > box.y && v < box.y + box.h && box.x < X(q.x + q.w) && box.x + box.w > X(q.x)));
          const score = crossed + i * 0.7 + fi * 0.9 + (straddles ? 2.5 : 0) + (i === 3 && n.type === 'payee' ? 5 : 0);
          if (!best || score < best.score) best = { score, crossed, box, lines, w, align: i < 2 ? 'center' : i === 3 ? 'right' : 'left' };
        });
      });
      if (!best || (pr > 5 && best.crossed > 4)) continue;
      boxes.push(best.box);
      ctx.textAlign = best.align;
      const tx = best.box.x + 2 + (best.align === 'center' ? best.w / 2 : best.align === 'right' ? best.w : 0);
      best.lines.forEach((l, i) => write(l, tx, best.box.y + 8 + i * 14, INK));
    }

    /* amounts, only on the links of the selected entity */
    if (selected) {
      ctx.font = font(600, 12);
      ctx.textAlign = 'center';
      P.net.links(selected).filter((e) => isMoney(e) && geo.has(e.id)).sort((a, b) => b.amount - a.amount).forEach((e) => {
        const text = inr(e.amount);
        const w = ctx.measureText(text).width;
        for (const t of [0.5, 0.4, 0.6, 0.32, 0.68, 0.25]) {
          const p = bezier(geo.get(e.id), t);
          const box = { x: p.x - w / 2 - 6, y: p.y - 9, w: w + 12, h: 18 };
          if (box.x < 2 || box.x + box.w > s.w - 2 || boxes.some((b) => clash(box, b))) continue;
          boxes.push(box);
          rounded(ctx, box.x, box.y, box.w, box.h, 9);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(16,27,43,.16)';
          ctx.stroke();
          ctx.fillStyle = inRing(P.net.node(e.target)) ? C.red : INK;
          ctx.fillText(text, p.x, p.y + 0.5);
          return;
        }
      });
    }

    /* the hover card follows its entity */
    const tip = tipRef.current;
    if (tip && hot && L.pos.get(hot)?.box) {
      const b = L.pos.get(hot).box;
      const tw = tip.offsetWidth;
      const th = tip.offsetHeight;
      const under = b.y - b.bh - th - 26 < 4;
      tip.style.transform = `translate(${Math.round(clamp(b.x - tw / 2, 6, s.w - tw - 6))}px, ${Math.round(under ? b.y + b.bh + 26 : b.y - b.bh - th - 26)}px)`;
    }

    if (P.replay && now - P.replay.start > STEP_MS && s.ended !== P.replay) { s.ended = P.replay; P.onReplayEnd(); }
    if (moving || P.replay) request();
  };

  /* ---------------------------------------------------------------- pointer */
  const find = (x, y, touch) => {
    let best = null;
    for (const [id, p] of layout?.pos || []) {
      if (!p.box || !visible.has(id)) continue;
      const dist = Math.hypot(Math.max(0, Math.abs(x - p.box.x) - p.box.bw), Math.max(0, Math.abs(y - p.box.y) - p.box.bh));
      if (dist < (touch ? 14 : 6) && (!best || dist < best.dist)) best = { id, dist };
    }
    return best && best.id;
  };
  const findRing = (x, y) => {
    const { cam } = st.current;
    const inside = (b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
    const h = (layout?.hulls || []).find((q) => net.members(q.ring).some((m) => visible.has(m.id))
      && ((q.title && inside(q.title)) || inside({ x: cam.x + q.x * cam.k, y: cam.y + q.y * cam.k, w: q.w * cam.k, h: q.h * cam.k })));
    return h ? h.ring.id : null;
  };
  const at = (e) => { const b = canvasRef.current.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const setHot = (id) => { if (st.current.hover !== id) { st.current.hover = id; setHover(id); } };
  const syncTouch = () => {
    /* at the default zoom a vertical swipe scrolls the page; once zoomed in it moves the map */
    const s = st.current;
    if (canvasRef.current) canvasRef.current.style.touchAction = s.goal && s.goal.k > s.fitK * 1.08 ? 'none' : 'pan-y';
  };
  useEffect(syncTouch);

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [x, y] = at(e);
    pointers.current.set(e.pointerId, { x, y });
    try { canvasRef.current.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    st.current.cursor = null;
    setCursor(null);
    if (pointers.current.size === 1) drag.current = { x, y, moved: false, touch: e.pointerType === 'touch' };
    else if (drag.current) drag.current.moved = true;
  };
  const move = (e) => {
    const s = st.current;
    if (!s.cam) return;
    const [x, y] = at(e);
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'touch') return;
      const id = find(x, y);
      const ring = id ? null : findRing(x, y);
      setHot(id);
      if (s.hoverRing !== ring) { s.hoverRing = ring; request(); }
      canvasRef.current.style.cursor = id || ring ? 'pointer' : 'grab';
      return;
    }
    if (pointers.current.size === 2) {
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      zoom(Math.hypot(x - other.x, y - other.y) / Math.max(1, before), (x + other.x) / 2, (y + other.y) / 2);
      s.cam = { ...s.goal };
    } else if (drag.current) {
      if (!drag.current.moved && Math.hypot(x - drag.current.x, y - drag.current.y) > 5) { drag.current.moved = true; setHot(null); }
      if (drag.current.moved) {
        s.goal = { k: s.goal.k, x: s.goal.x + x - prev.x, y: s.goal.y + y - prev.y };
        s.cam = { ...s.goal };
        s.auto = false;
        canvasRef.current.style.cursor = 'grabbing';
        request();
      }
    }
    pointers.current.set(e.pointerId, { x, y });
  };
  const up = (e, cancelled) => {
    if (!pointers.current.delete(e.pointerId) || pointers.current.size) return;
    const d = drag.current;
    drag.current = null;
    syncTouch();
    canvasRef.current.style.cursor = 'grab';
    if (cancelled || !d || d.moved) return;
    const [x, y] = at(e);
    const id = find(x, y, d.touch);
    const ring = id ? null : findRing(x, y);
    onSelect(id ? { type: 'node', id } : ring ? { type: 'ring', id: ring } : null);
  };

  useEffect(() => {
    const cv = canvasRef.current;
    const wheel = (e) => {
      const b = cv.getBoundingClientRect();
      const delta = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -120, 120);
      /* at either zoom limit the page scrolls as usual */
      if (zoom(Math.exp(-delta * (e.ctrlKey ? 0.008 : 0.0022)), e.clientX - b.left, e.clientY - b.top)) e.preventDefault();
    };
    cv.addEventListener('wheel', wheel, { passive: false });
    return () => cv.removeEventListener('wheel', wheel);
  }, [zoom]);

  /* ---------------------------------------------------------------- keyboard */
  const moveCursor = (id) => {
    const s = st.current;
    const p = layout.pos.get(id);
    if (!p || !s.goal) return;
    s.cursor = id;
    setCursor(id);
    const x = s.goal.x + p.x * s.goal.k;
    const y = s.goal.y + p.y * s.goal.k;
    const dx = x < 40 || x > s.w - 40 ? s.w / 2 - x : 0;
    const dy = y < 40 || y > s.h - 30 ? s.h / 2 - y : 0;
    if (dx || dy) go({ k: s.goal.k, x: s.goal.x + dx, y: s.goal.y + dy });
    else request();
  };
  const startId = () => (view?.type === 'node' && visible.has(view.id) ? view.id : null)
    || net.rings.map((r) => r.anchor_id).find((id) => visible.has(id)) || [...visible][0];
  const key = (e) => {
    const s = st.current;
    if (!layout || !s.goal || e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir && e.shiftKey) go({ k: s.goal.k, x: s.goal.x - dir[0] * 70, y: s.goal.y - dir[1] * 70 });
    else if (dir) {
      const from = layout.pos.get(s.cursor);
      let best = from ? null : { id: startId() };
      for (const [id, p] of from ? layout.pos : []) {
        if (id === s.cursor || !visible.has(id)) continue;
        const along = (p.x - from.x) * dir[0] + (p.y - from.y) * dir[1];
        const off = Math.abs((p.x - from.x) * dir[1]) + Math.abs((p.y - from.y) * dir[0]);
        if (along < 4 || off > along * 2.5) continue;
        const score = along + off * 1.6;
        if (!best || score < best.score) best = { id, score };
      }
      if (best) moveCursor(best.id);
    } else if ((e.key === 'Enter' || e.key === ' ') && s.cursor) onSelect({ type: 'node', id: s.cursor }, true);
    else if (e.key === '+' || e.key === '=') zoom(1.35);
    else if (e.key === '-') zoom(1 / 1.35);
    else if (e.key === '0' || e.key === 'f' || e.key === 'F') fit(null);
    else return;
    e.preventDefault();
  };

  const shown = hover || cursor;
  const tipNode = shown && visible.has(shown) ? net.node(shown) : null;
  return (
    <div className="tg-map" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="tg-canvas"
        tabIndex={0}
        role="application"
        aria-label={`Network map: ${plural(visible.size, 'item')}, ${plural(net.rings.length, 'suspected fraud ring')}`}
        aria-describedby="tg-map-help"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => up(e)}
        onPointerCancel={(e) => up(e, true)}
        onPointerLeave={() => { setHot(null); if (st.current.hoverRing) { st.current.hoverRing = null; request(); } }}
        onFocus={(e) => { if (layout && e.currentTarget.matches(':focus-visible')) moveCursor(startId()); }}
        onBlur={() => { st.current.cursor = null; setCursor(null); }}
        onKeyDown={key}
      />
      <p id="tg-map-help" className="tg-sr">Arrow keys move between items, Enter opens details, plus and minus zoom, 0 shows everything, Escape clears. Every account is also listed in the details panel.</p>
      {tipNode && view?.id !== shown && (
        <div className="tg-tip" ref={tipRef} aria-hidden="true">
          <strong>{nodeTitle(tipNode)}</strong>
          <span>{roleName(tipNode)}{tipNode.ring_id ? `, ring ${net.ringNo(tipNode.ring_id)}` : ''}</span>
          <span>{summaryLine(tipNode, net)}</span>
        </div>
      )}
      <p className="tg-sr" aria-live="polite">{cursor && tipNode ? `${nodeTitle(tipNode)}. ${roleName(tipNode)}. ${summaryLine(tipNode, net)}.` : ''}</p>
    </div>
  );
}

/* ================================================================== details panel */

function Severity({ ring }) {
  return <span className={'tg-sev' + (severe(ring) ? ' is-red' : ' is-amber')}><Icon name="alert" />{severity(ring)}</span>;
}

function PanelHead({ kicker, title, sub, onClear, children }) {
  return (
    <header className="tg-phead">
      <div>
        <p className="tg-kicker">{kicker}</p>
        <h2 id="tg-panel-title" tabIndex={-1}>{title}</h2>
        {sub && <p className="tg-sub">{sub}</p>}
        {children}
      </div>
      <button type="button" className="tg-iconbtn" aria-label="Clear selection" title="Clear selection (Esc)" onClick={onClear}><Icon name="x" /></button>
    </header>
  );
}

function Facts({ items }) {
  return <dl className="tg-facts">{items.filter(Boolean).map(([label, value, sub]) => <div key={label}><dt>{label}</dt><dd>{value}{sub && <small>{sub}</small>}</dd></div>)}</dl>;
}

function LinkRow({ node, sub, amount, risky, onClick }) {
  return (
    <button type="button" className="tg-row" onClick={onClick}>
      <NodeGlyph node={node} size={24} />
      <span className="tg-row-main"><strong>{shortName(node)}</strong><em>{sub}</em></span>
      {amount != null && <b className={risky ? 'is-risk' : ''}>{inr(amount)}</b>}
    </button>
  );
}
function LinkList({ title, edges, side, net, onNode }) {
  if (!edges.length) return null;
  return (
    <section className="tg-sec">
      <h3>{title}</h3>
      {edges.slice().sort((a, b) => b.amount - a.amount).map((e) => {
        const n = net.node(e[side]);
        return <LinkRow key={e.id} node={n} sub={edgeNote(e)} amount={e.amount} risky={inRing(net.node(e.target))} onClick={() => onNode(n.id)} />;
      })}
    </section>
  );
}
function Why({ title, items }) {
  return items.length ? <section className="tg-sec"><h3>{title}</h3><ul className="tg-why">{items.map((t) => <li key={t}>{t}</li>)}</ul></section> : null;
}
function Verdict({ tone, title, children }) {
  return <p className={'tg-verdict is-' + tone}><Icon name={tone === 'ok' ? 'check' : 'alert'} /><span>{title && <strong>{title}</strong>}{children}</span></p>;
}
const reportLine = (n) => `${roleName(n)}, ${n.reported ? plural(n.fraud_reports, 'report') : 'never reported'}`;

function Overview({ net, onNode, onRing }) {
  const rings = net.rings.slice().sort((a, b) => b.value_at_risk - a.value_at_risk);
  const hidden = net.nodes.filter((n) => n.type === 'payee' && inRing(n) && !n.reported);
  return (
    <>
      <section className="tg-panel">
        <h2 id="tg-panel-title" tabIndex={-1} className="tg-ptitle">{rings.length ? plural(rings.length, 'suspected fraud ring') : 'No fraud rings found'}</h2>
        {rings.length > 0 && <p className="tg-sub">Accounts that share phones and pass money to each other. Largest first.</p>}
        <div className="tg-rings">
          {rings.map((r) => (
            <button key={r.id} type="button" className="tg-ring" onClick={() => onRing(r.id)}>
              <span className="tg-ring-top"><em>Ring {net.ringNo(r.id)}</em><Severity ring={r} /></span>
              <strong>{ringTitle(r)}</strong>
              <span className="tg-ring-line"><b>{inrCompact(r.value_at_risk)}</b> at risk from {plural(r.payers_24h, 'payer')}</span>
              <span className="tg-ring-line">{plural(r.accounts, 'account')}, hub is {r.anchor_label}</span>
              <span className="tg-ring-go">Inspect ring <Icon name="chevron" /></span>
            </button>
          ))}
        </div>
      </section>
      {hidden.length > 0 && (
        <section className="tg-panel">
          <div className="tg-sec is-first">
            <h3>Found only through links</h3>
            <p className="tg-sub">No one has reported {hidden.length === 1 ? 'this account' : 'these accounts'} yet.</p>
            {hidden.map((n) => <LinkRow key={n.id} node={n} sub={`${roleName(n)}, ring ${net.ringNo(n.ring_id)}`} onClick={() => onNode(n.id)} />)}
          </div>
        </section>
      )}
    </>
  );
}

function RingPanel({ ring, net, onNode, onClear, onFit }) {
  const members = net.members(ring);
  const own = new Set(members.map((m) => m.id));
  const inflow = net.edges.filter((e) => e.tone === 'risk' && own.has(e.target));
  const passed = net.edges.filter((e) => e.subtype === 'layering' && own.has(e.source));
  const cash = net.edges.filter((e) => e.subtype === 'cashout' && own.has(e.source));
  const sum = (a) => inrCompact(a.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const targets = (a) => [...new Set(a.map((e) => e.target))].map(net.node);
  const hubs = members.filter((m) => m.role === 'mule_hub');
  const silent = members.filter((m) => !m.reported);
  const reports = members.reduce((s, m) => s + (Number(m.fraud_reports) || 0), 0);
  const outside = targets(cash).filter((n) => n.ring_id !== ring.id);
  const steps = [
    inflow.length && ['Victims pay in', sum(inflow), `${plural(ring.payers_24h, 'payer')}, mostly to ${listNames((hubs.length ? hubs : members.slice(0, 1)).map(shortName))}`],
    passed.length && ['Passed between accounts', sum(passed), `Through ${listNames(targets(passed).map(shortName))}`],
    cash.length && ['Cashed out', sum(cash), listNames(targets(cash).map((n) => shortName(n) + (n.ring_id !== ring.id ? ` (ring ${net.ringNo(n.ring_id)})` : '')))],
  ].filter(Boolean);
  const why = [
    ...net.phones(ring).map((d) => `Phone ${d.label} (${String(d.sublabel || '').replace(' · ', ', ')}) is used by ${listNames(net.owners(d).map(shortName))}.`),
    `${plural(reports, 'fraud report')} across ${plural(members.length - silent.length, 'account')}.`,
    ...silent.map((m) => `${m.label} has never been reported. Only the shared phone links it here.`),
    ...outside.map((n) => `Some money leaves through ${shortName(n)}, which also serves ring ${net.ringNo(n.ring_id)}.`),
  ];
  return (
    <section className="tg-panel">
      <PanelHead kicker={`Ring file · Ring ${net.ringNo(ring.id)}`} title={ring.name} sub={ring.typology_label} onClear={onClear}><Severity ring={ring} /></PanelHead>
      <Facts items={[['At risk', inr(ring.value_at_risk), 'last 24 hours'], ['Payers', ring.payers_24h, 'last 24 hours'], ['Accounts', members.length, `${members.length - silent.length} reported`], ['Shared phones', net.phones(ring).length]]} />
      <section className="tg-sec">
        <h3>Where the money goes</h3>
        <ol className="tg-steps">{steps.map(([a, b, c]) => <li key={a}><span>{a}<b>{b}</b></span><em>{c}</em></li>)}</ol>
      </section>
      <Why title="Evidence" items={why} />
      <section className="tg-sec">
        <h3>Accounts and money received</h3>
        {members.map((m) => <LinkRow key={m.id} node={m} sub={reportLine(m)} amount={m.amount_in_24h} onClick={() => onNode(m.id)} />)}
      </section>
      <div className="tg-actions">
        <button type="button" className="v3-btn v3-btn-outline" onClick={() => onFit(ring.id)}>Centre on map</button>
        <button type="button" className="v3-btn v3-btn-outline" onClick={onClear}>Back to all rings</button>
      </div>
    </section>
  );
}

function NodePanel({ node, net, onNode, onRing, onClear, inCase }) {
  const ring = node.ring_id ? net.ring(node.ring_id) : null;
  const place = String(node.sublabel || '').replace(' · demo user', '').replaceAll(' · ', ', ');
  const ringLink = ring && (
    <button type="button" className="tg-inring" onClick={() => onRing(ring.id)}>
      <span><em>Part of ring {net.ringNo(ring.id)}</em><strong>{ringTitle(ring)}</strong></span><Icon name="chevron" />
    </button>
  );
  if (node.type === 'customer') {
    const out = net.out(node.id);
    const bad = out.filter((e) => inRing(net.node(e.target)));
    return (
      <section className="tg-panel">
        <PanelHead kicker="Customer file" title={node.label} sub={place} onClear={onClear} />
        {bad.length
          ? <Verdict tone="red" title="Likely a victim">Paid {inr(bad.reduce((s, e) => s + e.amount, 0))} to {plural(bad.length, 'account')} in a suspected ring.</Verdict>
          : <Verdict tone="ok">No payments to suspicious accounts.</Verdict>}
        <LinkList title="Payments to ring accounts" edges={bad} side="target" net={net} onNode={onNode} />
        <LinkList title="Everyday payments" edges={out.filter((e) => !bad.includes(e))} side="target" net={net} onNode={onNode} />
      </section>
    );
  }
  if (node.type === 'device') {
    const owners = net.owners(node);
    return (
      <section className="tg-panel">
        <PanelHead kicker="Shared phone" title={nodeTitle(node)} sub={place} onClear={onClear} />
        <Verdict tone="red" title={`${plural(owners.length, 'account')}, one phone`}>Accounts in different names run from this phone. That is the strongest sign they belong to the same group.</Verdict>
        <section className="tg-sec"><h3>Accounts on this phone</h3>{owners.map((o) => <LinkRow key={o.id} node={o} sub={reportLine(o)} onClick={() => onNode(o.id)} />)}</section>
        {ringLink}
      </section>
    );
  }
  if (node.type === 'cohort') {
    return (
      <section className="tg-panel">
        <PanelHead kicker="Group of payers" title={plural(net.payers(node.id), ring ? 'unrelated payer' : 'payer')} sub="Last 24 hours, shown together" onClear={onClear} />
        {ring
          ? <Verdict tone="red">People with no link to each other sent {inrCompact(node.amount_out_24h)} to the same few accounts in one day.</Verdict>
          : <Verdict tone="ok">Ordinary customers paying established businesses. Many payers is normal here.</Verdict>}
        <LinkList title="They paid" edges={net.out(node.id)} side="target" net={net} onNode={onNode} />
        {ringLink}
      </section>
    );
  }
  const status = statusOf(node);
  const bad = status === 'reported' || status === 'suspect';
  const phones = net.links(node.id).filter((e) => !isMoney(e)).map((e) => net.node(e.source === node.id ? e.target : e.source));
  return (
    <section className="tg-panel">
      <PanelHead kicker={`Payee file · ${roleName(node)}`} title={node.label} sub={node.vpa} onClear={onClear} />
      <Verdict tone={status === 'reported' ? 'red' : bad ? 'amber' : 'ok'} title={status === 'reported' ? 'High risk' : bad ? 'Suspicious, not yet reported' : 'No sign of fraud'}>{explain(node, ring, net)}</Verdict>
      <Facts items={[
        ['Money in', inr(node.amount_in_24h), 'last 24 hours'], ['Money out', inr(node.amount_out_24h), 'last 24 hours'],
        ['Payers', Number(node.payers_24h || 0).toLocaleString('en-IN'), 'last 24 hours'], node.age_days != null && ['Account age', plural(node.age_days, 'day')],
        ['Fraud reports', node.fraud_reports ?? 0], node.trust_score != null && ['Trust score', `${node.trust_score} of 100`],
      ]} />
      {bad && !inCase && <Why title="Why it is suspicious" items={reasons(node, net)} />}
      <LinkList title="Money in from" edges={net.into(node.id)} side="source" net={net} onNode={onNode} />
      <LinkList title="Money out to" edges={net.out(node.id)} side="target" net={net} onNode={onNode} />
      {phones.length > 0 && <section className="tg-sec"><h3>Shared phones</h3>{phones.map((d) => <LinkRow key={d.id} node={d} sub={`Also used by ${listNames(net.owners(d).filter((o) => o.id !== node.id).map(shortName))}`} onClick={() => onNode(d.id)} />)}</section>}
      {ringLink}
      {node.vpa && <div className="tg-actions"><Link className="v3-btn v3-btn-outline" href={'/customer?vpa=' + encodeURIComponent(node.vpa)}>Run a safety check on this payee</Link></div>}
    </section>
  );
}

const STATUS_WORD = { in_review: 'In review', released: 'Released', released_after_hold: 'Released after hold', cancelled_hold: 'Cancelled', blocked: 'Blocked', held: 'On hold', reported: 'Reported' };
function CasePanel({ caseData, net }) {
  const c = caseData.case || {};
  const node = net.node(caseData.focus_id);
  const ring = node && net.ring(node.ring_id);
  const evidence = node && inRing(node) ? reasons(node, net) : (caseData.evidence || []).map((t) => t.replace('day(s)', 'days').replace('report(s)', 'reports'));
  const status = STATUS_WORD[c.status] || String(c.status || '').replaceAll('_', ' ');
  return (
    <section className="tg-panel" aria-label="Case context">
      <p className="tg-kicker">Case context{status && ` · ${status}`}</p>
      <h2 className="tg-ptitle">{inr(c.amount)} to {c.payee_name || (node && node.label) || 'this payee'}</h2>
      <p className="tg-sub">{!node ? 'This payee has no recorded links yet, so the full network is shown.' : ring ? `This payee belongs to the ${ring.name}.` : 'This payee has no link to a suspicious account.'}</p>
      <Why title="Evidence" items={evidence} />
      <div className="tg-actions"><Link className="v3-btn v3-btn-primary" href={'/cases?case=' + encodeURIComponent(caseData.case_id || c.case_id)}>Open in Case desk</Link></div>
    </section>
  );
}

/* ================================================================== page */

function takeaways(net) {
  const out = [];
  const phones = net.nodes.filter((n) => n.type === 'device');
  const owners = new Set(phones.flatMap((d) => net.owners(d).map((o) => o.id)));
  if (phones.length) out.push(['phone', 'Shared phones give rings away', `${plural(phones.length, 'phone')} connect ${owners.size} ring accounts, even where the names look unrelated.`]);
  const cash = net.edges.filter((e) => e.subtype === 'cashout');
  if (cash.length) out.push(['arrow-up-right', 'Few exits, easier to stop', `${inrCompact(cash.reduce((s, e) => s + e.amount, 0))} left through just ${plural(new Set(cash.map((e) => e.target)).size, 'cash-out account')}.`]);
  const busy = net.nodes.filter((n) => n.type === 'payee' && !inRing(n) && !n.fraud_reports).sort((a, b) => b.payers_24h - a.payers_24h)[0];
  if (busy) out.push(['shield-check', 'Busy does not mean risky', `${busy.label} had ${plural(busy.payers_24h, 'payer')} in 24 hours and has no reports. Links matter more than volume.`]);
  return out;
}

async function getJson(fetcher, url, signal) {
  const r = await fetcher(url, { method: 'GET', signal, cache: 'no-store', credentials: 'same-origin', headers: { Accept: 'application/json' } });
  return { ok: r.ok, status: r.status, json: await r.json().catch(() => null) };
}

export default function TrustNetwork() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [caseData, setCaseData] = useState(null);
  const [caseError, setCaseError] = useState(null);
  const [mode, setMode] = useState('all');
  const [view, setView] = useState(null);
  const [command, setCommand] = useState(null);
  const [replay, setReplay] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [option, setOption] = useState(0);
  const [keyOpen, setKeyOpen] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const panelRef = useRef(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    const ctrl = new AbortController();
    let late = false;
    const timer = setTimeout(() => { late = true; ctrl.abort(); }, 20000);
    const params = new URLSearchParams(window.location.search);
    const caseId = params.get('case');
    const vpa = params.get('vpa');
    (async () => {
      try {
        const graph = await getJson(fetch, '/api/graph', ctrl.signal);
        if (!graph.ok || !graph.json) throw new Error('load');
        let found = null;
        if (caseId) {
          const c = await getJson(kfetch, '/api/graph/case/' + encodeURIComponent(caseId), ctrl.signal)
            .catch((e) => { if (e.name === 'AbortError') throw e; return { ok: false }; });
          if (c.ok && c.json) found = c.json;
          else setCaseError(c.status === 404 ? 'That case was not found, so the full network is shown.' : 'That case could not be loaded, so the full network is shown.');
        }
        if (ctrl.signal.aborted) return;
        setData(graph.json);
        setCaseData(found);
        const nodes = graph.json.nodes || [];
        const target = (found && nodes.find((n) => n.id === found.focus_id)) || (vpa && nodes.find((n) => n.vpa === vpa));
        if (target) {
          setView({ type: 'node', id: target.id });
          setCommand({ kind: 'ids', ids: buildNet(graph.json).near(target.id) });
        }
      } catch {
        if (ctrl.signal.aborted && !late) return;
        setError(late ? 'It took too long to load. Please try again.' : 'Check the connection and try again.');
      } finally { clearTimeout(timer); }
    })();
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [retryKey]);

  const net = useMemo(() => (data ? buildNet(data) : null), [data]);
  const visible = useMemo(() => computeVisibleNodeIds(data, mode), [data, mode]);
  const focus = useMemo(() => {
    if (!caseData || !net) return null;
    return new Set([...(caseData.nodes || []).map((n) => n.id), ...(caseData.path_node_ids || []), caseData.focus_id].filter((id) => net.byId.has(id)));
  }, [caseData, net]);

  const run = (kind, extra) => setCommand({ kind, ...extra });
  /* show: bring it into view as well.  Clicks on a wide map leave the map where it is. */
  const select = useCallback((next, show) => {
    setView(next);
    if (!next || !net) return;
    if (next.type === 'ring') setCommand({ kind: 'ids', ids: net.ringSet(net.ring(next.id)) });
    else if (show || window.innerWidth < 900) setCommand({ kind: 'ids', ids: net.near(next.id) });
  }, [net]);
  const reveal = (id) => { if (!visible.has(id)) setMode('all'); };
  const fromPanel = (next) => {
    moveFocus.current = true;
    if (next.type === 'node') reveal(next.id);
    else if (mode === 'legit') setMode('all');
    select(next, true);
  };
  const clear = () => { moveFocus.current = !!panelRef.current?.contains(document.activeElement); select(null); run('fit'); };
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (panelRef.current) panelRef.current.scrollTop = 0;
    document.getElementById('tg-panel-title')?.focus({ preventScroll: window.innerWidth >= 900 });
  }, [view]);

  const changeMode = (next) => {
    const ids = computeVisibleNodeIds(data, next);
    setMode(next);
    if (view && (view.type === 'node' ? !ids.has(view.id) : next === 'legit')) setView(null);
  };

  /* the money keeps flowing, step after step, until someone pauses it */
  useEffect(() => { setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  const flowRing = view?.type === 'ring' ? view.id : null;
  useEffect(() => {
    const steps = playing && net ? replaySteps(net, visible, flowRing ? net.ring(flowRing) : null) : [];
    setReplay(steps.length ? { steps, index: 0, start: performance.now() } : null);
  }, [playing, net, visible, flowRing]);
  const nextStep = useCallback(() => setReplay((r) => r && { ...r, index: (r.index + 1) % r.steps.length, start: performance.now() }), []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !net) return [];
    return net.nodes.filter((n) => [nodeTitle(n), n.vpa, n.sublabel, roleName(n)].some((t) => String(t || '').toLowerCase().includes(q))).slice(0, 7);
  }, [query, net]);
  const hits = useMemo(() => new Set(matches.map((n) => n.id)), [matches]);
  const pick = (n) => { if (!n) return; reveal(n.id); setQuery(''); setOpen(false); select({ type: 'node', id: n.id }, true); };

  const stats = (data && data.stats) || {};
  const node = view?.type === 'node' && net ? net.node(view.id) : null;
  const ring = view?.type === 'ring' && net ? net.ring(view.id) : null;
  const panel = { net, onNode: (id) => fromPanel({ type: 'node', id }), onRing: (id) => fromPanel({ type: 'ring', id }), onClear: clear };
  const step = replay && replay.steps[replay.index];
  const listOpen = open && !!query.trim();

  return (
    <main className="tg-page" onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && view) clear(); }}>
      <header className="tg-head">
        <div><h1>Trust graph</h1><p>Follow the money behind each scam. Simulated data.</p></div>
        {net && (
          <dl className="tg-stats" aria-label="Network summary">
            <div className="tg-pill"><dt>Fraud rings</dt><dd>{stats.rings ?? net.rings.length}</dd></div>
            <div className="tg-pill"><dt>At risk in 24 hours</dt><dd>{inrCompact(stats.value_at_risk)}</dd></div>
            <div className="tg-pill"><dt>Reported accounts</dt><dd>{stats.reported_payees}</dd></div>
            <div className="tg-pill"><dt>Found by links only</dt><dd>{stats.unreported_in_rings}</dd></div>
            <div className="tg-pill"><dt>Links mapped</dt><dd>{stats.edges ?? net.edges.length}</dd></div>
          </dl>
        )}
      </header>

      <div className="tg-grid">
        <section className="tg-stage" aria-label="Map">
          <div className="tg-bar">
            <div className="tg-seg k-seg" role="group" aria-label="Show">
              {FILTERS.map((f) => <button key={f.key} type="button" aria-pressed={mode === f.key} disabled={!net} onClick={() => changeMode(f.key)}>{f.label}</button>)}
            </div>
            <div className="tg-find">
              <label className="k-field">
                <Icon name="search" />
                <input
                  type="search" role="combobox" aria-label="Search the network" aria-expanded={listOpen} aria-controls="tg-results" aria-autocomplete="list"
                  aria-activedescendant={listOpen && matches[option] ? 'tg-opt-' + option : undefined}
                  placeholder="Search the network" autoComplete="off" spellCheck={false} value={query}
                  onChange={(e) => { setQuery(e.target.value); setOption(0); setOpen(true); }}
                  onFocus={() => setOpen(true)}
                  onBlur={() => setOpen(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); pick(matches[option] || matches[0]); }
                    else if (e.key === 'ArrowDown' && matches.length) { e.preventDefault(); setOption((option + 1) % matches.length); }
                    else if (e.key === 'ArrowUp' && matches.length) { e.preventDefault(); setOption((option + matches.length - 1) % matches.length); }
                    else if (e.key === 'Escape' && query) { e.preventDefault(); setQuery(''); setOpen(false); }
                  }}
                />
              </label>
              {listOpen && (
                <div className="tg-results" id="tg-results" role="listbox" aria-label="Matches">
                  {matches.map((n, i) => (
                    <div key={n.id} id={'tg-opt-' + i} role="option" aria-selected={i === option} className="tg-row" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(n)}>
                      <NodeGlyph node={n} size={22} /><span className="tg-row-main"><strong>{nodeTitle(n)}</strong><em>{n.vpa || roleName(n)}</em></span>
                    </div>
                  ))}
                  {!matches.length && <p className="tg-none">Nothing matches “{query.trim()}”.</p>}
                </div>
              )}
            </div>
            <div className="tg-zoom" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" title="Zoom out (−)" disabled={!net} onClick={() => run('out')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg></button>
              <button type="button" aria-label="Zoom in" title="Zoom in (+)" disabled={!net} onClick={() => run('in')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg></button>
              <button type="button" className="is-text" title="Show the whole map (0)" disabled={!net} onClick={() => run('fit')}>Fit</button>
              <button type="button" className="is-text is-reset" title="Clear the selection and filters" disabled={!net} onClick={() => { setMode('all'); setQuery(''); select(null); run('fit'); }}>Reset</button>
            </div>
          </div>

          {net && net.nodes.length > 0 ? (
            <GraphMap net={net} visible={visible} view={view} focus={focus} onSelect={select} command={command} replay={replay} onReplayEnd={nextStep} hits={hits} />
          ) : (
            <div className="tg-map tg-state" role={error ? 'alert' : 'status'}>
              {error ? <div><h2>The map could not be loaded</h2><p>{error}</p><button type="button" className="v3-btn v3-btn-primary" onClick={() => { setError(null); setRetryKey((k) => k + 1); }}>Try again</button></div>
                : data ? <div><h2>Nothing to show yet</h2><p>Accounts appear here once payments are checked.</p></div>
                  : <div className="tg-wait"><i /><i /><i /><p>Loading the network</p></div>}
            </div>
          )}

          {(node || ring) && (
            <a className="tg-peek" href="#tg-details">
              <span><strong>{node ? nodeTitle(node) : ring.name}</strong><em>{node ? summaryLine(node, net) : `${inrCompact(ring.value_at_risk)} at risk`}</em></span><b>Details <Icon name="arrow-down" /></b>
            </a>
          )}

          <div className="tg-foot">
            <button type="button" className="v3-btn v3-btn-outline tg-replay" disabled={!net} onClick={() => setPlaying(!playing)}><Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause money flow' : 'Play money flow'}</button>
            <button type="button" className="v3-btn v3-btn-outline tg-keybtn" aria-expanded={keyOpen} aria-controls="tg-key" onClick={() => setKeyOpen(!keyOpen)}>{keyOpen ? 'Hide key' : 'Show key'}</button>
            <p className="tg-step">{step && <><span>Step {replay.index + 1} of {replay.steps.length}</span> <strong>{step.text}</strong> <b>{inrCompact(step.total)}</b></>}</p>
            <ul className={'tg-key' + (keyOpen ? ' is-open' : '')} id="tg-key" aria-label="Key">
              <li><Glyph kind="reported" size={18} />Reported</li>
              <li><Glyph kind="suspect" size={18} />In a ring, not reported</li>
              <li><Glyph kind="ok" size={18} />Known good</li>
              <li><Glyph kind="plain" size={18} />Little history</li>
              <li><Glyph kind="customer" size={18} />Customer</li>
              <li><Glyph kind="device" size={18} />Shared phone</li>
              <li><span className="tg-keypill">31</span>Number of payers</li>
              <li><svg width="30" height="12" viewBox="0 0 30 12" aria-hidden="true"><path d="M1 6h20" stroke="#b3261e" strokeWidth="2.6" /><path d="M29 6l-9-4.5v9z" fill="#b3261e" /></svg>Money, thicker is more</li>
            </ul>
          </div>
        </section>

        <aside className="tg-inspector" id="tg-details" ref={panelRef} aria-label="Details">
          {caseError && <p className="tg-notice" role="status">{caseError}</p>}
          {net && caseData && <CasePanel caseData={caseData} net={net} />}
          {!net ? (error ? null : <div className="tg-panel tg-skel" aria-hidden="true"><i /><i /><i /><i /><i /></div>)
            : ring ? <RingPanel {...panel} ring={ring} onFit={(id) => run('ids', { ids: net.ringSet(net.ring(id)) })} />
              : node ? <NodePanel {...panel} node={node} inCase={!!caseData && caseData.focus_id === node.id} />
                : <Overview {...panel} />}
        </aside>
      </div>

      {net && (
        <ul className="tg-notes" aria-label="What the map shows">
          {takeaways(net).map(([icon, title, text]) => <li key={title}><Icon name={icon} /><div><h2>{title}</h2><p>{text}</p></div></li>)}
        </ul>
      )}
    </main>
  );
}
