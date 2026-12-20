'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { SURFACES, findCurrentSurface } from '@/lib/nav';

export default function AppNav() {
  const pathname = usePathname() || '/';
  const activeSurface = findCurrentSurface(pathname);
  const [health, setHealth] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onToggle() {
      setMobileOpen((v) => !v);
    }
    function onKey(e) {
      if (e.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('kavach:toggle-nav', onToggle);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('kavach:toggle-nav', onToggle);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch('/api/health', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (alive && j) setHealth(j);
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const mode = health && health.llm ? health.llm.mode : null;
  const isOk = !!(health && health.status === 'ok');
  const modeLabel =
    mode === 'offline'
      ? 'Offline mode'
      : mode === 'direct' || mode === 'agentic'
      ? 'Live AI ready'
      : health === null
      ? 'Connecting…'
      : 'API ready';

  const otherSurfaces = SURFACES.filter((s) => s.id !== activeSurface.id);

  return (
    <>
      {mobileOpen && (
        <div
          className="kv-rail-backdrop"
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={'kv-rail' + (mobileOpen ? ' is-open' : '')}
        aria-label="Kavach product navigation"
      >
        <div className="kv-rail-top">
          <div className="kv-rail-brand-row">
            <Link className="kv-rail-brand" href="/" aria-label="Kavach Trust OS home">
              <span className="kv-rail-mark">
                <Icon name="shield-check" />
              </span>
              <span className="kv-rail-wordmark">
                <strong>KAVACH</strong>
                <span>TRUST OS</span>
              </span>
            </Link>
            <button
              type="button"
              className="kv-rail-close"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
            >
              <Icon name="x" />
            </button>
          </div>

          <div className="kv-rail-switch" role="tablist" aria-label="Switch workspace area">
            {SURFACES.map((surface) => {
              const isActive = surface.id === activeSurface.id;
              return (
                <Link
                  key={surface.id}
                  href={surface.home}
                  role="tab"
                  aria-selected={isActive}
                  className={isActive ? 'is-active' : ''}
                  title={surface.description}
                >
                  {surface.label}
                </Link>
              );
            })}
          </div>

          <nav className="kv-rail-nav" aria-label={activeSurface.fullLabel}>
            <div className="v3-nav-group">
              <span className="kv-rail-label">{activeSurface.fullLabel}</span>
              {activeSurface.pages.map((item) => {
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={'kv-rail-item' + (active ? ' is-active' : '')}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="kv-rail-divider" />

            <button
              type="button"
              className="kv-rail-more-btn"
              aria-expanded={showAll}
              onClick={() => setShowAll((v) => !v)}
            >
              <Icon name="grid" />
              <span>{showAll ? 'Hide other areas' : 'Explore other areas'}</span>
              <Icon
                name="chevron-down"
                className={'kv-rail-caret' + (showAll ? ' is-open' : '')}
              />
            </button>

            {showAll && (
              <div className="kv-rail-other">
                {otherSurfaces.map((surface) => (
                  <div key={surface.id} className="v3-nav-group">
                    <span className="kv-rail-label">{surface.fullLabel}</span>
                    {surface.pages.map((item) => {
                      const active = item.match(pathname);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={'kv-rail-item is-compact' + (active ? ' is-active' : '')}
                          aria-current={active ? 'page' : undefined}
                        >
                          <Icon name={item.icon} />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </nav>
        </div>

        <div className="kv-rail-foot">
          <button
            type="button"
            className="kv-rail-palette-btn"
            onClick={() => {
              setMobileOpen(false);
              window.dispatchEvent(new CustomEvent('kavach:open-palette'));
            }}
          >
            <Icon name="search" />
            <span>Jump to workspace…</span>
            <kbd>⌘K</kbd>
          </button>
          <div className="kv-rail-status-card" title="Synthetic demo environment — no real money moves">
            <div className="kv-rail-status-top">
              <span className={'kv-status-dot' + (isOk ? ' is-ok' : '')} aria-hidden="true" />
              <strong>{modeLabel}</strong>
              <b>v{health && health.version ? health.version : '2.0'}</b>
            </div>
            <p>Simulated environment · No real funds move.</p>
          </div>
        </div>
      </aside>
    </>
  );
}
