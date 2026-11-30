'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

type VendorData = {
  businessName: string;
  fullName: string;
  email: string;
  status?: string;
};

type Transaction = {
  id: string;
  reference: string;
  serviceType: string;
  recipient: string;
  sellingPriceKobo: number;
  status: string;
  createdAt: string;
};

type DashboardData = {
  wallet?: {
    availableBalanceKobo: number;
    availableBalanceNaira: number;
    currency: string;
  } | null;
  transactionCount?: number;
  successfulTransactions?: number;
  totalSalesKobo?: number;
  totalProfitKobo?: number;
  recentTransactions?: Transaction[];
};

const navigation = [
  { label: 'Overview', href: '/vendor/dashboard', icon: '▦' },
  { label: 'Buy Airtime', href: '/vendor/airtime', icon: '▣' },
  { label: 'Buy Data', href: '/vendor/data', icon: '◈' },
  { label: 'Customers', href: '/vendor/customers', icon: '♙' },
  { label: 'Transactions', href: '/vendor/transactions', icon: '⇄' },
  { label: 'My Wallet', href: '/vendor/wallet', icon: '▤' },
  { label: 'Settings', href: '/vendor/settings', icon: '⚙' },
];

function formatMoney(amountKobo?: number) {
  return `₦${((amountKobo ?? 0) / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatStatus(status: string) {
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function VendorDashboard() {
  const router = useRouter();

  const [vendor, setVendor] = useState<VendorData | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      try {
        const [profileResponse, dashboardResponse] = await Promise.all([
          fetch('/api/vendor/me', { cache: 'no-store' }),
          fetch('/api/vendor/dashboard', { cache: 'no-store' }),
        ]);

        if (
          profileResponse.status === 401 ||
          dashboardResponse.status === 401
        ) {
          router.replace('/vendor/login');
          return;
        }

        if (!profileResponse.ok || !dashboardResponse.ok) {
          throw new Error('Unable to load your vendor dashboard. Please try again.');
        }

        const [profileResult, dashboardResult] = await Promise.all([
          profileResponse.json(),
          dashboardResponse.json(),
        ]);

        if (!cancelled) {
          setVendor(profileResult);
          setDashboard(dashboardResult);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Something went wrong.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [router, reloadKey]);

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

  const transactions = dashboard?.recentTransactions ?? [];
  const firstName = vendor?.fullName?.trim().split(/\s+/)[0] || 'Vendor';

  if (loading) {
    return (
      <main className="vendor-loading">
        <div className="vendor-loading-card">
          <div className="vendor-spinner" />
          <p>Loading your X-VTU dashboard...</p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="vendor-loading">
        <section className="vendor-error-card">
          <div className="vendor-error-icon">!</div>
          <h2>Unable to load dashboard</h2>
          <p>{error}</p>
          <button
            className="vendor-primary-button"
            onClick={() => setReloadKey((value) => value + 1)}
          >
            Try again
          </button>
          <button className="vendor-text-button" onClick={logout}>
            Sign out
          </button>
        </section>
      </main>
    );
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
            <Link
              key={item.href}
              href={item.href}
              className={`vendor-nav-link ${
                item.href === '/vendor/dashboard' ? 'active' : ''
              }`}
            >
              <span className="vendor-nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.href === '/vendor/dashboard' && (
                <span className="vendor-nav-indicator" />
              )}
            </Link>
          ))}
        </nav>

        <div className="vendor-sidebar-bottom">
          <div className="vendor-sidebar-account">
            <div className="vendor-avatar">
              {firstName.charAt(0).toUpperCase()}
            </div>
            <div className="vendor-account-details">
              <strong>{vendor?.fullName ?? 'Vendor'}</strong>
              <span>{vendor?.businessName ?? 'My business'}</span>
            </div>
          </div>

          <button
            className="vendor-logout-button"
            onClick={logout}
            disabled={loggingOut}
          >
            <span>↪</span>
            {loggingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </aside>

      <main className="vendor-main">
        <header className="vendor-topbar">
          <div>
            <div className="vendor-breadcrumb">Workspace / Overview</div>
            <h1>Dashboard</h1>
          </div>

          <div className="vendor-topbar-right">
            <div className="vendor-account-status">
              <span />
              Account overview
            </div>
            <div className="vendor-topbar-avatar">
              {firstName.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="vendor-content">
          <section className="vendor-welcome">
            <div>
              <p className="vendor-eyebrow">YOUR BUSINESS AT A GLANCE</p>
              <h2>Welcome back, {firstName}!</h2>
              <p>
                Here's what's happening with {vendor?.businessName ?? 'your business'}.
              </p>
            </div>
            <div className="vendor-welcome-decoration">X</div>
          </section>

          <section className="vendor-section">
            <div className="vendor-section-heading">
              <div>
                <h2>Financial overview</h2>
                <p>A summary of your vendor account.</p>
              </div>
            </div>

            <div className="vendor-stat-grid">
              <article className="vendor-wallet-card">
                <div className="vendor-stat-top">
                  <span>Available wallet balance</span>
                  <span className="vendor-stat-icon">₦</span>
                </div>
                <h3>{formatMoney(dashboard?.wallet?.availableBalanceKobo)}</h3>
                <p>Funds available for transactions</p>
                <Link href="/vendor/wallet" className="vendor-wallet-link">
                  View wallet <span>→</span>
                </Link>
              </article>

              <article className="vendor-stat-card">
                <div className="vendor-stat-top">
                  <span>Total sales</span>
                  <span className="vendor-stat-icon blue">↗</span>
                </div>
                <h3>{formatMoney(dashboard?.totalSalesKobo)}</h3>
                <p>Recorded transaction sales</p>
              </article>

              <article className="vendor-stat-card">
                <div className="vendor-stat-top">
                  <span>Total profit</span>
                  <span className="vendor-stat-icon green">₦</span>
                </div>
                <h3>{formatMoney(dashboard?.totalProfitKobo)}</h3>
                <p>Recorded transaction profit</p>
              </article>
            </div>
          </section>

          <section className="vendor-section">
            <div className="vendor-section-heading">
              <div>
                <h2>Transaction activity</h2>
                <p>Your transaction performance at a glance.</p>
              </div>
            </div>

            <div className="vendor-activity-grid">
              <article className="vendor-activity-card">
                <span className="vendor-activity-icon">⇄</span>
                <div>
                  <p>Total transactions</p>
                  <h3>{(dashboard?.transactionCount ?? 0).toLocaleString('en-NG')}</h3>
                </div>
              </article>

              <article className="vendor-activity-card">
                <span className="vendor-activity-icon success">✓</span>
                <div>
                  <p>Successful transactions</p>
                  <h3>{(dashboard?.successfulTransactions ?? 0).toLocaleString('en-NG')}</h3>
                </div>
              </article>
            </div>
          </section>

          <section className="vendor-section vendor-transactions-section">
            <div className="vendor-section-heading">
              <div>
                <h2>Recent transactions</h2>
                <p>Your latest vending activity.</p>
              </div>
              <Link href="/vendor/transactions" className="vendor-view-all">
                View all transactions →
              </Link>
            </div>

            {transactions.length === 0 ? (
              <div className="vendor-empty-state">
                <div className="vendor-empty-icon">⇄</div>
                <h3>No transactions yet</h3>
                <p>
                  Your recent airtime and data transactions will appear here.
                </p>
                <div className="vendor-empty-actions">
                  <Link href="/vendor/airtime" className="vendor-primary-button">
                    Buy airtime
                  </Link>
                  <Link href="/vendor/data" className="vendor-secondary-button">
                    Buy data
                  </Link>
                </div>
              </div>
            ) : (
              <div className="vendor-table-wrapper">
                <table className="vendor-table">
                  <thead>
                    <tr>
                      <th>Transaction</th>
                      <th>Recipient</th>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((transaction) => {
                      const status = transaction.status
                        .toLowerCase()
                        .replace(/_/g, '-');

                      return (
                        <tr key={transaction.id}>
                          <td>
                            <strong>{transaction.serviceType}</strong>
                            <span className="vendor-reference">
                              {transaction.reference}
                            </span>
                          </td>
                          <td>{transaction.recipient}</td>
                          <td>{formatDate(transaction.createdAt)}</td>
                          <td className="vendor-amount">
                            {formatMoney(transaction.sellingPriceKobo)}
                          </td>
                          <td>
                            <span className={`vendor-status vendor-status-${status}`}>
                              {formatStatus(transaction.status)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="vendor-quick-actions">
            <div>
              <h2>Quick actions</h2>
              <p>Get started with your vending activities.</p>
            </div>
            <div className="vendor-action-links">
              <Link href="/vendor/airtime" className="vendor-primary-button">
                + Buy airtime
              </Link>
              <Link href="/vendor/data" className="vendor-secondary-button">
                Buy data
              </Link>
            </div>
          </section>

          <footer className="vendor-footer">
            <span>© {new Date().getFullYear()} X-VTU. All rights reserved.</span>
            <span>Your Business. Your Customers. Your Network.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}