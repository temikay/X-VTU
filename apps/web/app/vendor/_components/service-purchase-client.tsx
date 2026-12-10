
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import VendorShell from './vendor-shell';
import Icon from './icons';
import { useWalletVisibility } from './use-wallet-visibility';
import {
  Purchase,
  describeStatus,
  naira,
  readError,
  refreshBalance,
} from './vtu-utils';

type Mode = 'electricity' | 'cable-tv';
type Step = 'form' | 'review' | 'result';

type Option = {
  value: string;
  label: string;
};

type CablePackage = {
  code: string;
  name: string;
  priceNaira: number;
  fixedPrice: boolean;
};

type Verification = Record<string, any>;

const API = '/api/vtu';

function getOptions(items: any[]): Option[] {
  return (items ?? []).map((item: any) => {
    if (typeof item === 'string') {
      return {
        value: item,
        label: item.toUpperCase(),
      };
    }

    const value =
      item?.slug ??
      item?.code ??
      item?.value ??
      item?.id ??
      '';

    return {
      value: String(value),
      label: String(
        item?.name ??
        item?.label ??
        item?.title ??
        value,
      ),
    };
  }).filter((item) => item.value);
}

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export default function ServicePurchaseClient({
  mode,
}: {
  mode: Mode;
}) {
  const router = useRouter();  const { showBalance } = useWalletVisibility();
  const [step, setStep] = useState<Step>('form');
  const [balance, setBalance] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Purchase | null>(null);

  const [options, setOptions] = useState<Option[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  // Electricity fields
  const [disco, setDisco] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [meterType, setMeterType] = useState<'prepaid' | 'postpaid'>('prepaid');
  const [electricityAmount, setElectricityAmount] = useState('');
  const [meterVerification, setMeterVerification] = useState<Verification | null>(null);

  // Cable TV fields
  const [provider, setProvider] = useState('');
  const [smartcardNumber, setSmartcardNumber] = useState('');
  const [subscriptionType, setSubscriptionType] = useState<'renew' | 'change'>('renew');
  const [packages, setPackages] = useState<CablePackage[]>([]);
  const [packageCode, setPackageCode] = useState('');
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [cableVerification, setCableVerification] = useState<Verification | null>(null);

  const keyRef = useRef<{ key: string; fingerprint: string } | null>(null);

  const title = mode === 'electricity' ? 'Buy Electricity' : 'Cable TV Subscription';

  const verification = mode === 'electricity'
    ? meterVerification
    : cableVerification;

  const selectedPackage = packages.find((p) => p.code === packageCode);

  const renewalAmount = money(
    cableVerification?.renewal_amount ??
    cableVerification?.current_bouquet_price,
  );

  const price = mode === 'electricity'
    ? Number(electricityAmount)
    : subscriptionType === 'renew'
      ? renewalAmount
      : selectedPackage?.priceNaira ?? 0;

  const loadBalance = useCallback(async () => {
    try {
      const response = await fetch(`${API}/wallets/me`, {
        cache: 'no-store',
      });

      if (response.status === 401) {
        router.replace('/vendor/login');
        return;
      }

      if (response.ok) {
        const data = await response.json();
        setBalance((data.availableBalanceKobo ?? 0) / 100);
      }
    } catch {
      // Wallet balance is informational.
    }
  }, [router]);

  useEffect(() => {
    loadBalance();
  }, [loadBalance]);

  // Load the correct service catalogue.
  useEffect(() => {
    let cancelled = false;

    async function loadCatalogue() {
      setCatalogLoading(true);
      setError('');

      try {
        const endpoint = mode === 'electricity'
          ? 'electricity-discos'
          : 'cable-providers';

        const response = await fetch(`${API}/catalog/${endpoint}`, {
          cache: 'no-store',
        });

        if (response.status === 401) {
          router.replace('/vendor/login');
          return;
        }

        if (!response.ok) throw new Error(await readError(response));

        const data = await response.json();

        const list = mode === 'electricity'
          ? data.discos
          : data.providers;

        if (!cancelled) {
          const parsed = getOptions(list ?? []);
          setOptions(parsed);

          if (parsed.length) {
            if (mode === 'electricity') {
              setDisco(parsed[0].value);
            } else {
              setProvider(parsed[0].value);
            }
          }
        }
      } catch (e: any) {
        if (!cancelled) {
          setOptions([]);
          setError(e?.message ?? 'Unable to load service providers.');
        }
      } finally {
        if (!cancelled) setCatalogLoading(false);
      }
    }

    loadCatalogue();

    return () => {
      cancelled = true;
    };
  }, [mode, router]);

  // Load cable packages whenever the provider changes.
  useEffect(() => {
    if (mode !== 'cable-tv' || !provider) return;

    let cancelled = false;

    async function loadPackages() {
      setPackagesLoading(true);
      setPackages([]);
      setPackageCode('');

      try {
        const response = await fetch(
          `${API}/catalog/cable-packages?provider=${encodeURIComponent(provider)}`,
          { cache: 'no-store' },
        );

        if (response.status === 401) {
          router.replace('/vendor/login');
          return;
        }

        if (!response.ok) throw new Error(await readError(response));

        const data = await response.json();

        if (!cancelled) {
          setPackages(
            (data ?? []).map((item: any) => ({
              code: String(item.code),
              name: String(item.name),
              priceNaira: Number(item.priceNaira),
              fixedPrice: Boolean(item.fixedPrice),
            })),
          );
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? 'Unable to load cable packages.');
      } finally {
        if (!cancelled) setPackagesLoading(false);
      }
    }

    loadPackages();

    return () => {
      cancelled = true;
    };
  }, [mode, provider, router]);

  // Poll our API for the final transaction outcome.
  useEffect(() => {
    if (step !== 'result' || !result || result.final) return;

    let ticks = 0;

    const timer = setInterval(async () => {
      ticks += 1;

      try {
        const response = await fetch(
          `${API}/purchases/${result.reference}`,
          { cache: 'no-store' },
        );

        if (response.ok) {
          const next: Purchase = await response.json();
          setResult(next);

          if (next.final) {
            loadBalance();
            refreshBalance();
          }
        }
      } catch {
        // Keep polling.
      }

      if (ticks >= 36) clearInterval(timer);
    }, 5000);

    return () => clearInterval(timer);
  }, [step, result?.reference, result?.final, loadBalance]);

  function invalidateVerification() {
    if (mode === 'electricity') {
      setMeterVerification(null);
    } else {
      setCableVerification(null);
    }

    setError('');
  }

  async function verifyDetails() {
    if (verifying) return;

    setError('');

    if (mode === 'electricity') {
      if (!disco) return setError('Select an electricity distribution company.');
      if (!/^\d{6,20}$/.test(meterNumber)) {
        return setError('Enter a valid meter number.');
      }
    } else {
      if (!provider) return setError('Select a cable TV provider.');
      if (!/^\d{6,20}$/.test(smartcardNumber)) {
        return setError('Enter a valid smartcard number.');
      }
    }

    setVerifying(true);

    try {
      const endpoint = mode === 'electricity'
        ? 'electricity/verify-meter'
        : 'cable-tv/verify-smartcard';

      const payload = mode === 'electricity'
        ? { discoSlug: disco, meterNumber, meterType }
        : { provider, smartcardNumber };

      const response = await fetch(`${API}/purchases/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        router.replace('/vendor/login');
        return;
      }

      if (!response.ok) throw new Error(await readError(response));

      const data = await response.json();

      if (mode === 'electricity') {
        setMeterVerification(data);
      } else {
        setCableVerification(data);

        // StarTimes requires a package variation code.
        if (provider === 'startimes') {
          setSubscriptionType('change');
        }
      }
    } catch (e: any) {
      setError(e?.message ?? 'Verification failed. Please try again.');
    } finally {
      setVerifying(false);
    }
  }

  function validate(): string {
    if (mode === 'electricity') {
      if (!meterVerification) return 'Verify the meter before continuing.';

      const amount = Number(electricityAmount);

      if (!Number.isInteger(amount) || amount < 100 || amount > 1_000_000) {
        return 'Enter a whole amount between ₦100 and ₦1,000,000.';
      }

      const minimum = money(meterVerification.minimum_purchase_amount);

      if (minimum && amount < minimum) {
        return `The minimum purchase amount for this meter is ${naira(minimum)}.`;
      }
    } else {
      if (!cableVerification) return 'Verify the smartcard before continuing.';

      if (subscriptionType === 'renew' && !renewalAmount) {
        return 'No renewal amount was returned. Select a package instead.';
      }

      if (subscriptionType === 'change' && !selectedPackage) {
        return 'Select a cable package.';
      }

      if (subscriptionType === 'change' && !selectedPackage?.fixedPrice) {
        return 'This package cannot be purchased through this flow.';
      }
    }

    if (!price || price <= 0) return 'The purchase amount is invalid.';

    if (balance !== null && price > balance) {
      return 'Your wallet balance is too low for this purchase.';
    }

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

    const payload = mode === 'electricity'
      ? {
          discoSlug: disco,
          meterNumber,
          meterType,
          amountNaira: Number(electricityAmount),
        }
      : {
          provider,
          smartcardNumber,
          subscriptionType,
          ...(subscriptionType === 'change'
            ? { variationCode: packageCode }
            : {}),
        };

    const fingerprint = JSON.stringify(payload);

    if (!keyRef.current || keyRef.current.fingerprint !== fingerprint) {
      const key = typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

      keyRef.current = { key, fingerprint };
    }

    try {
      const endpoint = mode === 'electricity'
        ? 'electricity'
        : 'cable-tv';

      const response = await fetch(`${API}/purchases/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': keyRef.current.key,
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        router.replace('/vendor/login');
        return;
      }

      if (response.status === 201) {
        setResult(await response.json());
        setStep('result');
        keyRef.current = null;
        loadBalance();
        refreshBalance();
        return;
      }

      const message = await readError(response);

      if (response.status >= 500 && response.status !== 503) {
        setError(
          `${message} We could not confirm this purchase. Check Transactions before trying again.`,
        );
      } else {
        keyRef.current = null;
        setError(message);
      }

      setStep('review');
    } catch {
      setError(
        'We could not confirm whether this purchase went through. Check Transactions, or press Confirm again. The same request will not charge twice.',
      );
      setStep('review');
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setStep('form');
    setResult(null);
    setError('');
    keyRef.current = null;

    if (mode === 'electricity') {
      setMeterNumber('');
      setElectricityAmount('');
      setMeterVerification(null);
    } else {
      setSmartcardNumber('');
      setCableVerification(null);
      setPackageCode('');
      if (provider === 'startimes') setSubscriptionType('change');
      else setSubscriptionType('renew');
    }

    loadBalance();
  }

  const tone = result ? describeStatus(result) : null;
  const isStarTimes = provider === 'startimes';

  return (
    <VendorShell title={title}>
      <div className="xv-narrow">

        {step === 'form' && (
          <section className="xv-panel pad">

            {mode === 'electricity' ? (
              <>
                <label className="xv-field-label" htmlFor="disco">
                  Electricity distribution company
                </label>

                <select
                  id="disco"
                  className="xv-input"
                  value={disco}
                  disabled={catalogLoading || verification !== null}
                  onChange={(e) => {
                    setDisco(e.target.value);
                    invalidateVerification();
                  }}
                >
                  <option value="">Select distribution company</option>
                  {options.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>

                <label className="xv-field-label" htmlFor="meterType">
                  Meter type
                </label>

                <select
                  id="meterType"
                  className="xv-input"
                  value={meterType}
                  disabled={verification !== null}
                  onChange={(e) => {
                    setMeterType(e.target.value as 'prepaid' | 'postpaid');
                    invalidateVerification();
                  }}
                >
                  <option value="prepaid">Prepaid</option>
                  <option value="postpaid">Postpaid</option>
                </select>

                <label className="xv-field-label" htmlFor="meterNumber">
                  Meter number
                </label>

                <input
                  id="meterNumber"
                  className="xv-input"
                  inputMode="numeric"
                  maxLength={20}
                  placeholder="Enter meter number"
                  value={meterNumber}
                  disabled={verification !== null}
                  onChange={(e) => {
                    setMeterNumber(e.target.value.replace(/\D/g, ''));
                    invalidateVerification();
                  }}
                />

                {verification && (
                  <div className="xv-alert success">
                    <strong>Meter verified</strong>
                    <p>Customer: {verification.customer_name || 'Not provided'}</p>
                    <p>Address: {verification.address || 'Not provided'}</p>
                    <p>Meter: {verification.meter_number}</p>
                    {money(verification.minimum_purchase_amount) > 0 && (
                      <p>
                        Minimum purchase: {naira(money(verification.minimum_purchase_amount))}
                      </p>
                    )}
                  </div>
                )}

                {!verification && (
                  <button
                    type="button"
                    className="xv-btn soft block"
                    style={{ marginTop: 12 }}
                    onClick={verifyDetails}
                    disabled={verifying || catalogLoading || !disco}
                  >
                    {verifying ? 'Verifying meter…' : 'Verify meter'}
                  </button>
                )}

                {verification && (
                  <>
                    <label className="xv-field-label" htmlFor="electricityAmount">
                      Purchase amount
                    </label>

                    <div className="xv-amount">
                      <b>₦</b>
                      <input
                        id="electricityAmount"
                        inputMode="numeric"
                        placeholder="0"
                        value={electricityAmount}
                        onChange={(e) => {
                          setError('');
                          setElectricityAmount(e.target.value.replace(/\D/g, '').slice(0, 7));
                        }}
                      />
                    </div>

                    <div className="xv-chips">
                      {[500, 1000, 2000, 5000, 10000].map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          className={`xv-chip ${Number(electricityAmount) === amount ? 'on' : ''}`}
                          onClick={() => setElectricityAmount(String(amount))}
                        >
                          ₦{amount.toLocaleString('en-NG')}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="xv-btn soft block"
                      style={{ marginTop: 10 }}
                      onClick={invalidateVerification}
                    >
                      Change meter details
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <label className="xv-field-label" htmlFor="provider">
                  Cable TV provider
                </label>

                <select
                  id="provider"
                  className="xv-input"
                  value={provider}
                  disabled={catalogLoading || verification !== null}
                  onChange={(e) => {
                    setProvider(e.target.value);
                    setCableVerification(null);
                    setError('');
                  }}
                >
                  <option value="">Select provider</option>
                  {options.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>

                <label className="xv-field-label" htmlFor="smartcardNumber">
                  Smartcard / IUC number
                </label>

                <input
                  id="smartcardNumber"
                  className="xv-input"
                  inputMode="numeric"
                  maxLength={20}
                  placeholder="Enter smartcard number"
                  value={smartcardNumber}
                  disabled={verification !== null}
                  onChange={(e) => {
                    setSmartcardNumber(e.target.value.replace(/\D/g, ''));
                    setCableVerification(null);
                    setError('');
                  }}
                />

                {verification && (
                  <div className="xv-alert success">
                    <strong>Smartcard verified</strong>
                    <p>Customer: {verification.customer_name || 'Not provided'}</p>
                    <p>Smartcard: {verification.smartcard_number}</p>
                    <p>Status: {verification.status || 'Verified'}</p>
                    <p>Current package: {verification.current_bouquet || 'Not provided'}</p>
                    {renewalAmount > 0 && (
                      <p>Renewal amount: {naira(renewalAmount)}</p>
                    )}
                  </div>
                )}

                {!verification && (
                  <button
                    type="button"
                    className="xv-btn soft block"
                    style={{ marginTop: 12 }}
                    onClick={verifyDetails}
                    disabled={verifying || catalogLoading || !provider}
                  >
                    {verifying ? 'Verifying smartcard…' : 'Verify smartcard'}
                  </button>
                )}

                {verification && (
                  <>
                    {!isStarTimes && (
                      <>
                        <span className="xv-field-label">Subscription option</span>
                        <div className="xv-nets xv-subscription-options">
                          <button
                            type="button"
                            className={`xv-net ${subscriptionType === 'renew' ? 'on' : ''}`}
                            onClick={() => {
                              setSubscriptionType('renew');
                              setPackageCode('');
                              setError('');
                            }}
                          >
                            Renew current package
                          </button>
                          <button
                            type="button"
                            className={`xv-net ${subscriptionType === 'change' ? 'on' : ''}`}
                            onClick={() => {
                              setSubscriptionType('change');
                              setError('');
                            }}
                          >
                            Change package
                          </button>
                        </div>
                      </>
                    )}

                    {(subscriptionType === 'change' || isStarTimes) && (
                      <>
                        <label className="xv-field-label" htmlFor="package">
                          Select package
                        </label>

                        {packagesLoading ? (
                          <div className="xv-empty">Loading packages…</div>
                        ) : packages.length === 0 ? (
                          <div className="xv-empty">
                            No packages are available for this provider.
                          </div>
                        ) : (
                          <div className="xv-plans">
                            {packages.filter((p) => p.fixedPrice).map((item) => (
                              <button
                                key={item.code}
                                type="button"
                                className={`xv-plan ${packageCode === item.code ? 'on' : ''}`}
                                onClick={() => {
                                  setPackageCode(item.code);
                                  setError('');
                                }}
                              >
                                <span className="radio" />
                                <span><strong>{item.name}</strong></span>
                                <span className="price">
                                  {naira(item.priceNaira).replace('.00', '')}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      className="xv-btn soft block"
                      style={{ marginTop: 12 }}
                      onClick={() => {
                        setCableVerification(null);
                        setSmartcardNumber('');
                        setPackageCode('');
                      }}
                    >
                      Change smartcard details
                    </button>
                  </>
                )}
              </>
            )}

            {balance !== null && (
              <p className="xv-note" style={{ justifyContent: 'flex-start' }}>
                Wallet balance: <b>&nbsp;{showBalance ? naira(balance) : '••••••'}</b>
              </p>
            )}

            {error && <div className="xv-alert failed">{error}</div>}

            <button
              type="button"
              className="xv-btn primary block"
              style={{ marginTop: 12 }}
              onClick={review}
              disabled={!verification}
            >
              Review purchase
            </button>
          </section>
        )}

        {step === 'review' && (
          <section className="xv-panel pad">
            <h2 style={{ margin: '0 0 14px', fontSize: 20 }}>
              Confirm your purchase
            </h2>

            <dl className="xv-summary">
              {mode === 'electricity' ? (
                <>
                  <div><dt>Service</dt><dd>Electricity</dd></div>
                  <div><dt>Disco</dt><dd>{disco.toUpperCase()}</dd></div>
                  <div><dt>Meter type</dt><dd>{meterType}</dd></div>
                  <div><dt>Meter number</dt><dd>{meterNumber}</dd></div>
                  <div><dt>Customer</dt><dd>{meterVerification?.customer_name || 'Verified customer'}</dd></div>
                </>
              ) : (
                <>
                  <div><dt>Service</dt><dd>Cable TV</dd></div>
                  <div><dt>Provider</dt><dd>{provider.toUpperCase()}</dd></div>
                  <div><dt>Smartcard</dt><dd>{smartcardNumber}</dd></div>
                  <div><dt>Customer</dt><dd>{cableVerification?.customer_name || 'Verified customer'}</dd></div>
                  <div><dt>Subscription</dt><dd>{subscriptionType === 'renew' ? 'Renewal' : 'Package change'}</dd></div>
                  {subscriptionType === 'change' && (
                    <div><dt>Package</dt><dd>{selectedPackage?.name}</dd></div>
                  )}
                </>
              )}
              <div><dt>Amount</dt><dd>{naira(price)}</dd></div>
              <div><dt>Wallet balance</dt><dd>{balance === null ? 'Loading…' : showBalance ? naira(balance) : '••••••'}</dd></div>
            </dl>

            {error && <div className="xv-alert failed">{error}</div>}

            <div className="xv-btnrow">
              <button
                type="button"
                className="xv-btn soft"
                onClick={() => {
                  setError('');
                  setStep('form');
                }}
                disabled={submitting}
              >
                Back
              </button>
              <button
                type="button"
                className="xv-btn primary"
                onClick={confirm}
                disabled={submitting}
                style={{ flex: 2 }}
              >
                {submitting ? 'Processing…' : `Pay ${naira(price).replace('.00', '')}`}
              </button>
            </div>
          </section>
        )}

        {step === 'result' && result && tone && (
          <section className="xv-panel pad xv-center">
            <div className={`xv-bigicon ${tone.tone}`}>
              <Icon
                name={
                  tone.tone === 'success'
                    ? 'check'
                    : tone.tone === 'failed'
                      ? 'cross'
                      : 'clock'
                }
                size={36}
              />
            </div>

            <h2>{tone.title}</h2>
            <p>{tone.text}</p>

            <dl className="xv-summary" style={{ textAlign: 'left' }}>
              <div><dt>Service</dt><dd>{mode === 'electricity' ? 'Electricity' : 'Cable TV'}</dd></div>
              <div><dt>Recipient</dt><dd>{result.recipient}</dd></div>
              <div><dt>Amount</dt><dd>{naira(result.amountNaira)}</dd></div>
              <div><dt>Status</dt><dd>{result.status.replace(/_/g, ' ')}</dd></div>
              <div><dt>Reference</dt><dd style={{ fontSize: 12 }}>{result.reference}</dd></div>
            </dl>

            <div className="xv-btnrow">
              <Link href="/vendor/transactions" className="xv-btn soft">
                History
              </Link>
              <button type="button" className="xv-btn primary" onClick={reset}>
                New purchase
              </button>
            </div>
          </section>
        )}
      </div>
    </VendorShell>
  );
}

