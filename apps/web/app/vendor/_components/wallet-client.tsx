'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import Icon from './icons';
import { useWalletVisibility } from './use-wallet-visibility';
import { naira, readError, timeAgo } from './vtu-utils';

type Entry = {
  id: string;
  reference: string;
  description: string;
  direction: 'DEBIT' | 'CREDIT';
  amount: number;
  createdAt: string;
};
type History = { data: Entry[]; pagination: { page: number; totalPages: number; total: number } };
type SortBy = 'date' | 'amount' | 'type';
type Order = 'asc' | 'desc';

const DIRECTIONS = [
  { value: '', label: 'All' },
  { value: 'CREDIT', label: 'Money in' },
  { value: 'DEBIT', label: 'Money out' },
];

export default function WalletClient() {
  const router = useRouter();  const { showBalance } = useWalletVisibility();  const [balance, setBalance] = useState<number | null>(null);
  const [items, setItems] = useState<Entry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [direction, setDirection] = useState('');
  const [product, setProduct] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('date');
  const [order, setOrder] = useState<Order>('desc');
  const [showFilters, setShowFilters] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const loadBalance = useCallback(() => {
    fetch('/api/vtu/wallets/me', { cache: 'no-store' })
      .then((r) => {
        if (r.status === 401) router.replace('/vendor/login');
        return r.ok ? r.json() : null;
      })
      .then((w) => w && setBalance(w.availableBalance ?? 0))
      .catch(() => undefined);
  }, [router]);

  const fetchPage = useCallback(
    async (p: number, replace: boolean) => {
      const id = ++latest.current;
      setLoading(true);
      setError('');
      try {
        const q = new URLSearchParams({
          page: String(p),
          limit: '15',
          sortBy,
          order,
          ...(direction ? { direction } : {}),
          ...(product ? { serviceType: product } : {}),
        });
        const r = await fetch(`/api/vtu/wallets/history?${q}`, { cache: 'no-store' });
        if (r.status === 401) return router.replace('/vendor/login');
        if (!r.ok) throw new Error(await readError(r));
        const data: History = await r.json();
        if (id !== latest.current) return;
        setItems((prev) => (replace ? data.data : [...prev, ...data.data]));
        setPage(data.pagination.page);
        setTotalPages(data.pagination.totalPages);
        setTotal(data.pagination.total);
      } catch (e) {
        if (id === latest.current) setError(e instanceof Error ? e.message : 'Unable to load your wallet.');
      } finally {
        if (id === latest.current) setLoading(false);
      }
    },
    [direction, product, sortBy, order, router],
  );

  useEffect(() => {
    loadBalance();
  }, [loadBalance]);

  useEffect(() => {
    fetchPage(1, true);
  }, [fetchPage]);

  const customised = product !== '' || sortBy !== 'date' || order !== 'desc';

  function resetAll() {
    setDirection('');
    setProduct('');
    setSortBy('date');
    setOrder('desc');
  }

  return (
    <VendorShell title="My Wallet">
      <section className="xv-hero compact">
        <small>Available balance</small>
        <div className="amt">{balance === null ? <span className="xv-skel" style={{ height: 34, width: 170, opacity: 0.35 }} /> : showBalance ? naira(balance) : '••••••'}</div>
        <div className="xv-hero-actions">
          <Link href="/vendor/fund" className="xv-btn white"><Icon name="fund" size={19} /> Fund wallet</Link>
        </div>
      </section>

      <div className="xv-section"><h2>Activity</h2>
        <button className="xv-linkbtn" onClick={() => setShowFilters((v) => !v)}>
          {showFilters ? 'Hide filters' : customised ? 'Filters & sort â€¢' : 'Filters & sort'}
        </button>
      </div>

      <div className="xv-seg" role="tablist" aria-label="Type">
        {DIRECTIONS.map((d) => (
          <button key={d.value} className={direction === d.value ? 'on' : ''} onClick={() => setDirection(d.value)}>{d.label}</button>
        ))}
      </div>

      {showFilters && (
        <div className="xv-filterbox" style={{ marginTop: 12 }}>
          <label><span>Product</span>
            <select className="xv-select" value={product} onChange={(e) => setProduct(e.target.value)}>
              <option value="">All products</option>
              <option value="airtime">Airtime</option>
              <option value="data">Data</option>
            </select>
          </label>
          <label><span>Sort by</span>
            <select className="xv-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
              <option value="date">Date</option>
              <option value="amount">Amount</option>
              <option value="type">Type (in / out)</option>
            </select>
          </label>
          <label><span>Order</span>
            <select className="xv-select" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button className="xv-btn soft block" style={{ minHeight: 44 }} onClick={resetAll}>Reset</button>
          </div>
        </div>
      )}

      {error && <div className="xv-alert failed">{error}</div>}

      <section className="xv-panel" style={{ marginTop: 12 }}>
        {loading && items.length === 0 && [0, 1, 2, 3].map((i) => (
          <div className="xv-row" key={i}>
            <span className="xv-skel" style={{ width: 44, height: 44, borderRadius: 22 }} />
            <div style={{ flex: 1 }}>
              <span className="xv-skel" style={{ height: 13, width: '55%', marginBottom: 8 }} />
              <span className="xv-skel" style={{ height: 11, width: '30%' }} />
            </div>
          </div>
        ))}
        {!loading && items.length === 0 && !error && <div className="xv-empty">No wallet activity matches these filters.</div>}

        {items.map((e) => {
          const credit = e.direction === 'CREDIT';
          return (
            <div className="xv-row" key={e.id}>
              <span className={`xv-row-ico ${credit ? 'success' : 'neutral'}`}>
                <Icon name={credit ? 'in' : 'out'} size={20} />
              </span>
              <div className="xv-row-main">
                <strong style={{ textTransform: 'none' }}>{e.description}</strong>
                <span>{credit ? 'Money in' : 'Money out'} Â· {timeAgo(e.createdAt)}</span>
              </div>
              <div className="xv-row-end">
                <strong style={{ color: credit ? '#047857' : undefined }}>{credit ? '+' : 'âˆ’'}{naira(e.amount)}</strong>
              </div>
            </div>
          );
        })}
      </section>

      {items.length > 0 && (
        <>
          {page < totalPages && (
            <button className="xv-btn soft xv-more" disabled={loading} onClick={() => fetchPage(page + 1, false)}>
              {loading ? 'Loadingâ€¦' : 'Load more'}
            </button>
          )}
          <p className="xv-note">Showing {items.length} of {total}</p>
        </>
      )}
    </VendorShell>
  );
}
