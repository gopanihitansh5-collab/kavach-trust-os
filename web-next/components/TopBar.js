'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { ALL_PAGES, SURFACES, findCurrentPage, findCurrentSurface } from '@/lib/nav';

export default function TopBar() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [health, setHealth] = useState(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch('/api/health', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((h) => {
          if (alive && h) setHealth(h);
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pathname]);

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setOpen(false);
        setQ('');
      }
    }
    function onOpenPalette() {
      setOpen(true);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('kavach:open-palette', onOpenPalette);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('kavach:open-palette', onOpenPalette);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setSelectedIndex(0);
      setTimeout(() => inputRef.current && inputRef.current.focus(), 20);
    }
  }, [open]);

  const currentPage = findCurrentPage(pathname);
  const currentSurface = findCurrentSurface(pathname);
  const mode = health && health.llm ? health.llm.mode : null;
  const isOk = !!(health && health.status === 'ok');
  const statusLabel =
    mode === 'offline'
      ? 'Offline templates'
      : mode === 'direct' || mode === 'agentic'
      ? 'Live AI'
      : health === null
      ? 'Connecting…'
      : 'API ready';

  const quickSwitch =
    currentSurface.id === 'ops'
      ? { href: '/customer', label: 'Customer flow', icon: 'user' }
      : { href: '/', label: 'Command Centre', icon: 'scale' };

  const filteredPages = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return ALL_PAGES;
    return ALL_PAGES.filter((p) =>
      (p.label + ' ' + p.subtitle + ' ' + p.surfaceLabel + ' ' + p.href).toLowerCase().includes(term)
    );
  }, [q]);

  const groupedPages = useMemo(() => {
    return SURFACES.map((surface) => ({
      surface,
      items: filteredPages.filter((p) => p.surfaceId === surface.id),
    })).filter((g) => g.items.length > 0);
  }, [filteredPages]);

  const flatPages = useMemo(() => groupedPages.flatMap((g) => g.items), [groupedPages]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [q]);

  async function action(kind) {
    setBusy(kind);
    try {
      if (kind === 'seed') {
        const r = await fetch('/api/demo/seed', { method: 'POST' });
        if (!r.ok) throw new Error('Seed failed (' + r.status + ')');
        setToast('Demo portfolio seeded — reloading…');
      } else {
        const r = await fetch('/api/demo/reset', { method: 'POST' });
        if (!r.ok) throw new Error('Reset failed (' + r.status + ')');
        setToast('Demo reset — reloading…');
      }
      setOpen(false);
      setTimeout(() => location.reload(), 450);
    } catch (e) {
      setToast(String(e.message || e));
      setBusy('');
      setTimeout(() => setToast(''), 2800);
    }
  }

  function handlePaletteKeyDown(e) {
    if (!flatPages.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % flatPages.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (i - 1 + flatPages.length) % flatPages.length);
    } else if (e.key === 'Enter') {
      const target = flatPages[selectedIndex];
      if (target) {
        e.preventDefault();
        setOpen(false);
        setQ('');
        router.push(target.href);
      }
    }
  }

  let runningIndex = -1;

  return (
    <>
      <header className="v3-topbar" role="banner">
        <div className="v3-topbar-left">
          <button
            type="button"
            className="v3-menu-btn"
            aria-label="Open navigation menu"
            onClick={() => window.dispatchEvent(new CustomEvent('kavach:toggle-nav'))}
          >
            <Icon name="menu" />
          </button>
          <div className="v3-topbar-title">
            <p className="v3-crumb">
              {currentSurface.fullLabel} <span>/</span> {currentPage.label}
            </p>
            <p className="v3-sub">{currentPage.subtitle}</p>
          </div>
        </div>

        <div className="v3-topbar-right">
          <button
            type="button"
            className="v3-search"
            onClick={() => setOpen(true)}
            aria-label="Search pages and actions"
          >
            <Icon name="search" />
            <span>Search workspace…</span>
            <kbd>⌘K</kbd>
          </button>
          <Link
            href="/health"
            className={'v3-health ' + (isOk ? 'is-ok' : '')}
            title="View system health and provider status"
          >
            <i aria-hidden="true" />
            {statusLabel}
          </Link>
          <Link className="v3-toplink" href={quickSwitch.href}>
            <Icon name={quickSwitch.icon} />
            <span>{quickSwitch.label}</span>
          </Link>
        </div>
      </header>

      {open && (
        <div
          className="v3-palette-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setOpen(false);
              setQ('');
            }
          }}
        >
          <div className="v3-palette" role="dialog" aria-modal="true" aria-label="Quick navigation">
            <div className="v3-palette-head">
              <Icon name="search" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={handlePaletteKeyDown}
                placeholder="Search pages, demos, or actions…"
                aria-label="Search pages and actions"
              />
              <kbd>Esc</kbd>
            </div>
            <div className="v3-palette-list">
              {groupedPages.map(({ surface, items }) => (
                <div key={surface.id}>
                  <p className="v3-palette-label">{surface.fullLabel}</p>
                  {items.map((page) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const isSelected = idx === selectedIndex;
                    const isCurrent = page.match(pathname);
                    return (
                      <Link
                        key={page.href}
                        href={page.href}
                        className={'v3-palette-row' + (isSelected ? ' is-selected' : '')}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => {
                          setOpen(false);
                          setQ('');
                        }}
                      >
                        <span className="v3-palette-ico">
                          <Icon name={page.icon} />
                        </span>
                        <span>
                          <strong>
                            {page.label}
                            {isCurrent && <span className="v3-palette-current">Current</span>}
                          </strong>
                          <em>{page.subtitle}</em>
                        </span>
                        <Icon name="arrow-right" />
                      </Link>
                    );
                  })}
                </div>
              ))}

              {!q && (
                <div>
                  <p className="v3-palette-label">Demo actions</p>
                  <button
                    type="button"
                    className="v3-palette-row"
                    disabled={!!busy}
                    onClick={() => action('seed')}
                  >
                    <span className="v3-palette-ico is-amber">
                      <Icon name="spark" />
                    </span>
                    <span>
                      <strong>{busy === 'seed' ? 'Loading…' : 'Load sample portfolio'}</strong>
                      <em>Populate six representative UPI risk scenarios</em>
                    </span>
                    <Icon name="arrow-right" />
                  </button>
                  <button
                    type="button"
                    className="v3-palette-row"
                    disabled={!!busy}
                    onClick={() => action('reset')}
                  >
                    <span className="v3-palette-ico is-neutral">
                      <Icon name="refresh" />
                    </span>
                    <span>
                      <strong>{busy === 'reset' ? 'Clearing…' : 'Clear session'}</strong>
                      <em>Remove current cases, briefs, and audit entries</em>
                    </span>
                    <Icon name="arrow-right" />
                  </button>

                  <p className="v3-palette-label">Exports</p>
                  <a
                    className="v3-palette-row"
                    href="/api/audit/export?limit=500"
                    target="_blank"
                    rel="noopener"
                  >
                    <span className="v3-palette-ico is-neutral">
                      <Icon name="download" />
                    </span>
                    <span>
                      <strong>Export audit JSON</strong>
                      <em>Download the hash-chained evidence pack</em>
                    </span>
                    <Icon name="arrow-up-right" />
                  </a>
                </div>
              )}

              {!flatPages.length && (
                <p className="v3-palette-empty">No page matches “{q}”. Try “cases”, “voice”, or “audit”.</p>
              )}
            </div>
            <div className="v3-palette-foot">
              <span><kbd>↑</kbd> <kbd>↓</kbd> navigate</span>
              <span><kbd>Enter</kbd> open</span>
              <span><kbd>Esc</kbd> close</span>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="v3-global-toast" role="status">{toast}</div>}
    </>
  );
}
