'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import Icon from './icons';
import { useWalletVisibility } from './use-wallet-visibility';
import { NETWORKS, PHONE_PATTERN, Purchase, describeStatus, naira, readError, refreshBalance } from './vtu-utils';
import { detectNigerianNetwork } from './network-detection';

type Plan = { code: string; name: string; priceNaira: number; validity?: string };
type Step = 'form' | 'review' | 'result';

const AMOUNTS = [100, 200, 500, 1000, 2000, 5000];
const BRAND: Record<string, { short: string; color: string }> = {
  MTN: { short: 'MTN', color: '#e6a800' },
  GLO: { short: 'GLO', color: '#2e9e44' },
  AIRTEL: { short: 'AIR', color: '#dc1f2e' },
  T2MOBILE: { short: 'T2', color: '#0b6b3a' },
};

export default function PurchaseClient({ mode }: { mode: 'airtime' | 'data' }) {
  const router = useRouter();  const { showBalance } = useWalletVisibility();  const [network, setNetwork] = useState('MTN');
  const [phone, setPhone] = useState('');
  const [detectedNetwork, setDetectedNetwork] = useState<string | null>(null);
  const [networkOverride, setNetworkOverride] = useState(false);
  const [amount, setAmount] = useState('');
  const [plans, setPlans] = useState<Plan[] | null>(null);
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

  const plan = plans?.find((p) => p.code === planCode);
  const price = mode === 'airtime' ? Number(amount) : plan?.priceNaira ?? 0;
  const networkLabel = NETWORKS.find((n) => n.value === network)?.label ?? network;
  const detectedNetworkLabel =
    NETWORKS.find((n) => n.value === detectedNetwork)?.label ?? detectedNetwork;

  function handlePhoneChange(value: string) {
    const nextPhone = value.replace(/\D/g, '').slice(0, 11);
    setError('');
    setPhone(nextPhone);
    setNetworkOverride(false);

    const detected = detectNigerianNetwork(nextPhone);
    setDetectedNetwork(detected);

    if (detected) setNetwork(detected);
  }

  function handleNetworkSelect(value: string) {
    setNetwork(value);
    setNetworkOverride(true);
  }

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
    setPlans(null);
    setPlanCode('');
    setPlansError('');
    fetch(`/api/vtu/catalog/data-plans?network=${network}`, { cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401) return router.replace('/vendor/login');
        if (!r.ok) throw new Error(await readError(r));
        const data = await r.json();
        if (!cancelled) setPlans(data);
      })
      .catch((e) => {
        if (!cancelled) {
          setPlans([]);
          setPlansError(e.message);
        }
      });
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
          if (next.final) {
            loadBalance();
            refreshBalance();
          }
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
    if (!detectedNetwork && !networkOverride) { return 'Network could not be detected. Please select the network manually.'; }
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
      const key =
          typeof globalThis.crypto?.randomUUID === 'function'
            ? globalThis.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
            
        keyRef.current = { key, fingerprint };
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
        refreshBalance();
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
    setDetectedNetwork(null);
    setNetworkOverride(false);
    setNetwork('MTN');
    setAmount('');
    setPlanCode('');
    loadBalance();
  }

  const title = mode === 'airtime' ? 'Buy Airtime' : 'Buy Data';
  const tone = result ? describeStatus(result) : null;

  return (
    <VendorShell title={title}>
      <div className="xv-narrow">
        {step === 'form' && (
          <section className="xv-panel pad">
            <span className="xv-field-label">Network</span>
            <div className="xv-nets">
              {NETWORKS.map((n) => (
                <button key={n.value} type="button" className={`xv-net ${network === n.value ? 'on' : ''}`} onClick={() => handleNetworkSelect(n.value)}>
                  <span className="dot" style={{ background: BRAND[n.value].color }}>{BRAND[n.value].short}</span>
                  {n.value === 'T2MOBILE' ? 'T2mobile' : n.label}
                </button>
              ))}
            </div>

            <label className="xv-field-label" htmlFor="phone">Phone number</label>
            <input id="phone" className="xv-input" inputMode="numeric" maxLength={11} placeholder="08012345678" autoComplete="tel" value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)} />

            {mode === 'airtime' ? (
              <>
                <label className="xv-field-label" htmlFor="amount">Amount</label>
                <div className="xv-amount">
                  <b>₦</b>
                  <input id="amount" inputMode="numeric" placeholder="0" value={amount}
                    onChange={(e) => { setError(''); setAmount(e.target.value.replace(/\D/g, '').slice(0, 6)); }} />
                </div>
                <div className="xv-chips">
                  {AMOUNTS.map((a) => (
                    <button key={a} type="button" className={`xv-chip ${Number(amount) === a ? 'on' : ''}`} onClick={() => { setError(''); setAmount(String(a)); }}>
                      ₦{a.toLocaleString('en-NG')}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <span className="xv-field-label">Data plan</span>
                <div className="xv-plans">
                  {plans === null && [0, 1, 2].map((i) => <span key={i} className="xv-skel" style={{ height: 64 }} />)}
                  {plans && plans.length === 0 && <div className="xv-empty">{plansError || 'No plans available right now.'}</div>}
                  {plans?.map((p) => (
                    <button key={p.code} type="button" className={`xv-plan ${planCode === p.code ? 'on' : ''}`} onClick={() => { setError(''); setPlanCode(p.code); }}>
                      <span className="radio" />
                      <span><strong>{p.name}</strong>{p.validity && <span className="sub">{p.validity}</span>}</span>
                      <span className="price">{naira(p.priceNaira).replace('.00', '')}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {balance !== null && <p className="xv-note" style={{ justifyContent: 'flex-start' }}>Wallet balance: <b>&nbsp;{showBalance ? naira(balance) : '••••••'}</b></p>}
            {error && <div className="xv-alert failed">{error}</div>}
            <button className="xv-btn primary block" style={{ marginTop: 6 }} onClick={review}>Review purchase</button>
          </section>
        )}

        {step === 'review' && (
          <section className="xv-panel pad">
            <h2 style={{ margin: '0 0 14px', fontSize: 20 }}>Confirm your purchase</h2>
            <dl className="xv-summary">
              <div><dt>Service</dt><dd>{mode === 'airtime' ? 'Airtime' : plan?.name}</dd></div>
              <div><dt>Network</dt><dd>{networkLabel}</dd></div>
              <div><dt>Phone</dt><dd>{phone}</dd></div>
              <div><dt>Amount</dt><dd>{naira(price)}</dd></div>
            </dl>
            {error && <div className="xv-alert failed">{error}</div>}
            <div className="xv-btnrow">
              <button className="xv-btn soft" onClick={() => { setError(''); setStep('form'); }} disabled={submitting}>Back</button>
              <button className="xv-btn primary" onClick={confirm} disabled={submitting} style={{ flex: 2 }}>
                {submitting ? 'Processing…' : `Pay ${naira(price).replace('.00', '')}`}
              </button>
            </div>
          </section>
        )}

        {step === 'result' && result && tone && (
          <section className="xv-panel pad xv-center">
            <div className={`xv-bigicon ${tone.tone}`}>
              <Icon name={tone.tone === 'success' ? 'check' : tone.tone === 'failed' ? 'cross' : 'clock'} size={36} />
            </div>
            <h2>{tone.title}</h2>
            <p>{tone.text}</p>
            <dl className="xv-summary" style={{ textAlign: 'left' }}>
              <div><dt>Phone</dt><dd>{result.recipient}</dd></div>
              <div><dt>Amount</dt><dd>{naira(result.amountNaira)}</dd></div>
              <div><dt>Status</dt><dd>{result.status.replace(/_/g, ' ')}</dd></div>
              <div><dt>Reference</dt><dd style={{ fontSize: 12 }}>{result.reference}</dd></div>
            </dl>
            <div className="xv-btnrow">
              <Link href="/vendor/transactions" className="xv-btn soft">History</Link>
              <button className="xv-btn primary" onClick={reset}>New purchase</button>
            </div>
          </section>
        )}
      </div>
    </VendorShell>
  );
}
