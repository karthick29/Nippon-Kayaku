'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { TooltipProvider } from '@/components/vbds';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Topbar, type RecentChanges, type TopbarUser } from './Topbar';

/* ════════════════════════════════════════════════════════════════════
   Application shell.

   Owns the three pieces of chrome state that must be shared: sidebar
   collapse, mobile drawer, and the ⌘K palette. Everything else is a
   server component underneath `children`.
   ════════════════════════════════════════════════════════════════════ */

const COLLAPSE_KEY = 'astra.sidebar-collapsed';

export function AppShell({
  user,
  counts,
  recentChanges,
  children,
}: {
  user: TopbarUser;
  counts: { products: number; companies: number };
  recentChanges: RecentChanges;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = usePathname();
  const navToggleRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  // Set when the drawer closes by Escape or the scrim, so focus returns to the menu button.
  // Route changes leave it false: Next moves focus to the new page itself.
  const returnFocusRef = useRef(false);

  const closeMobileNav = useCallback(() => {
    returnFocusRef.current = true;
    setMobileOpen(false);
  }, []);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === 'true');
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem(COLLAPSE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // ⌘K / Ctrl+K anywhere, and "/" when not already typing.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // The structure editor is a modal workspace with its own shortcuts (⌘K and "/" included);
      // typing "/" there must not pop the command palette over an unsaved drawing.
      if ((event.target as HTMLElement | null)?.closest?.('.astra-sketcher')) return;

      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        const typing =
          target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable;
        if (!typing) {
          event.preventDefault();
          setPaletteOpen(true);
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setMobileOpen(false), [pathname]);

  // While the drawer is open it behaves as a modal: Escape closes it, and Tab cycles between its
  // links and the scrim (the page behind is inert). A Radix layer such as the palette that has
  // already handled a key calls preventDefault, so the key is not handled twice.
  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        closeMobileNav();
        return;
      }
      if (event.key !== 'Tab') return;
      const stops = [...(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
      const scrim = document.querySelector<HTMLElement>('.astra-shell__scrim');
      if (scrim) stops.push(scrim);
      if (stops.length === 0) return;
      const active = document.activeElement as HTMLElement | null;
      const inside = active !== null && stops.includes(active);
      const wrapBackward = event.shiftKey && (!inside || active === stops[0]);
      const wrapForward = !event.shiftKey && (!inside || active === stops[stops.length - 1]);
      if (wrapBackward || wrapForward) {
        event.preventDefault();
        (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, closeMobileNav]);

  // Focus moves into the drawer on open and back to the menu button on close.
  useEffect(() => {
    if (mobileOpen) {
      sidebarRef.current?.querySelector<HTMLElement>('.astra-nav-item')?.focus({ preventScroll: true });
    } else if (returnFocusRef.current) {
      returnFocusRef.current = false;
      navToggleRef.current?.focus({ preventScroll: true });
    }
  }, [mobileOpen]);

  // The drawer CSS stops applying above 900px, so an open drawer must not survive a resize.
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 901px)');
    const onChange = () => {
      if (desktop.matches) setMobileOpen(false);
    };
    desktop.addEventListener('change', onChange);
    return () => desktop.removeEventListener('change', onChange);
  }, []);

  return (
    <TooltipProvider>
      <a href="#astra-main" className="astra-skip-link" inert={mobileOpen}>
        Skip to main content
      </a>

      <div className="astra-shell" data-collapsed={collapsed} data-mobile-open={mobileOpen}>
        <Sidebar
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          onNavigate={() => setMobileOpen(false)}
          counts={counts}
          sidebarRef={sidebarRef}
        />

        {mobileOpen && (
          <button
            type="button"
            className="astra-shell__scrim"
            aria-label="Close navigation"
            onClick={closeMobileNav}
          />
        )}

        {/* Inert while the drawer is open, so Tab stays in the drawer and the page behind is not read. */}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }} inert={mobileOpen}>
          <Topbar
            user={user}
            recentChanges={recentChanges}
            mobileNavOpen={mobileOpen}
            navToggleRef={navToggleRef}
            onOpenSearch={() => setPaletteOpen(true)}
            onOpenMobileNav={() => setMobileOpen(true)}
          />
          <main id="astra-main" style={{ flex: 1, minWidth: 0 }}>
            {children}
          </main>
        </div>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </TooltipProvider>
  );
}
