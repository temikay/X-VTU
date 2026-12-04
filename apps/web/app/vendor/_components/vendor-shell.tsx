'use client';

import { ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

const navigation = [
  { label: 'Overview', href: '/vendor/dashboard', icon: '▦' },
  { label: 'Buy Airtime', href: '/vendor/airtime', icon: '▣' },
  { label: 'Buy Data', href: '/vendor/data', icon: '◈' },
  { label: 'Transactions', href: '/vendor/transactions', icon: '⇄' },
  { label: 'My Wallet', href: '/vendor/wallet', icon: '▤' },
];

export default function VendorShell({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [name, setName] = useState('Vendor');
  const [email, setEmail] = useState('');
  const [business, setBusiness] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/vendor/me', { cache: 'no-store' })
      .then((r) => {
        if (r.status === 401) {
          router.replace('/vendor/login');
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((p) => {
        if (p) {
          setName(p.fullName ?? 'Vendor');
          setEmail(p.email ?? '');
          setBusiness(p.businessName ?? '');
        }
      })
      .catch(() => undefined);
  }, [router]);

  // Close the avatar menu on outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/vendor/logout', { method: 'POST' });
    } finally {
      router.replace('/vendor/login');
      router.refresh();
    }
  }

  return (
    <div className="vendor-layout">
      <aside className="vendor-sidebar">
        <Link href="/vendor/dashboard" className="vendor-brand">
          X-VTU<span>.</span>
          <small>VENDOR PORTAL</small>
        </Link>
        <div className="vendor-nav-heading">WORKSPACE</div>
        <nav className="vendor-navigation">
          {navigation.map((item) => (
            <Link key={item.href} href={item.href} className={`vendor-nav-link ${pathname === item.href ? 'active' : ''}`}>
              <span className="vendor-nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="vendor-sidebar-bottom">
          <div className="vendor-sidebar-account">
            <div className="vendor-avatar">{name.charAt(0).toUpperCase()}</div>
            <div className="vendor-account-details">
              <strong>{name}</strong>
              <span>{business}</span>
            </div>
          </div>
        </div>
      </aside>

      <main className="vendor-main">
        <header className="vendor-topbar">
          <div>
            <div className="vendor-breadcrumb">Workspace / {title}</div>
            <h1>{title}</h1>
          </div>

          <div className="vtu-menu" ref={menuRef}>
            <button
              type="button"
              className="vtu-avatar-button"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {name.charAt(0).toUpperCase()}
            </button>
            {menuOpen && (
              <div className="vtu-menu-panel" role="menu">
                <div className="vtu-menu-user">
                  <strong>{name}</strong>
                  <span>{email || business}</span>
                </div>
                <button type="button" role="menuitem" className="vtu-menu-item" onClick={logout} disabled={loggingOut}>
                  {loggingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            )}
          </div>
        </header>
        <div className="vendor-content">{children}</div>
      </main>
    </div>
  );
}