
import { ConfigService } from '@nestjs/config';
import { VtuNgHttpClient } from './vtu-ng.http-client';
import {
  parseTransactionObject,
  VtuNgProvider,
  parseWalletBalanceKobo,
} from './vtu-ng.provider';
import {
  ProviderAmbiguousError,
  ProviderContractNotConfiguredError,
} from './aggregator.types';
import { VTU_NG_CONTRACT } from './vtu-ng.contract';

const provider = (
  env = { VTU_NG_API_KEY: 'vtu_sk_test_abc' } as Record<string, string>,
) =>
  new VtuNgProvider(
    new VtuNgHttpClient({
      get: (k: string) => env[k],
    } as unknown as ConfigService),
  );

describe('parseTransactionObject', () => {
  const base = {
    reference: 'BILL1',
    id: 'uuid-1',
    idempotency_key: 'k1',
    status: 'completed',
  };

  it('maps every documented string status', () => {
    for (const s of [
      'processing',
      'completed',
      'failed',
      'refunded',
      'cancelled',
    ]) {
      expect(
        parseTransactionObject({ ...base, status: s }).outcome,
      ).toBe(s);
    }
  });

  it('accepts object-form status.value', () => {
    for (const s of [
      'processing',
      'completed',
      'failed',
      'refunded',
      'cancelled',
    ]) {
      expect(
        parseTransactionObject({
          ...base,
          status: { value: s, is_final: s !== 'processing' },
        }).outcome,
      ).toBe(s);
    }
  });

  it('accepts the transaction at top level, under transaction, or under data', () => {
    expect(parseTransactionObject(base).providerReference).toBe('BILL1');

    expect(
      parseTransactionObject({ transaction: base }).providerReference,
    ).toBe('BILL1');

    expect(
      parseTransactionObject({ data: base }).providerReference,
    ).toBe('BILL1');

    expect(
      parseTransactionObject({ data: { transaction: base } })
        .providerReference,
    ).toBe('BILL1');
  });

  it('unknown or missing status is ambiguous', () => {
    expect(() =>
      parseTransactionObject({ reference: 'B', status: 'success' }),
    ).toThrow(ProviderAmbiguousError);

    expect(() =>
      parseTransactionObject({ reference: 'B' }),
    ).toThrow(ProviderAmbiguousError);

    expect(() =>
      parseTransactionObject({ status: 'completed' }),
    ).toThrow(ProviderAmbiguousError);

    expect(() =>
      parseTransactionObject({
        reference: 'B',
        status: { value: 'unknown', is_final: true },
      }),
    ).toThrow(ProviderAmbiguousError);

    expect(() => parseTransactionObject({})).toThrow(
      ProviderAmbiguousError,
    );

    expect(() => parseTransactionObject(null)).toThrow(
      ProviderAmbiguousError,
    );

    expect(() => parseTransactionObject('ok')).toThrow(
      ProviderAmbiguousError,
    );
  });

  it('strips token/pin-like fields before persistence', () => {
    const t = parseTransactionObject({
      ...base,
      token: '1234-5678',
      pin: '1',
      electricity_token: 'x',
      description: 'ok',
    });

    expect(t.raw).toHaveProperty('description');
    expect(Object.keys(t.raw).join()).not.toMatch(/token|pin/i);
  });
});

describe('provider contract configuration', () => {
  it('has the documented purchase paths configured', () => {
    expect(VTU_NG_CONTRACT.paths.airtime).toBe('/bills/airtime');
    expect(VTU_NG_CONTRACT.paths.dataPurchase).toBe('/bills/data');
    expect(VTU_NG_CONTRACT.paths.dataPlans).toBe('/bills/data-plans');
  });

  it('has provider network slugs configured', () => {
    expect(VTU_NG_CONTRACT.networkSlug).toEqual({
      MTN: 'mtn',
      GLO: 'glo',
      AIRTEL: 'airtel',
      T2MOBILE: 't2mobile',
    });
  });

  it('builds the documented airtime purchase body', () => {
    expect(
      VTU_NG_CONTRACT.buildAirtimeBody({
        providerRequestId: 'request-1',
        network: 'MTN',
        phone: '08012345678',
        amountKobo: 100000,
      }),
    ).toEqual({
      network: 'mtn',
      phone: '08012345678',
      amount: 1000,
    });
  });

  it('builds the documented data purchase body', () => {
    expect(
      VTU_NG_CONTRACT.buildDataBody({
        providerRequestId: 'request-2',
        network: 'MTN',
        phone: '08012345678',
        planCode: 'sbx_mtn_1gb',
      }),
    ).toEqual({
      network: 'mtn',
      phone: '08012345678',
      variation_code: 'sbx_mtn_1gb',
    });
  });
});

