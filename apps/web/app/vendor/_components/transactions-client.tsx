'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import { Purchase, describeStatus, naira, readError } from './vtu-utils';

type ListResponse = { data: Purchase[]; pagination: { page: number; totalPages: number; total: number } };
const STATUS_FILTERS = ['', 'PROCESSING', 'REQUIRES_RECONCILIATION', 'SUCCESSFUL', 'FAILED', 'REFUNDED'];

export default function TransactionsClient() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [list, setList] = useState<ListResponse | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const q = new URLSearchParams({
        page: String(page),
        limit: '20',
        ...(status ? { status } : {}),
        ...(type ? { serviceType: type } : {}),
      });
      const r = await fetch(`/api/vtu/purchases?${q}`, { cache: 'no-store' });
      if (r.status === 401) return router.replace('/vendor/login');
      if (!r.ok) throw new Error(await readError(r));
      setList(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load transactions.');
    }
  }, [page, status, type, router]);

  useEffect(() => {
    load();
  }, [load]);

  async function check(reference: string) {
    setChecking(reference);
    try {
      await fetch(`/api/vtu/purchases/${reference}/verify`, { method: 'POST' });
      await load();
    } finally {
      setChecking('');
    }
  }

  function clearFilters() {
    setPage(1);
    setStatus('');
    setType('');
  }

  return (
    <VendorShell title="Transactions">
      <section className="vtu-card vtu-wide">
        <div className="vtu-filters">
          <label>
            <span>Type</span>
            <select value={type} onChange={(e) => { setPage(1); setType(e.target.value); }}>
              <option value="">All types</option>
              <option value="airtime">Airtime</option>
              <option value="data">Data</option>
            </select>
          </label>
          <label>
            <span>Status</span>
            <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
              {STATUS_FILTERS.map((f) => (
                <option key={f} value={f}>{f ? f.replace(/_/g, ' ') : 'All statuses'}</option>
              ))}
            </select>
          </label>
          <div className="vtu-filter-actions">
            {(status || type) && <button className="vendor-text-button" onClick={clearFilters}>Clear filters</button>}
            <button className="vendor-secondary-button" onClick={load}>Refresh</button>
          </div>
        </div>

        {error && <div className="vtu-alert failed">{error}</div>}
        {!list && !error && <p>Loading…</p>}
        {list && list.data.length === 0 && <p>No transactions match these filters.</p>}

        {list && list.data.length > 0 && (
          <div className="vendor-table-wrapper">
            <table className="vendor-table vtu-table-full">
              <thead>
                <tr><th>Transaction</th><th>Recipient</th><th>Date</th><th>Amount</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {list.data.map((t) => {
                  const tone = describeStatus(t).tone;
                  return (
                    <tr key={t.reference}>
                      <td>
                        <strong>{t.serviceType} {t.network ? `· ${t.network}` : ''}</strong>
                        <span className="vendor-reference">{t.reference}</span>
                      </td>
                      <td>{t.recipient}</td>
                      <td>{new Date(t.createdAt).toLocaleString('en-NG')}</td>
                      <td className="vendor-amount">{naira(t.amountNaira)}</td>
                      <td><span className={`vtu-badge ${tone}`}>{t.status.replace(/_/g, ' ')}</span></td>
                      <td>
                        {!t.final && (
                          <button className="vendor-text-button" disabled={checking === t.reference} onClick={() => check(t.reference)}>
                            {checking === t.reference ? 'Checking…' : 'Check status'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {list && list.pagination.totalPages > 1 && (
          <div className="vtu-actions">
            <button className="vendor-secondary-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {list.pagination.page} of {list.pagination.totalPages}</span>
            <button className="vendor-secondary-button" disabled={page >= list.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </section>
    </VendorShell>
  );
}