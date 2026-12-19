'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';

const SWITCH = [
  { href: '/customer', label: 'Customer', match: (p) => p.startsWith('/customer') },
  { href: '/', label: 'Ops', match: (p) => p === '/' },
  { href: '/judge', label: 'Proof', match: (p) => p.startsWith('/judge') },
];

const NAV = [
  { href: '/', label: 'Overview', icon: 'scale', match: (p) => p === '/' },
  { href: '/customer', label: 'Customer check', icon: 'user', match: (p) => p.startsWith('/customer') },
  { href: '/graph', label: 'Beneficiary graph', icon: 'graph', match: (p) => p.startsWith('/graph') },
  { href: '/judge', label: 'Judge & proof', icon: 'shield-check', match: (p) => p.startsWith('/judge') },
];

const AUX = [
  { href: '/api/health', label: 'API health', icon: 'link' },
  { href: '/api/audit/export?limit=500', label: 'Audit export', icon: 'download' },
];

export default function AppNav() {
  const pathname = usePathname() || '/';
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && j) setHealth(j);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const mode = health && health.llm ? health.llm.mode : null;
  const modeLabel = mode === 'offline' ? 'Offline templates' : mode === 'direct' || mode === 'agentic' ? 'Live provider' : 'Connecting…';
  const model = health && health.llm && health.llm.last_model ? String(health.llm.last_model).split('/').slice(-1)[0] : null;

  return (
    <aside className="kv-rail" aria-label="Kavach product navigation">
      <div className="kv-rail-top">
        <Link className="kv-rail-brand" href="/" aria-label="Kavach Trust OS home">
          <span className="kv-rail-mark"><Icon name="shield-check" /></span>
          <span className="kv-rail-wordmark">
            <strong>KAVACH</strong>
            <span>TRUST OS</span>
          </span>
        </Link>

        <div className="kv-rail-switch" role="group" aria-label="Surfaces">
          {SWITCH.map((s) => {
            const active = s.match(pathname);
            return (
              <Link key={s.href} href={s.href} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>
                {s.label}
              </Link>
            );
          })}
        </div>

        <nav className="kv-rail-nav" aria-label="Trust Operations">
          <span className="kv-rail-label">Workspace</span>
          {NAV.map((l) => {
            const active = l.match(pathname);
            return (
              <Link key={l.href} href={l.href} className={'kv-rail-item' + (active ? ' is-active' : '')} aria-current={active ? 'page' : undefined}>
                <Icon name={l.icon} />
                <span>{l.label}</span>
              </Link>
            );
          })}
          <span className="kv-rail-label">Evidence</span>
          {AUX.map((l) => (
            <a key={l.href} className="kv-rail-item" href={l.href} target="_blank" rel="noopener">
              <Icon name={l.icon} />
              <span>{l.label} ↗</span>
            </a>
          ))}
        </nav>
      </div>

      <div className="kv-rail-foot">
        <div className="kv-rail-demo">
          <strong>Synthetic demo mode</strong>
          <span>Simulated UPI data. No real funds are moved or blocked.</span>
        </div>
        <div className="kv-rail-status" title="LLM provider chain reported by /api/health">
          <span><i aria-hidden="true" />{modeLabel}{model ? ' · ' + model : ''}</span>
          <b>v{health && health.version ? health.version : '2.0'}</b>
        </div>
      </div>
    </aside>
  );
}