describe('readiness gating', () => {
  it('allows airtime and data when credentials and contract are configured', () => {
    const p = provider();

    expect(() => p.assertReady('airtime')).not.toThrow();
    expect(() => p.assertReady('data')).not.toThrow();
  });

  it('refuses without credentials', () => {
    const p = provider({});

    expect(() => p.assertReady('airtime')).toThrow();
    expect(() => p.assertReady('data')).toThrow();
  });

  it('does not send a purchase request when credentials are missing', async () => {
    const fetchMock = jest.fn();
    (global as any).fetch = fetchMock;

    const p = provider({});

    await expect(
      p.purchaseAirtime({
        providerRequestId: 'r',
        network: 'MTN',
        phone: '08012345678',
        amountKobo: 10000,
      }),
    ).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('findByRequestId', () => {
  it('404 => not_found; found => normalised outcome; uses the documented URL', async () => {
    const f = jest
      .fn()
      .mockResolvedValueOnce(
        new Response('{"error":{"code":"not_found"}}', {
          status: 404,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            transaction: {
              reference: 'B',
              status: 'refunded',
            },
          }),
          { status: 200 },
        ),
      );

    (global as any).fetch = f;

    const p = provider();

    await expect(p.findByRequestId('req-1')).resolves.toEqual({
      kind: 'not_found',
    });

    const found: any = await p.findByRequestId('req-1');

    expect(found.transaction.outcome).toBe('refunded');

    expect(String(f.mock.calls[0][0])).toBe(
      'https://sandbox.vtu.ng/v1/transactions/req-1?type=bill_payment',
    );
  });
});

// Real sandbox payloads captured from https://sandbox.vtu.ng/v1
describe('real sandbox: GET /bills/data-plans', () => {
  const body = {
    data: [
      {
        variation_code: 'sbx_mtn_100mb',
        name: 'MTN 100MB (1 Day)',
        amount: 100,
        fixed_price: true,
      },
      {
        variation_code: 'sbx_mtn_1gb',
        name: 'MTN 1GB (30 Days)',
        amount: 500,
        fixed_price: true,
      },
      {
        variation_code: 'sbx_mtn_5gb',
        name: 'MTN 5GB (30 Days)',
        amount: 2000,
        fixed_price: true,
      },
    ],
  };

  it('parses plans and converts naira to kobo', () => {
    const plans = VTU_NG_CONTRACT.parseDataPlans(body, 'MTN');

    expect(plans).toHaveLength(3);

    expect(plans[1]).toEqual({
      code: 'sbx_mtn_1gb',
      network: 'MTN',
      name: 'MTN 1GB (30 Days)',
      priceKobo: 50000,
    });
  });

  it('skips variable-price and malformed items; rejects a missing data array', () => {
    const mixed = {
      data: [
        {
          variation_code: 'a',
          name: 'A',
          amount: 100,
          fixed_price: false,
        },
        {
          variation_code: '',
          name: 'B',
          amount: 100,
          fixed_price: true,
        },
        {
          variation_code: 'c',
          name: 'C',
          amount: -5,
          fixed_price: true,
        },
        {
          variation_code: 'd',
          name: 'D',
          amount: '100',
          fixed_price: true,
        },
        {
          variation_code: 'ok',
          name: 'OK',
          amount: 250.5,
          fixed_price: true,
        },
      ],
    };

    const plans = VTU_NG_CONTRACT.parseDataPlans(mixed, 'MTN');

    expect(plans.map((p) => p.code)).toEqual(['ok']);
    expect(plans[0].priceKobo).toBe(25050);

    expect(() =>
      VTU_NG_CONTRACT.parseDataPlans({}, 'MTN'),
    ).toThrow();
  });
});

describe('real sandbox: GET /wallet', () => {
  it('reads the NGN balance from the data ARRAY, in kobo', () => {
    const body = {
      data: [
        {
          id: 'sbx-wallet',
          currency: 'NGN',
          balance: 1000000,
          status: 'active',
        },
      ],
    };

    expect(parseWalletBalanceKobo(body)).toBe(100000000);
  });

  it('fails safe on old assumed shapes or missing wallet', () => {
    expect(() => parseWalletBalanceKobo({ balance: 5 })).toThrow();

    expect(() =>
      parseWalletBalanceKobo({ data: { balance: 5 } }),
    ).toThrow();

    expect(() =>
      parseWalletBalanceKobo({
        data: [{ currency: 'USD', balance: 5 }],
      }),
    ).toThrow();
  });
});
