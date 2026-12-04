'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import { naira, readError } from './vtu-utils';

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

export default function WalletClient() {
  const router = useRouter();
  const [balance, setBalance] = useState<number | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [page, setPage] = useState(1);
  const [direction, setDirection] = useState('');
  const [product, setProduct] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('date');
  const [order, setOrder] = useState<Order>('desc');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const q = new URLSearchParams({
        page: String(page),
        limit: '20',
        sortBy,
        order,
        ...(direction ? { direction } : {}),
        ...(product ? { serviceType: product } : {}),
      });
      const [b, h] = await Promise.all([
        fetch('/api/vtu/wallets/me', { cache: 'no-store' }),
        fetch(`/api/vtu/wallets/history?${q}`, { cache: 'no-store' }),
      ]);
      if (b.status === 401 || h.status === 401) return router.replace('/vendor/login');
      if (!b.ok) throw new Error(await readError(b));
      if (!h.ok) throw new Error(await readError(h));
      setBalance((await b.json()).availableBalance ?? 0);
      setHistory(await h.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your wallet.');
    }
  }, [page, direction, product, sortBy, order, router]);

  useEffect(() => {
    load();
  }, [load]);

  // Clicking a column header sorts by it; clicking it again flips the direction.
  function sortColumn(column: SortBy) {
    setPage(1);
    if (column === sortBy) {
      setOrder(order === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(column);
      setOrder('desc');
    }
  }

  const arrow = (column: SortBy) => (sortBy === column ? (order === 'asc' ? ' ▲' : ' ▼') : '');
  const filtered = direction !== '' || product !== '';

  function clearAll() {
    setPage(1);
    setDirection('');
    setProduct('');
    setSortBy('date');
    setOrder('desc');
  }

  return (
    <VendorShell title="My Wallet">
      <div className="vtu-stat-grid">
        <div className="vtu-stat wallet">
          <span>Available balance</span>
          <strong>{balance === null ? '…' : naira(balance)}</strong>
        </div>
      </div>

      {error && <div className="vtu-alert failed">{error}</div>}

      <div className="vtu-section-head">
        <h2>Wallet activity</h2>
        <button className="vendor-secondary-button" onClick={load}>Refresh</button>
      </div>

      <section className="vtu-card vtu-wide">
        <div className="vtu-filters">
          <label>
            <span>Type</span>
            <select value={direction} onChange={(e) => { setPage(1); setDirection(e.target.value); }}>
              <option value="">Money in &amp; out</option>
              <option value="CREDIT">Money in</option>
              <option value="DEBIT">Money out</option>
            </select>
          </label>
          <label>
            <span>Product</span>
            <select value={product} onChange={(e) => { setPage(1); setProduct(e.target.value); }}>
              <option value="">All products</option>
              <option value="airtime">Airtime</option>
              <option value="data">Data</option>
            </select>
          </label>
          <label>
            <span>Sort by</span>
            <select value={sortBy} onChange={(e) => { setPage(1); setSortBy(e.target.value as SortBy); }}>
              <option value="date">Date</option>
              <option value="amount">Amount</option>
              <option value="type">Type (in / out)</option>
            </select>
          </label>
          <label>
            <span>Order</span>
            <select value={order} onChange={(e) => { setPage(1); setOrder(e.target.value as Order); }}>
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>
          <div className="vtu-filter-actions">
            {(filtered || sortBy !== 'date' || order !== 'desc') && (
              <button className="vendor-text-button" onClick={clearAll}>Reset</button>
            )}
          </div>
        </div>

        {history && history.data.length === 0 && <p>No wallet activity matches these filters.</p>}
        {history && history.data.length > 0 && (
          <div className="vendor-table-wrapper">
            <table className="vendor-table vtu-table-full">
              <thead>
                <tr>
                  <th>Description</th>
                  <th><button className="vtu-sort" onClick={() => sortColumn('date')}>Date{arrow('date')}</button></th>
                  <th><button className="vtu-sort" onClick={() => sortColumn('type')}>Type{arrow('type')}</button></th>
                  <th><button className="vtu-sort" onClick={() => sortColumn('amount')}>Amount{arrow('amount')}</button></th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <strong>{e.description}</strong>
                      <span className="vendor-reference">{e.reference}</span>
                    </td>
                    <td>{new Date(e.createdAt).toLocaleString('en-NG')}</td>
                    <td>
                      <span className={`vtu-badge ${e.direction === 'CREDIT' ? 'success' : 'pending'}`}>
                        {e.direction === 'CREDIT' ? 'Money in' : 'Money out'}
                      </span>
                    </td>
                    <td className="vendor-amount">
                      {e.direction === 'CREDIT' ? '+' : '−'}{naira(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {history && history.pagination.totalPages > 1 && (
          <div className="vtu-actions">
            <button className="vendor-secondary-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {history.pagination.page} of {history.pagination.totalPages}</span>
            <button className="vendor-secondary-button" disabled={page >= history.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </section>
    </VendorShell>
  );
}