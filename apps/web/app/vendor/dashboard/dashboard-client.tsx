'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from '../_components/vendor-shell';
import { naira, readError } from '../_components/vtu-utils';

type Txn = {
  id: string;
  reference: string;
  serviceType: string;
  recipient: string;
  sellingPriceKobo: number;
  status: string;
  createdAt: string;
};

type Dashboard = {
  wallet?: { availableBalanceKobo: number } | null;
  // The API nests the counters under `statistics`; older shapes had them at the top level.
  statistics?: { totalTransactions?: number; successfulTransactions?: number; totalSalesKobo?: number };
  transactionCount?: number;
  successfulTransactions?: number;
  totalSalesKobo?: number;
  recentTransactions?: Txn[];
};

const OPEN = ['PENDING', 'PROCESSING', 'REQUIRES_RECONCILIATION', 'CANCELLED'];
const toneOf = (status: string) =>
  status === 'SUCCESSFUL' ? 'success' : status === 'FAILED' || status === 'REFUNDED' ? 'failed' : 'pending';

export default function VendorDashboard() {
  const router = useRouter();
  const [firstName, setFirstName] = useState('');
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [me, dash] = await Promise.all([
        fetch('/api/vendor/me', { cache: 'no-store' }),
        fetch('/api/vendor/dashboard', { cache: 'no-store' }),
      ]);
      if (me.status === 401 || dash.status === 401) return router.replace('/vendor/login');
      if (!dash.ok) throw new Error(await readError(dash));
      if (me.ok) setFirstName(((await me.json()).fullName ?? '').trim().split(/\s+/)[0] ?? '');
      setData(await dash.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your dashboard.');
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const stats = data?.statistics;
  const total = stats?.totalTransactions ?? data?.transactionCount ?? 0;
  const successful = stats?.successfulTransactions ?? data?.successfulTransactions ?? 0;
  const sales = stats?.totalSalesKobo ?? data?.totalSalesKobo ?? 0;
  const recent = data?.recentTransactions ?? [];
  const pending = recent.filter((t) => OPEN.includes(t.status)).length;

  return (
    <VendorShell title="Dashboard">
      <section>
        <h2>Welcome back{firstName ? `, ${firstName}` : ''}!</h2>
        <p className="muted">Here is what is happening with your account.</p>
      </section>

      {error && (
        <div className="vtu-alert failed">
          {error} <button className="vendor-text-button" onClick={load}>Try again</button>
        </div>
      )}

      {pending > 0 && (
        <div className="vtu-alert pending">
          You have {pending} transaction{pending > 1 ? 's' : ''} awaiting confirmation.{' '}
          <Link href="/vendor/transactions" className="vtu-link">Check status →</Link>
        </div>
      )}

      <div className="vtu-stat-grid">
        <div className="vtu-stat wallet">
          <span>Wallet balance</span>
          <strong>{data ? naira((data.wallet?.availableBalanceKobo ?? 0) / 100) : '…'}</strong>
        </div>
        <div className="vtu-stat">
          <span>Total transactions</span>
          <strong>{data ? total.toLocaleString('en-NG') : '…'}</strong>
        </div>
        <div className="vtu-stat">
          <span>Successful</span>
          <strong>{data ? successful.toLocaleString('en-NG') : '…'}</strong>
        </div>
        <div className="vtu-stat">
          <span>Total sales</span>
          <strong>{data ? naira(sales / 100) : '…'}</strong>
        </div>
      </div>

      <div className="vtu-btn-row">
        <Link href="/vendor/airtime" className="vendor-primary-button">+ Buy airtime</Link>
        <Link href="/vendor/data" className="vendor-secondary-button">Buy data</Link>
        <Link href="/vendor/wallet" className="vendor-secondary-button">My wallet</Link>
      </div>

      <div className="vtu-section-head">
        <h2>Recent transactions</h2>
        <Link href="/vendor/transactions" className="vtu-link">View all →</Link>
      </div>

      <section className="vtu-card vtu-wide">
        {data && recent.length === 0 && <p>No transactions yet. Buy airtime or data to get started.</p>}
        {recent.length > 0 && (
          <div className="vendor-table-wrapper">
            <table className="vendor-table">
              <thead>
                <tr><th>Transaction</th><th>Recipient</th><th>Date</th><th>Amount</th><th>Status</th></tr>
              </thead>
              <tbody>
                {recent.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.serviceType}</strong>
                      <span className="vendor-reference">{t.reference}</span>
                    </td>
                    <td>{t.recipient}</td>
                    <td>{new Date(t.createdAt).toLocaleString('en-NG')}</td>
                    <td className="vendor-amount">{naira(t.sellingPriceKobo / 100)}</td>
                    <td><span className={`vtu-badge ${toneOf(t.status)}`}>{t.status.replace(/_/g, ' ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </VendorShell>
  );
}