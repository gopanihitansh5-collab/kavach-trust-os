'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Dialog } from 'radix-ui';
import { Command } from 'cmdk';
import { Toaster, toast } from 'sonner';
import Icon from '@/components/Icon';
import { SURFACES, findCurrentPage } from '@/lib/nav';
import { call } from '@/lib/api';
import useHealth from '@/lib/useHealth';

export function Brand() {
  return <Link className="k-brand" href="/"><span><Icon name="shield-check" /></span>Kavach</Link>;
}

function NavList({ pathname, onNavigate }) {
  return (
    <nav className="k-nav" aria-label="Main">
      {SURFACES.map((s) => (
        <div key={s.id} className="k-nav-group">
          <h2>{s.fullLabel}</h2>
          {s.pages.map((p) => (
            <Link key={p.href} href={p.href} className="k-nav-item" aria-current={p.match(pathname) ? 'page' : undefined} onClick={onNavigate}>
              <Icon name={p.icon} /><span>{p.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Status({ health, failed }) {
  const paused = health?.features?.checks_enabled === false;
  const [tone, text] = failed ? ['is-red', 'Not connected'] : !health ? ['', 'Connecting'] : paused ? ['is-amber', 'Checks paused'] : ['is-ok', 'Protection on'];
  return <Link className={'k-status ' + tone} href="/health" id="health-pill"><i aria-hidden="true" />{text}</Link>;
}

/* Every typed word must appear.  Letters scattered through a sentence are not a match. */
const matches = (value, typed) => (typed.toLowerCase().split(/\s+/).every((word) => value.toLowerCase().includes(word)) ? 1 : 0);

function Palette({ open, setOpen, health }) {
  const router = useRouter();
  const [cases, setCases] = useState([]);
  useEffect(() => { if (open) call('/api/cases?limit=20').then((d) => setCases(d.cases || [])).catch(() => setCases([])); }, [open]);
  const go = (href) => { setOpen(false); router.push(href); };
  async function demo(path, done) {
    setOpen(false);
    try { await call(path, { method: 'POST' }); toast.success(done); window.dispatchEvent(new CustomEvent('kavach:data')); }
    catch (e) { toast.error(e.message); }
  }
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="k-overlay" />
        <Dialog.Content className="k-palette" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Search pages, cases and actions</Dialog.Title>
          <Command label="Search pages, cases and actions" filter={matches}>
            <div className="k-palette-head"><Icon name="search" /><Command.Input placeholder="Search pages, cases and actions" /></div>
            <Command.List>
              <Command.Empty>Nothing matches. Try a payee name or a page.</Command.Empty>
              {SURFACES.map((s) => (
                <Command.Group key={s.id} heading={s.fullLabel}>
                  {s.pages.map((p) => <Command.Item key={p.href} value={p.label + ' ' + p.subtitle} onSelect={() => go(p.href)}><Icon name={p.icon} /><span>{p.label}</span><em>{p.subtitle}</em></Command.Item>)}
                </Command.Group>
              ))}
              {cases.length > 0 && (
                <Command.Group heading="Cases">
                  {cases.map((c) => <Command.Item key={c.case_id} value={'case ' + c.payee_name + ' ' + c.case_id} onSelect={() => go('/cases?case=' + encodeURIComponent(c.case_id))}><Icon name="doc" /><span>{c.payee_name}</span><em>₹{Number(c.amount || 0).toLocaleString('en-IN')}, {String(c.status).replaceAll('_', ' ')}</em></Command.Item>)}
                </Command.Group>
              )}
              {!health?.features?.auth_required && (
                <Command.Group heading="Demo data">
                  <Command.Item value="load sample cases seed" onSelect={() => demo('/api/demo/seed', 'Sample cases loaded.')}><Icon name="spark" /><span>Load sample cases</span><em>Replaces the current demo cases</em></Command.Item>
                  <Command.Item value="clear demo data reset" onSelect={() => demo('/api/demo/reset', 'Demo data cleared.')}><Icon name="refresh" /><span>Clear demo data</span><em>Removes every case and audit event</em></Command.Item>
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default function Shell({ children }) {
  const pathname = usePathname() || '/';
  const { data: health, failed } = useHealth();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  const landing = pathname === '/';
  useEffect(() => {
    const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      {!landing && <aside className="k-side"><Brand /><NavList pathname={pathname} /><p className="k-side-note">Simulated data. No real money moves.</p></aside>}
      <div className={landing ? undefined : 'k-main'}>
        {!landing && (
          <header className="k-bar">
            <Dialog.Root open={menu} onOpenChange={setMenu}>
              <Dialog.Trigger className="k-icon-btn k-menu" aria-label="Open menu"><Icon name="menu" /></Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="k-overlay" />
                <Dialog.Content className="k-drawer" aria-describedby={undefined}>
                  <Dialog.Title className="sr-only">Menu</Dialog.Title>
                  <div className="k-drawer-head"><Brand /><Dialog.Close className="k-icon-btn" aria-label="Close menu"><Icon name="x" /></Dialog.Close></div>
                  <NavList pathname={pathname} onNavigate={() => setMenu(false)} />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <span className="k-bar-title">{findCurrentPage(pathname).label}</span>
            <button type="button" className="k-search" onClick={() => setPalette(true)} aria-label="Search"><Icon name="search" /><span>Search</span><kbd>Ctrl K</kbd></button>
            <Status health={health} failed={failed} />
          </header>
        )}
        <div id="content" tabIndex={-1}>{children}</div>
      </div>
      <Palette open={palette} setOpen={setPalette} health={health} />
      <Toaster position="bottom-center" toastOptions={{ className: 'k-toast' }} />
    </>
  );
}
