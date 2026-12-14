'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from '../_components/vendor-shell';
import Icon, { IconName } from '../_components/icons';
import InstallBanner from '../../pwa/install-banner';
import { useWalletVisibility } from '../_components/use-wallet-visibility';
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
  statistics?: {
    totalTransactions?: number;
    successfulTransactions?: number;
    totalSalesKobo?: number;
    totalWalletFundingKobo?: number;
  };
  transactionCount?: number;
  successfulTransactions?: number;
  totalSalesKobo?: number;
  totalWalletFundingKobo?: number;
  recentTransactions?: Txn[];
};

type Period =
  | 'all' | 'today' | 'yesterday' | 'last7' | 'last30'
  | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth'
  | 'thisYear' | 'custom';

const SERVICE_ICON: Record<string, IconName> = { airtime: 'airtime', data: 'data', electricity: 'zap', cable_tv: 'tv' };
const SERVICE_LABEL: Record<string, string> = { airtime: 'Airtime', data: 'Data bundle', electricity: 'Electricity', cable_tv: 'Cable TV' };

const OPEN = ['PENDING', 'PROCESSING', 'REQUIRES_RECONCILIATION', 'CANCELLED'];

function lagosDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function getRange(period: Period): { startDate?: string; endDate?: string } {
  const today = lagosDateString();
  const day = new Date(`${today}T00:00:00Z`);
  const weekday = day.getUTCDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const monday = shiftDate(today, mondayOffset);

  switch (period) {
    case 'today':
      return { startDate: today, endDate: today };
    case 'yesterday': {
      const yesterday = shiftDate(today, -1);
      return { startDate: yesterday, endDate: yesterday };
    }
    case 'last7':
      return { startDate: shiftDate(today, -6), endDate: today };
    case 'last30':
      return { startDate: shiftDate(today, -29), endDate: today };
    case 'thisWeek':
      return { startDate: monday, endDate: today };
    case 'lastWeek':
      return { startDate: shiftDate(monday, -7), endDate: shiftDate(monday, -1) };
    case 'thisMonth':
      return { startDate: `${today.slice(0, 7)}-01`, endDate: today };
    case 'lastMonth': {
      const firstThisMonth = `${today.slice(0, 7)}-01`;
      const lastDayPreviousMonth = shiftDate(firstThisMonth, -1);
      return {
        startDate: `${lastDayPreviousMonth.slice(0, 7)}-01`,
        endDate: lastDayPreviousMonth,
      };
    }
    case 'thisYear':
      return { startDate: `${today.slice(0, 4)}-01-01`, endDate: today };
    default:
      return {};
  }
}

