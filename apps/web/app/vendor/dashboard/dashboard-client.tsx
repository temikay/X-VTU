'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from '../_components/vendor-shell';
import Icon from '../_components/icons';
import { naira, readError, timeAgo, toneOf } from '../_components/vtu-utils';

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

export default function VendorDashboard() {
  const router = useRouter();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const dash = await fetch('/api/vendor/dashboard', { cache: 'no-store' });
      if (dash.status === 401) return router.replace('/vendor/login');
      if (!dash.ok) throw new Error(await readError(dash));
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
    <VendorShell title="Overview">
      <section className="xv-hero">
        <small>Wallet balance</small>
        <div className="amt">
          {data ? naira((data.wallet?.availableBalanceKobo ?? 0) / 100) : <span className="xv-skel" style={{ height: 38, width: 190, opacity: 0.35 }} />}
        </div>
        <div className="xv-hero-actions">
          <Link href="/vendor/fund" className="xv-btn white"><Icon name="fund" size={19} /> Fund wallet</Link>
          <Link href="/vendor/wallet" className="xv-btn ghost">View activity</Link>
        </div>
      </section>

      {error && (
        <div className="xv-alert failed">
          <span>{error}</span> <button onClick={load}>Try again</button>
        </div>
      )}

      {pending > 0 && (
        <div className="xv-alert pending">
          <Icon name="clock" size={20} />
          <span>
            {pending} transaction{pending > 1 ? 's are' : ' is'} awaiting confirmation. <Link href="/vendor/transactions">Check status</Link>
          </span>
        </div>
      )}

      <div className="xv-actions">
        <Link href="/vendor/airtime" className="xv-action"><span className="ico blue"><Icon name="airtime" /></span>Airtime</Link>
        <Link href="/vendor/data" className="xv-action"><span className="ico green"><Icon name="data" /></span>Data</Link>
        <Link href="/vendor/fund" className="xv-action"><span className="ico amber"><Icon name="fund" /></span>Fund</Link>
        <Link href="/vendor/transactions" className="xv-action"><span className="ico violet"><Icon name="history" /></span>History</Link>
      </div>

      <div className="xv-stats">
        <div className="xv-stat"><span>Transactions</span><strong>{data ? total.toLocaleString('en-NG') : '…'}</strong></div>
        <div className="xv-stat"><span>Successful</span><strong>{data ? successful.toLocaleString('en-NG') : '…'}</strong></div>
        <div className="xv-stat"><span>Total sales</span><strong>{data ? naira(sales / 100).replace('.00', '') : '…'}</strong></div>
      </div>

      <div className="xv-section">
        <h2>Recent activity</h2>
        <Link href="/vendor/transactions">View all</Link>
      </div>

      <section className="xv-panel">
        {!data && !error && [0, 1, 2].map((i) => (
          <div className="xv-row" key={i}>
            <span className="xv-skel" style={{ width: 44, height: 44, borderRadius: 22 }} />
            <div style={{ flex: 1 }}>
              <span className="xv-skel" style={{ height: 13, width: '55%', marginBottom: 8 }} />
              <span className="xv-skel" style={{ height: 11, width: '35%' }} />
            </div>
          </div>
        ))}
        {data && recent.length === 0 && <div className="xv-empty">No transactions yet. Buy airtime or data to get started.</div>}
        {recent.map((t) => {
          const tone = toneOf(t.status);
          return (
            <div className="xv-row" key={t.id}>
              <span className={`xv-row-ico ${tone}`}>
                <Icon name={t.serviceType === 'data' ? 'data' : 'airtime'} size={20} />
              </span>
              <div className="xv-row-main">
                <strong>{t.serviceType}</strong>
                <span>{t.recipient} · {timeAgo(t.createdAt)}</span>
              </div>
              <div className="xv-row-end">
                <strong>{naira(t.sellingPriceKobo / 100)}</strong>
                <span className={`xv-pill ${tone}`}>{t.status.replace(/_/g, ' ')}</span>
              </div>
            </div>
          );
        })}
      </section>
    </VendorShell>
  );
}