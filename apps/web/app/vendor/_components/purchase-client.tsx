'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import { NETWORKS, PHONE_PATTERN, Purchase, describeStatus, naira, readError } from './vtu-utils';

type Plan = { code: string; name: string; priceNaira: number; validity?: string };
type Step = 'form' | 'review' | 'result';

export default function PurchaseClient({ mode }: { mode: 'airtime' | 'data' }) {
  const router = useRouter();
  const [network, setNetwork] = useState('MTN');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planCode, setPlanCode] = useState('');
  const [plansError, setPlansError] = useState('');
  const [step, setStep] = useState<Step>('form');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Purchase | null>(null);
  const [balance, setBalance] = useState<number | null>(null);

  // One idempotency key per distinct purchase. Kept across retries of the SAME request,
  // so a retry after a network error can never create a second purchase.
  const keyRef = useRef<{ key: string; fingerprint: string } | null>(null);

  const plan = plans.find((p) => p.code === planCode);
  const price = mode === 'airtime' ? Number(amount) : plan?.priceNaira ?? 0;

  const loadBalance = useCallback(async () => {
    try {
      const r = await fetch('/api/vtu/wallets/me', { cache: 'no-store' });
      if (r.status === 401) return router.replace('/vendor/login');
      if (r.ok) setBalance(((await r.json()).availableBalanceKobo ?? 0) / 100);
    } catch {
      /* balance is informational */
    }
  }, [router]);

  useEffect(() => {
    loadBalance();
  }, [loadBalance]);

  useEffect(() => {
    if (mode !== 'data') return;
    let cancelled = false;
    setPlans([]);
    setPlanCode('');
    setPlansError('');
    fetch(`/api/vtu/catalog/data-plans?network=${network}`, { cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401) return router.replace('/vendor/login');
        if (!r.ok) throw new Error(await readError(r));
        const data = await r.json();
        if (!cancelled) setPlans(data);
      })
      .catch((e) => !cancelled && setPlansError(e.message));
    return () => {
      cancelled = true;
    };
  }, [mode, network, router]);

  // Poll OUR API (not the provider) until the purchase reaches a final state.
  useEffect(() => {
    if (step !== 'result' || !result || result.final) return;
    let ticks = 0;
    const timer = setInterval(async () => {
      ticks += 1;
      try {
        const r = await fetch(`/api/vtu/purchases/${result.reference}`, { cache: 'no-store' });
        if (r.ok) {
          const next: Purchase = await r.json();
          setResult(next);
          if (next.final) loadBalance();
        }
      } catch {
        /* keep trying */
      }
      if (ticks >= 36) clearInterval(timer); // ~3 minutes, then rely on Transactions
    }, 5000);
    return () => clearInterval(timer);
  }, [step, result?.reference, result?.final, loadBalance]); // eslint-disable-line react-hooks/exhaustive-deps

  function validate(): string {
    if (!PHONE_PATTERN.test(phone)) return 'Enter a valid 11-digit Nigerian phone number.';
    if (mode === 'airtime') {
      const n = Number(amount);
      if (!Number.isInteger(n) || n < 50 || n > 50000) return 'Enter a whole amount between ₦50 and ₦50,000.';
    } else if (!plan) return 'Select a data plan.';
    if (balance !== null && price > balance) return 'Your wallet balance is too low for this purchase.';
    return '';
  }

  function review() {
    const message = validate();
    setError(message);
    if (!message) setStep('review');
  }

  async function confirm() {
    if (submitting) return;
    setSubmitting(true);
    setError('');

    const payload = mode === 'airtime' ? { network, phone, amountNaira: Number(amount) } : { network, phone, planCode };
    const fingerprint = JSON.stringify(payload);
    if (!keyRef.current || keyRef.current.fingerprint !== fingerprint) {
      keyRef.current = { key: crypto.randomUUID(), fingerprint };
    }

    try {
      const response = await fetch(`/api/vtu/purchases/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': keyRef.current.key },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) return router.replace('/vendor/login');

      if (response.status === 201) {
        setResult(await response.json());
        setStep('result');
        keyRef.current = null; // finished: the next purchase gets a new key
        loadBalance();
        return;
      }

      const message = await readError(response);
      if (response.status >= 500 && response.status !== 503) {
        // Unknown outcome: keep the key so retrying is safe.
        setError(`${message} We could not confirm this purchase. Check Transactions before trying again.`);
      } else {
        keyRef.current = null; // rejected before any charge
        setError(message);
      }
      setStep('review');
    } catch {
      // Network failure: the purchase may or may not have been created. Keep the key.
      setError('We could not confirm whether this purchase went through. Check Transactions, or press Confirm again: it is safe and will not charge twice.');
      setStep('review');
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setStep('form');
    setResult(null);
    setError('');
    setPhone('');
    setAmount('');
    setPlanCode('');
    loadBalance();
  }

  const title = mode === 'airtime' ? 'Buy Airtime' : 'Buy Data';
  const tone = result ? describeStatus(result) : null;

  return (
    <VendorShell title={title}>
      <section className="vtu-card">
        <p className="vtu-balance">
          Wallet balance: <strong>{balance === null ? '…' : naira(balance)}</strong>
        </p>

        {step === 'form' && (
          <div className="vtu-form">
            <label className="vtu-field">
              <span>Network</span>
              <select value={network} onChange={(e) => setNetwork(e.target.value)}>
                {NETWORKS.map((n) => (
                  <option key={n.value} value={n.value}>{n.label}</option>
                ))}
              </select>
            </label>

            <label className="vtu-field">
              <span>Phone number</span>
              <input inputMode="numeric" maxLength={11} placeholder="08012345678" value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
            </label>

            {mode === 'airtime' ? (
              <label className="vtu-field">
                <span>Amount (₦)</span>
                <input inputMode="numeric" placeholder="100" value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
              </label>
            ) : (
              <label className="vtu-field">
                <span>Data plan</span>
                <select value={planCode} onChange={(e) => setPlanCode(e.target.value)} disabled={!plans.length}>
                  <option value="">{plansError ? 'Plans unavailable' : plans.length ? 'Select a plan' : 'Loading plans…'}</option>
                  {plans.map((p) => (
                    <option key={p.code} value={p.code}>{p.name} — {naira(p.priceNaira)}</option>
                  ))}
                </select>
              </label>
            )}

            {plansError && <div className="vtu-alert failed">{plansError}</div>}
            {error && <div className="vtu-alert failed">{error}</div>}
            <button className="vendor-primary-button" onClick={review}>Review purchase</button>
          </div>
        )}

        {step === 'review' && (
          <div className="vtu-form">
            <h2>Confirm your purchase</h2>
            <dl className="vtu-summary">
              <div><dt>Service</dt><dd>{mode === 'airtime' ? 'Airtime' : plan?.name}</dd></div>
              <div><dt>Network</dt><dd>{NETWORKS.find((n) => n.value === network)?.label}</dd></div>
              <div><dt>Phone</dt><dd>{phone}</dd></div>
              <div><dt>Amount</dt><dd>{naira(price)}</dd></div>
            </dl>
            {error && <div className="vtu-alert failed">{error}</div>}
            <div className="vtu-actions">
              <button className="vendor-secondary-button" onClick={() => { setError(''); setStep('form'); }} disabled={submitting}>Back</button>
              <button className="vendor-primary-button" onClick={confirm} disabled={submitting}>
                {submitting ? 'Processing…' : `Confirm and pay ${naira(price)}`}
              </button>
            </div>
          </div>
        )}

        {step === 'result' && result && tone && (
          <div className="vtu-form">
            <div className={`vtu-alert ${tone.tone}`}>
              <strong>{tone.title}</strong>
              <p>{tone.text}</p>
            </div>
            <dl className="vtu-summary">
              <div><dt>Reference</dt><dd>{result.reference}</dd></div>
              <div><dt>Phone</dt><dd>{result.recipient}</dd></div>
              <div><dt>Amount</dt><dd>{naira(result.amountNaira)}</dd></div>
              <div><dt>Status</dt><dd>{result.status.replace(/_/g, ' ')}</dd></div>
            </dl>
            <div className="vtu-actions">
              <Link href="/vendor/transactions" className="vendor-secondary-button">View transactions</Link>
              <button className="vendor-primary-button" onClick={reset}>New purchase</button>
            </div>
          </div>
        )}
      </section>
    </VendorShell>
  );
}