export default function VendorDashboard() {
  const router = useRouter();
  const { showBalance, toggleBalance } = useWalletVisibility();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const load = useCallback(async () => {
    if (period === 'custom' && (!customStart || !customEnd)) {
      setData(null);
      setError('');
      return;
    }

    if (period === 'custom' && customStart > customEnd) {
      setData(null);
      setError('The start date cannot be later than the end date.');
      return;
    }

    setError('');

    try {
      const range = period === 'custom'
        ? { startDate: customStart, endDate: customEnd }
        : getRange(period);

      const params = new URLSearchParams();
      if (range.startDate) params.set('startDate', range.startDate);
      if (range.endDate) params.set('endDate', range.endDate);

      const query = params.toString();
      const dash = await fetch(
        `/api/vendor/dashboard${query ? `?${query}` : ''}`,
        { cache: 'no-store' },
      );

      if (dash.status === 401) return router.replace('/vendor/login');
      if (!dash.ok) throw new Error(await readError(dash));

      setData(await dash.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your dashboard.');
    }
  }, [router, period, customStart, customEnd]);

  useEffect(() => {
    load();
  }, [load]);

  const stats = data?.statistics;
  const total = stats?.totalTransactions ?? data?.transactionCount ?? 0;
  const successful = stats?.successfulTransactions ?? data?.successfulTransactions ?? 0;
  const sales = stats?.totalSalesKobo ?? data?.totalSalesKobo ?? 0;
  const funding = stats?.totalWalletFundingKobo ?? data?.totalWalletFundingKobo ?? 0;
  const recent = data?.recentTransactions ?? [];
  const pending = recent.filter((t) => OPEN.includes(t.status)).length;

  return (
    <VendorShell title="Overview">
      <section className="xv-homeband">
        <div className="xv-bal-row">
          <span className="xv-bal-label">
            Available balance
            <button
              type="button"
              className="xv-eye"
              onClick={toggleBalance}
              aria-label={showBalance ? 'Hide wallet balance' : 'Show wallet balance'}
            >
              <Icon name={showBalance ? 'eye' : 'eye-off'} size={17} />
            </button>
          </span>
          <Link href="/vendor/wallet" className="xv-bal-link">
            Wallet history <Icon name="chevron" size={15} />
          </Link>
        </div>
        <div className="xv-bal-amt">
          {data
            ? showBalance ? naira((data.wallet?.availableBalanceKobo ?? 0) / 100) : '••••••'
            : <span className="xv-skel" style={{ height: 34, width: 180, opacity: 0.35 }} />}
        </div>
        <Link href="/vendor/fund" className="xv-addmoney"><Icon name="plus" size={16} /> Add Money</Link>
      </section>

      <section className="xv-sheet">
        <div className="xv-grid">
          <Link href="/vendor/airtime" className="xv-svc"><span className="ico sky"><Icon name="airtime" /></span>Airtime</Link>
          <Link href="/vendor/data" className="xv-svc"><span className="ico orange"><Icon name="data" /></span>Data</Link>
          <Link href="/vendor/electricity" className="xv-svc"><span className="ico gold"><Icon name="zap" /></span>Electricity</Link>
          <Link href="/vendor/cable-tv" className="xv-svc"><span className="ico violet"><Icon name="tv" /></span>Cable TV</Link>
          <Link href="/vendor/fund" className="xv-svc"><span className="ico mint"><Icon name="fund" /></span>Add Money</Link>
          <Link href="/vendor/transactions" className="xv-svc"><span className="ico teal"><Icon name="history" /></span>History</Link>
          <Link href="/vendor/wallet" className="xv-svc"><span className="ico rose"><Icon name="wallet" /></span>Wallet</Link>
          <span className="xv-svc soon" aria-disabled="true"><span className="ico gray"><Icon name="more" /></span>More soon</span>
        </div>
      </section>

      <InstallBanner />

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

      <section className="xv-period-filter">
        <div className="xv-period-heading">
          <strong>Dashboard period</strong>
          <span>Filter your statistics and recent activity</span>
        </div>

        <select
          value={period}
          onChange={(event) => setPeriod(event.target.value as Period)}
          aria-label="Select dashboard period"
        >
          <option value="all">All time</option>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="last7">Last 7 days</option>
          <option value="last30">Last 30 days</option>
          <option value="thisWeek">This week</option>
          <option value="lastWeek">Last week</option>
          <option value="thisMonth">This month</option>
          <option value="lastMonth">Last month</option>
          <option value="thisYear">This year</option>
          <option value="custom">Custom date range</option>
        </select>

        {period === 'custom' && (
          <div className="xv-custom-dates">
            <label>
              <span>From</span>
              <input
                type="date"
                value={customStart}
                max={customEnd || undefined}
                onChange={(event) => setCustomStart(event.target.value)}
              />
            </label>
            <label>
              <span>To</span>
              <input
                type="date"
                value={customEnd}
                min={customStart || undefined}
                onChange={(event) => setCustomEnd(event.target.value)}
              />
            </label>
          </div>
        )}
      </section>

      <div className="xv-stats">
        <div className="xv-stat">
          <span>Transactions</span>
          <strong>{data ? total.toLocaleString('en-NG') : '…'}</strong>
        </div>
        <div className="xv-stat">
          <span>Successful</span>
          <strong>{data ? successful.toLocaleString('en-NG') : '…'}</strong>
        </div>
        <div className="xv-stat">
          <span>Total sales</span>
          <strong>{data ? naira(sales / 100).replace('.00', '') : '…'}</strong>
        </div>
        <div className="xv-stat">
          <span>Total wallet funding</span>
          <strong>{data ? naira(funding / 100).replace('.00', '') : '…'}</strong>
        </div>
      </div>

      <div className="xv-section">
        <h2>Recent transactions</h2>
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

        {data && recent.length === 0 && (
          <div className="xv-empty">
            No transactions found for this period.
          </div>
        )}

        {recent.map((t) => {
          const tone = toneOf(t.status);
          return (
            <div className="xv-row" key={t.id}>
              <span className={`xv-row-ico ${tone}`}>
                <Icon name={SERVICE_ICON[t.serviceType] ?? 'airtime'} size={20} />
              </span>
              <div className="xv-row-main">
                <strong>{SERVICE_LABEL[t.serviceType] ?? t.serviceType}</strong>
                <span>{t.recipient} · {timeAgo(t.createdAt)}</span>
              </div>
              <div className="xv-row-end">
                <strong>{tone === 'failed' ? '' : '-'}{naira(t.sellingPriceKobo / 100)}</strong>
                <span className={`xv-pill ${tone}`}>{t.status.replace(/_/g, ' ')}</span>
              </div>
            </div>
          );
        })}
      </section>
    </VendorShell>
  );
}