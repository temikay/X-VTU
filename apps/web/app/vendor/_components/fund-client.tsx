'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import Icon from './icons';
import { naira, readError, timeAgo } from './vtu-utils';

type Funding = { reference: string; amountNaira: number; status: string; createdAt: string };

const CHIPS = [500, 1000, 2000, 5000, 10000];
const fundTone = (s: string) => (s === 'SUCCESSFUL' ? 'success' : s === 'FAILED' ? 'failed' : 'pending');
const fundLabel = (s: string) => (s === 'SUCCESSFUL' ? 'Credited' : s === 'FAILED' ? 'Not paid' : 'Awaiting payment');

export default function FundClient() {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [limits, setLimits] = useState({ minNaira: 100, maxNaira: 500000 });
  const [history, setHistory] = useState<Funding[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/vtu/wallet-funding/limits', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((l) => l && setLimits(l))
      .catch(() => undefined);
    fetch('/api/vtu/wallet-funding', { cache: 'no-store' })
      .then((r) => {
        if (r.status === 401) return router.replace('/vendor/login');
        return r.ok ? r.json() : null;
      })
      .then((d) => setHistory(d?.data ?? []))
      .catch(() => setHistory([]));
  }, [router]);

  const value = Number(amount);

  async function pay() {
    if (busy) return;
    if (!Number.isInteger(value) || value < limits.minNaira || value > limits.maxNaira) {
      setError(`Enter an amount between ${naira(limits.minNaira).replace('.00', '')} and ${naira(limits.maxNaira).replace('.00', '')}.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/vtu/wallet-funding/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountNaira: value }),
      });
      if (r.status === 401) return router.replace('/vendor/login');
      if (!r.ok) throw new Error(await readError(r));
      const { authorizationUrl } = await r.json();
      window.location.href = authorizationUrl; // hand over to Paystack
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the payment. Please try again.');
      setBusy(false);
    }
  }

  return (
    <VendorShell title="Fund Wallet">
      <section className="xv-panel pad">
        <label className="xv-label" htmlFor="fund-amount">How much do you want to add?</label>
        <div className="xv-amount">
          <b>₦</b>
          <input id="fund-amount" inputMode="numeric" placeholder="0" autoComplete="off" value={amount}
            onChange={(e) => { setError(''); setAmount(e.target.value.replace(/\D/g, '').slice(0, 8)); }} />
        </div>

        <div className="xv-chips">
          {CHIPS.map((c) => (
            <button key={c} type="button" className={`xv-chip ${value === c ? 'on' : ''}`} onClick={() => { setError(''); setAmount(String(c)); }}>
              ₦{c.toLocaleString('en-NG')}
            </button>
          ))}
        </div>

        {error && <div className="xv-alert failed">{error}</div>}

        <button className="xv-btn primary block" onClick={pay} disabled={busy || !value}>
          <Icon name="lock" size={18} />
          {busy ? 'Opening secure checkout…' : value ? `Pay ${naira(value).replace('.00', '')}` : 'Enter an amount'}
        </button>

        <p className="xv-note"><Icon name="lock" size={15} /> Secure card, transfer or USSD payment by Paystack. Funds are added after confirmation.</p>
      </section>

      <div className="xv-section"><h2>Recent top-ups</h2></div>
      <section className="xv-panel">
        {history === null && <div className="xv-row"><span className="xv-skel" style={{ height: 44, width: '100%' }} /></div>}
        {history && history.length === 0 && <div className="xv-empty">No top-ups yet.</div>}
        {history?.map((f) => (
          <div className="xv-row" key={f.reference}>
            <span className={`xv-row-ico ${fundTone(f.status)}`}><Icon name="in" size={20} /></span>
            <div className="xv-row-main">
              <strong>Wallet top-up</strong>
              <span>{timeAgo(f.createdAt)}</span>
            </div>
            <div className="xv-row-end">
              <strong>{naira(f.amountNaira)}</strong>
              <span className={`xv-pill ${fundTone(f.status)}`}>{fundLabel(f.status)}</span>
            </div>
          </div>
        ))}
      </section>
    </VendorShell>
  );
}