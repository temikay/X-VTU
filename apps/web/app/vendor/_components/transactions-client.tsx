'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import Icon from './icons';
import { Purchase, naira, readError, timeAgo, toneOf } from './vtu-utils';

type ListResponse = { data: Purchase[]; pagination: { page: number; totalPages: number; total: number } };

const TYPES = [
  { value: '', label: 'All' },
  { value: 'airtime', label: 'Airtime' },
  { value: 'data', label: 'Data' },
];
const NET_LABEL: Record<string, string> = { MTN: 'MTN', GLO: 'Glo', AIRTEL: 'Airtel', T2MOBILE: 'T2mobile' };
const STATUSES = ['', 'PROCESSING', 'REQUIRES_RECONCILIATION', 'SUCCESSFUL', 'FAILED', 'REFUNDED'];

export default function TransactionsClient() {
  const router = useRouter();
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [items, setItems] = useState<Purchase[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState('');
  const latest = useRef(0);

  const fetchPage = useCallback(
    async (p: number, replace: boolean) => {
      const id = ++latest.current;
      setLoading(true);
      setError('');
      try {
        const q = new URLSearchParams({
          page: String(p),
          limit: '15',
          ...(status ? { status } : {}),
          ...(type ? { serviceType: type } : {}),
        });
        const r = await fetch(`/api/vtu/purchases?${q}`, { cache: 'no-store' });
        if (r.status === 401) return router.replace('/vendor/login');
        if (!r.ok) throw new Error(await readError(r));
        const data: ListResponse = await r.json();
        if (id !== latest.current) return; // a newer request replaced this one
        setItems((prev) => (replace ? data.data : [...prev, ...data.data]));
        setPage(data.pagination.page);
        setTotalPages(data.pagination.totalPages);
        setTotal(data.pagination.total);
      } catch (e) {
        if (id === latest.current) setError(e instanceof Error ? e.message : 'Unable to load transactions.');
      } finally {
        if (id === latest.current) setLoading(false);
      }
    },
    [status, type, router],
  );

  useEffect(() => {
    fetchPage(1, true);
  }, [fetchPage]);

  async function check(reference: string) {
    setChecking(reference);
    try {
      await fetch(`/api/vtu/purchases/${reference}/verify`, { method: 'POST' });
      await fetchPage(1, true);
    } finally {
      setChecking('');
    }
  }

  return (
    <VendorShell title="Transactions">
      <div className="xv-seg" role="tablist" aria-label="Type">
        {TYPES.map((t) => (
          <button key={t.value} className={type === t.value ? 'on' : ''} onClick={() => setType(t.value)}>{t.label}</button>
        ))}
      </div>

      <div className="xv-toolbar">
        <select className="xv-select grow" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s ? s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : 'All statuses'}</option>
          ))}
        </select>
        <button className="xv-icon-btn" style={{ height: 44, width: 44 }} onClick={() => fetchPage(1, true)} aria-label="Refresh" title="Refresh">
          <Icon name="refresh" size={19} />
        </button>
      </div>

      {error && <div className="xv-alert failed">{error}</div>}

      <section className="xv-panel">
        {loading && items.length === 0 && [0, 1, 2, 3].map((i) => (
          <div className="xv-row" key={i}>
            <span className="xv-skel" style={{ width: 44, height: 44, borderRadius: 22 }} />
            <div style={{ flex: 1 }}>
              <span className="xv-skel" style={{ height: 13, width: '50%', marginBottom: 8 }} />
              <span className="xv-skel" style={{ height: 11, width: '30%' }} />
            </div>
          </div>
        ))}
        {!loading && items.length === 0 && !error && <div className="xv-empty">No transactions match these filters.</div>}

        {items.map((t) => {
          const tone = toneOf(t.status);
          return (
            <div className="xv-item" key={t.reference}>
              <div className="xv-row">
                <span className={`xv-row-ico ${tone}`}>
                  <Icon name={t.serviceType === 'data' ? 'data' : 'airtime'} size={20} />
                </span>
                <div className="xv-row-main">
                  <strong>{t.serviceType}{t.network ? ` · ${NET_LABEL[t.network] ?? t.network}` : ''}</strong>
                  <span>{t.recipient} · {timeAgo(t.createdAt)}</span>
                </div>
                <div className="xv-row-end">
                  <strong>{naira(t.amountNaira)}</strong>
                  <span className={`xv-pill ${tone}`}>{t.status.replace(/_/g, ' ')}</span>
                </div>
              </div>
              {!t.final && (
                <div className="xv-item-actions">
                  <button className="xv-linkbtn" disabled={checking === t.reference} onClick={() => check(t.reference)}>
                    {checking === t.reference ? 'Checking…' : 'Check status'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {items.length > 0 && (
        <>
          {page < totalPages && (
            <button className="xv-btn soft xv-more" disabled={loading} onClick={() => fetchPage(page + 1, false)}>
              {loading ? 'Loading…' : 'Load more'}
            </button>
          )}
          <p className="xv-note">Showing {items.length} of {total}</p>
        </>
      )}
    </VendorShell>
  );
}