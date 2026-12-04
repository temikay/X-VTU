import { ConfigService } from '@nestjs/config';
import { VtuNgHttpClient } from './vtu-ng.http-client';
import { ProviderAmbiguousError, ProviderConfigError, ProviderRejectedError } from './aggregator.types';

const client = (env: Record<string, string> = { VTU_NG_API_KEY: 'vtu_sk_test_abc' }) =>
  new VtuNgHttpClient({ get: (k: string) => env[k] } as unknown as ConfigService);

const mockFetch = (impl: (url: any, init: any) => Promise<Response>) => {
  (global as any).fetch = jest.fn(impl);
  return (global as any).fetch as jest.Mock;
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

afterEach(() => jest.restoreAllMocks());

describe('config safety', () => {
  it('requires a secret key and infers environment from its prefix', () => {
    expect(() => client({}).assertConfigured()).toThrow(ProviderConfigError);
    expect(() => client({ VTU_NG_API_KEY: 'vtu_pk_test_x' }).assertConfigured()).toThrow(ProviderConfigError);
    expect(client().environment).toBe('sandbox');
    expect(client({ VTU_NG_API_KEY: 'vtu_sk_live_x' }).environment).toBe('live');
  });

  it('rejects a base URL that mismatches the key environment or is not https', () => {
    expect(() => client({ VTU_NG_API_KEY: 'vtu_sk_test_x', VTU_NG_BASE_URL: 'https://api.vtu.ng/v1' }).assertConfigured()).toThrow(ProviderConfigError);
    expect(() => client({ VTU_NG_API_KEY: 'vtu_sk_test_x', VTU_NG_BASE_URL: 'http://sandbox.vtu.ng/v1' }).assertConfigured()).toThrow(ProviderConfigError);
  });
});

describe('request building', () => {
  it('sends bearer auth + Idempotency-Key to the sandbox host and refuses redirects', async () => {
    const f = mockFetch(async () => json(201, { ok: true }));
    await client().request('POST', '/bills/airtime', { body: { a: 1 }, idempotencyKey: 'key-123' });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe('https://sandbox.vtu.ng/v1/bills/airtime');
    expect(init.headers.Authorization).toBe('Bearer vtu_sk_test_abc');
    expect(init.headers['Idempotency-Key']).toBe('key-123');
    expect(init.redirect).toBe('error');
  });
});

describe('outcome classification (the money-critical part)', () => {
  it('timeout => AMBIGUOUS (never a rejection)', async () => {
    mockFetch(async () => { const e: any = new Error('aborted'); e.name = 'AbortError'; throw e; });
    await expect(client().request('POST', '/x')).rejects.toBeInstanceOf(ProviderAmbiguousError);
  });

  it('connection error => AMBIGUOUS', async () => {
    mockFetch(async () => { throw new TypeError('fetch failed'); });
    await expect(client().request('POST', '/x')).rejects.toBeInstanceOf(ProviderAmbiguousError);
  });

  it('5xx, 429 and 409 in-progress => AMBIGUOUS', async () => {
    for (const status of [500, 502, 503, 429, 409]) {
      mockFetch(async () => json(status, { error: { code: 'whatever' } }));
      await expect(client().request('POST', '/x')).rejects.toBeInstanceOf(ProviderAmbiguousError);
    }
  });

  it('2xx with invalid JSON => AMBIGUOUS (never success)', async () => {
    mockFetch(async () => new Response('<html>ok</html>', { status: 201 }));
    await expect(client().request('POST', '/x')).rejects.toBeInstanceOf(ProviderAmbiguousError);
  });

  it('documented structured 4xx => REJECTED, with operational flag for credential problems', async () => {
    mockFetch(async () => json(422, { error: { code: 'insufficient_funds', message: 'low' } }));
    const e1: any = await client().request('POST', '/x').catch((e) => e);
    expect(e1).toBeInstanceOf(ProviderRejectedError);
    expect(e1.code).toBe('insufficient_funds');
    expect(e1.operational).toBe(false);

    mockFetch(async () => json(403, { error: { code: 'invalid_scope', message: 'no' } }));
    const e2: any = await client().request('POST', '/x').catch((e) => e);
    expect(e2).toBeInstanceOf(ProviderRejectedError);
    expect(e2.operational).toBe(true);
  });

  it('unstructured 4xx (e.g. proxy page) => AMBIGUOUS, because we cannot prove the provider never saw it', async () => {
    mockFetch(async () => new Response('Forbidden', { status: 403 }));
    await expect(client().request('POST', '/x')).rejects.toBeInstanceOf(ProviderAmbiguousError);
  });

  it('GET 404 is returned to the caller (meaning depends on environment), not thrown', async () => {
    mockFetch(async () => json(404, { error: { code: 'not_found' } }));
    await expect(client().request('GET', '/transactions/k')).resolves.toMatchObject({ status: 404 });
  });

  it('exposes Idempotency-Replayed', async () => {
    mockFetch(async () => json(201, { a: 1 }, { 'Idempotency-Replayed': 'true' }));
    await expect(client().request('POST', '/x')).resolves.toMatchObject({ replayed: true });
  });

  it('never logs the API key', async () => {
    const logs: string[] = [];
    const { Logger } = require('@nestjs/common');
    jest.spyOn(Logger.prototype, 'log').mockImplementation((m: any) => void logs.push(String(m)));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation((m: any) => void logs.push(String(m)));
    mockFetch(async () => json(201, { ok: 1 }));
    await client().request('POST', '/bills/airtime', { body: { phone: '08012345678' }, idempotencyKey: 'k' });
    mockFetch(async () => { throw new Error('x'); });
    await client().request('POST', '/bills/airtime', { body: { phone: '08012345678' } }).catch(() => undefined);
    const all = logs.join('\n');
    expect(all).not.toMatch(/vtu_sk_/);
    expect(all).not.toMatch(/08012345678/);
  });
});
