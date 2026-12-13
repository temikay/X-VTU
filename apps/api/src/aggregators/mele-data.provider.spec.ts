import { ConfigService } from '@nestjs/config';
import { MeleDataProvider } from './mele-data.provider';

describe('MeleDataProvider', () => {
  let provider: MeleDataProvider;

  const configValues: Record<string, string> = {
    MELE_DATA_ENABLED: 'true',
    MELE_DATA_BASE_URL: 'https://api.meledata.ng/api/v1/developer',
    MELE_DATA_API_KEY: 'test-key',
    MELE_DATA_TIMEOUT_MS: '5000',
    MELE_DATA_MODE: 'sandbox',
  };

  const response = (body: unknown, status = 200) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(body),
    }) as Response;

  beforeEach(() => {
    const config = {
      get: (key: string) => configValues[key],
    } as unknown as ConfigService;

    provider = new MeleDataProvider(config);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should confirm provider configuration', () => {
    expect(() => provider.assertReady()).not.toThrow();
  });

  it('should retrieve and map MELE data plans', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      response({
        status: true,
        data: {
          plans: [
            {
              plan_id: 530,
              network: 'MTN',
              plan_name: 'MTN 1GB SME',
              price: 399,
              validity: '7 Days',
            },
            {
              plan_id: 630,
              network: '9MOBILE',
              plan_name: '9mobile 1GB',
              price: 490,
              validity: '30 Days',
            },
          ],
        },
      }),
    );

    const plans = await provider.listDataPlans('MTN');

    expect(plans).toHaveLength(1);
    expect(plans[0]).toEqual({
      code: '530',
      network: 'MTN',
      name: 'MTN 1GB SME',
      priceKobo: 39900,
      validity: '7 Days',
    });
  });

  it('should purchase data using the MELE plan ID and request reference', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      response({
        status: true,
        data: {
          status: 'success',
          reference: 'MELE-test-123',
        },
      }),
    );

    const result = await provider.purchaseData({
      providerRequestId: 'MELE-test-123',
      network: 'T2MOBILE',
      phone: '08012345678',
      planCode: '630',
    });

    const [url, options] = fetchMock.mock.calls[0];

    expect(String(url)).toContain('/data');
    expect(JSON.parse(String(options?.body))).toEqual({
      phone: '08012345678',
      plan: 630,
      network: '9MOBILE',
      'request-id': 'MELE-test-123',
    });

    expect(result.outcome).toBe('completed');
    expect(result.providerReference).toBe('MELE-test-123');
  });

  it('should retrieve transaction status using the client reference', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      response({
        status: true,
        data: {
          reference: 'MELE-test-123',
          status: 'delivered',
        },
      }),
    );

    const result = await provider.findByRequestId('MELE-test-123');

    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/data/status?ref=MELE-test-123',
    );
    expect(result.kind).toBe('found');

    if (result.kind === 'found') {
      expect(result.transaction.outcome).toBe('completed');
    }
  });
});