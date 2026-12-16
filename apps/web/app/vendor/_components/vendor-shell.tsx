'use client';

import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './vendor-ui.css';
import './opay-theme.css';
import '../../theme-blue.css';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Icon, { IconName } from './icons';
import { naira } from './vtu-utils';
import { useWalletVisibility } from './use-wallet-visibility';

type NavItem = { label: string; short: string; href: string; icon: IconName; mobile: boolean };

const NAV: NavItem[] = [
  { label: 'Overview', short: 'Home', href: '/vendor/dashboard', icon: 'home', mobile: true },
  { label: 'Buy Airtime', short: 'Airtime', href: '/vendor/airtime', icon: 'airtime', mobile: true },
  { label: 'Buy Data', short: 'Data', href: '/vendor/data', icon: 'data', mobile: true },
  { label: 'Buy Electricity', short: 'Electricity', href: '/vendor/electricity', icon: 'zap', mobile: true },
  { label: 'Cable TV', short: 'Cable TV', href: '/vendor/cable-tv', icon: 'tv', mobile: true },
  { label: 'Transactions', short: 'History', href: '/vendor/transactions', icon: 'history', mobile: true },
  { label: 'My Wallet', short: 'Wallet', href: '/vendor/wallet', icon: 'wallet', mobile: true },
  { label: 'Fund Wallet', short: 'Fund', href: '/vendor/fund', icon: 'fund', mobile: false },
];

export default function VendorShell({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [balance, setBalance] = useState<number | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const { showBalance, toggleBalance } = useWalletVisibility();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);

  const loadBalance = useCallback(() => {
    fetch('/api/vtu/wallets/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((w) => w && setBalance((w.availableBalanceKobo ?? 0) / 100))
      .catch(() => undefined);
  }, []);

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
        if (!p) return;

        const biz = ((p.businessName ?? '') as string).trim();
        const fullName = ((p.user?.fullName ?? '') as string).trim();
        setBusinessName(biz);
        setName(fullName);
      })
      .catch(() => undefined);
    }, [router]);

  // Keep the balance fresh: on every page change, when the tab regains focus, and on demand.
  useEffect(() => {
    loadBalance();
    const onFocus = () => document.visibilityState === 'visible' && loadBalance();
    window.addEventListener('xv:balance', loadBalance);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('xv:balance', loadBalance);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadBalance, pathname]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen) return;

    const handleOutsideClick = (event: PointerEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        !moreMenuRef.current?.contains(target) &&
        !moreTriggerRef.current?.contains(target)
      ) {
        setMoreOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsideClick);

    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick);
    };
  }, [moreOpen]);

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

  function goBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/vendor/dashboard');
  }

  const firstName = name.split(' ')[0] || '';
  const firstInitial = firstName.charAt(0).toUpperCase();
  const displayName = businessName || firstName || 'Vendor';
  const avatarInitial = displayName.charAt(0).toUpperCase();
  const isHome = pathname === '/vendor/dashboard';
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const primaryMobileNav = NAV.filter((item) =>
    ['/vendor/dashboard', '/vendor/airtime', '/vendor/data', '/vendor/wallet'].includes(item.href),
  );

  const moreMobileNav: NavItem[] = [
    { label: 'Buy Electricity', short: 'Electricity', href: '/vendor/electricity', icon: 'zap', mobile: true },
    { label: 'Cable TV', short: 'Cable TV', href: '/vendor/cable-tv', icon: 'tv', mobile: true },
    { label: 'Transactions', short: 'History', href: '/vendor/transactions', icon: 'history', mobile: true },
    { label: 'Fund Wallet', short: 'Fund Wallet', href: '/vendor/fund', icon: 'fund', mobile: false },
  ];

  const moreIsActive = moreMobileNav.some((item) => isActive(item.href));
  const balanceText = balance === null ? '…' : showBalance ? naira(balance) : '••••••';

  return (
    <div className={`xv-app ${isHome ? 'xv-home' : ''}`}>
      <aside className="xv-side">
        <Link href="/vendor/dashboard" className="xv-brand">
          X-VTU<span>.</span>
          <small>VENDOR PORTAL</small>
        </Link>
        <nav className="xv-nav" aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className={isActive(item.href) ? 'active' : ''}>
              <Icon name={item.icon} size={20} />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="xv-side-foot">
          <div className="xv-avatar">{avatarInitial}</div>
          <div style={{ minWidth: 0 }}>
            <strong>{displayName}</strong>
            <span>{balanceText}</span>
          </div>
        </div>
      </aside>

      <main className="xv-main">
        <header className="xv-top">
          {!isHome && (
            <button type="button" className="xv-back" onClick={goBack} aria-label="Go back">
              <Icon name="back" size={24} />
            </button>
          )}

          {isHome ? (
            <div className="xv-greet">
              <span className="xv-avatar-sm">{firstInitial}</span>
              <h1>Hi, {firstName}</h1>
            </div>
          ) : (
            <div className="xv-top-title">
              <h1>{title}</h1>
              <Link href="/vendor/wallet" className="xv-sub" aria-label="Open wallet" style={{ justifyContent: 'center' }}>
                <b>{firstName}</b>
                <i />
                <span>{balanceText}</span>
              </Link>
            </div>
          )}

          <div className="xv-top-actions">
            <button
              type="button"
              className="xv-icon-btn xv-eye-top"
              onClick={toggleBalance}
              aria-label={showBalance ? 'Hide wallet balance' : 'Show wallet balance'}
              title={showBalance ? 'Hide wallet balance' : 'Show wallet balance'}
            >
              <Icon name={showBalance ? 'eye-off' : 'eye'} size={21} />
            </button>
            <button type="button" className="xv-icon-btn" onClick={logout} disabled={loggingOut} aria-label="Sign out" title="Sign out">
              <Icon name="logout" size={21} />
            </button>
          </div>
        </header>
        <div className="xv-content">{children}</div>
      </main>

      <nav className="xv-bottom" aria-label="Primary">
        {primaryMobileNav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`xv-tab ${isActive(item.href) ? 'active' : ''}`}
          >
            <Icon name={item.icon} size={22} />
            {item.short}
          </Link>
        ))}

        <button
          ref={moreTriggerRef}
          type="button"
          className={`xv-tab xv-more-trigger ${moreIsActive || moreOpen ? 'active' : ''}`}
          onClick={() => setMoreOpen((open) => !open)}
          aria-expanded={moreOpen}
          aria-controls="xv-more-menu"
        >
          <Icon name="more" size={22} />
          More
        </button>

        {moreOpen && (
          <div className="xv-more-menu" id="xv-more-menu" ref={moreMenuRef}>
            {moreMobileNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={isActive(item.href) ? 'active' : ''}
              >
                <Icon name={item.icon} size={19} />
                {item.label}
              </Link>
            ))}
          </div>
        )}
      </nav>
    </div>
  );
}