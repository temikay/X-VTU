import { parseTransactionObject } from './vtu-ng.provider';
import { ProviderAmbiguousError } from './aggregator.types';

const airtime201 = {
  message: 'Your airtime purchase is being processed.',
  transaction: {
    id: 'f54bb07a-098d-4c11-93e9-a270443e4871',
    reference: 'SBX0VQM8VOPFYQJ',
    idempotency_key: 'bd959ec8-050e-4b63-b549-57bf6a5cfe21',
    type: { value: 'bill_payment', is_credit: false },
    status: { value: 'processing', is_final: false },
    amount: { raw: 100, formatted: 'NGN 100.00', currency: 'NGN' },
    fee: { raw: 0, formatted: 'NGN 0.00' },
    description: 'Airtime - AIRTEL (09012341234)',
    failure_reason: null,
  },
};

describe('real sandbox purchase response', () => {
  it('parses status.value => processing, never success', () => {
    const t = parseTransactionObject(airtime201);
    expect(t.outcome).toBe('processing');
    expect(t.providerReference).toBe('SBX0VQM8VOPFYQJ');
    expect(t.idempotencyKey).toBe('bd959ec8-050e-4b63-b549-57bf6a5cfe21');
  });

  it('maps every status.value and still accepts a plain string', () => {
    for (const v of ['processing', 'completed', 'failed', 'refunded', 'cancelled']) {
      const obj = { transaction: { ...airtime201.transaction, status: { value: v, is_final: v !== 'processing' } } };
      expect(parseTransactionObject(obj).outcome).toBe(v);
      expect(parseTransactionObject({ data: { reference: 'R', status: v } }).outcome).toBe(v);
    }
  });

  it('unknown or malformed status is ambiguous, not success', () => {
    const bad = (status: unknown) => ({ transaction: { reference: 'R', status } });
    expect(() => parseTransactionObject(bad({ value: 'success' }))).toThrow(ProviderAmbiguousError);
    expect(() => parseTransactionObject(bad({}))).toThrow(ProviderAmbiguousError);
    expect(() => parseTransactionObject(bad(null))).toThrow(ProviderAmbiguousError);
  });
});