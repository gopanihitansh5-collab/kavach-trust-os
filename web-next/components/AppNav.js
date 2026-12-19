'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from '@/components/Icon';

const LINKS = [
  { href: '/', label: 'Trust Operations' },
  { href: '/customer', label: 'Customer check' },
  { href: '/graph', label: 'Trust Graph' },
  { href: '/judge', label: 'Judge & proof' },
];

export default function AppNav() {
  const pathname = usePathname() || '/';
  return (
    <nav className="kv-appnav" aria-label="Kavach product navigation">
      <Link className="kv-appnav-brand" href="/">
        <Icon name="shield-check" />
        <span>Kavach <span style={{ opacity: .65, fontWeight: 500 }}>· Trust OS</span></span>
      </Link>
      <div className="kv-appnav-links">
        {LINKS.map((l) => {
          const active = l.href === '/' ? pathname === '/' : pathname.startsWith(l.href);
          return (
            <Link key={l.href} href={l.href} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>
              {l.label}
            </Link>
          );
        })}
        <a className="is-link" href="/api/health" target="_blank" rel="noopener">API health ↗</a>
        <a className="is-link" href="/api/audit/export?limit=500" target="_blank" rel="noopener">Audit export ↗</a>
      </div>
    </nav>
  );
}
