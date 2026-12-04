/**
 * ============================================================================
 *  VTU.ng CONTRACT — THE ONLY FILE WHERE UNDOCUMENTED PROVIDER DETAILS LIVE
 * ============================================================================
 * Everything marked  >>> INPUT REQUIRED  must be filled from the VTU.ng
 * interactive API Reference. Until it is, the purchase endpoints refuse to run
 * (assertReady() throws BEFORE any wallet debit), so nothing can be half-sent.
 *
 * Items marked  ASSUMPTION  are best guesses that fail SAFE (an unparseable
 * response is treated as an unknown outcome and reconciled, never as success).
 * Please confirm them against the real API Reference.
 */
import {
  AirtimePurchaseRequest,
  DataPlan,
  DataPurchaseRequest,
  NetworkCode,
  ProviderContractNotConfiguredError,
  ProviderCatalogService,
  
} from './aggregator.types';

export const VTU_NG_CONTRACT = {
 paths: {
  airtime: '/bills/airtime',
  dataPurchase: '/bills/data',
  dataPlans: '/bills/data-plans',
  transactions: '/transactions',
  wallet: '/wallet',
  catalog: '/bills/catalog',
},

networkSlug: {
  MTN: 'mtn',
  GLO: 'glo',
  AIRTEL: 'airtel',
  T2MOBILE: 't2mobile',
} as Record<NetworkCode, string>,

  /**
   * >>> INPUT REQUIRED (3): the JSON body for POST /bills/airtime.
   * Field names are NOT in the docs. Use `networkSlugFor(req.network)`.
   * NOTE: the API uses MAJOR units (naira). Use `toMajor(req.amountKobo)`.
   *
   * Example SHAPE (field names are placeholders — replace with the real ones):
   *   return { <network field>: networkSlugFor(req.network), <phone field>: req.phone, <amount field>: toMajor(req.amountKobo) };
   */
 buildAirtimeBody(req: AirtimePurchaseRequest) {
  return {
    network: networkSlugFor(req.network),
    phone: req.phone,
    amount: toMajor(req.amountKobo),
  };
},

buildDataBody(req: DataPurchaseRequest) {
  return {
    network: networkSlugFor(req.network),
    phone: req.phone,
    variation_code: req.planCode,
  };
},

  /**
   * CONFIRMED from the real sandbox response of GET /bills/data-plans?network=mtn:
   *   { data: [ { variation_code, name, amount (NAIRA), fixed_price } ] }
   * Items have no network or validity field (validity is inside `name`).
   * Only fixed-price plans are usable: a variable-price plan cannot be priced server-side,
   * so it is skipped. Malformed items are skipped; a response without a `data` array throws.
   */
  parseDataPlans(body: unknown, network: NetworkCode): DataPlan[] {
    const items = (body as any)?.data;
    if (!Array.isArray(items)) {
      throw new Error('Unexpected data-plans response: `data` is not an array.');
    }
    const plans: DataPlan[] = [];
    for (const i of items) {
      if (
        i &&
        typeof i.variation_code === 'string' && i.variation_code.trim() &&
        typeof i.name === 'string' &&
        typeof i.amount === 'number' && Number.isFinite(i.amount) && i.amount > 0 &&
        i.fixed_price === true
      ) {
        plans.push({
          code: i.variation_code.trim(),
          network,
          name: i.name,
          priceKobo: toKobo(i.amount),
        });
      }
    }
    return plans;
  },

  parseCatalog(body: unknown): ProviderCatalogService[] {
  const items = (body as any)?.data;

  if (!Array.isArray(items)) {
    throw new Error('Unexpected catalogue response: `data` is not an array.');
  }

  return items
    .filter(
      (item: any) =>
        item &&
        typeof item.type === 'string' &&
        item.type.trim() &&
        typeof item.name === 'string' &&
        item.name.trim(),
    )
    .map((item: any) => {
      const providers = Array.isArray(item.providers)
        ? item.providers
            .filter(
              (provider: any) =>
                provider &&
                typeof provider.slug === 'string' &&
                provider.slug.trim() &&
                typeof provider.name === 'string' &&
                provider.name.trim(),
            )
            .map((provider: any) => ({
              slug: provider.slug.trim(),
              name: provider.name.trim(),
              ...(typeof provider.label === 'string'
                ? { label: provider.label }
                : {}),
            }))
        : [];

      return {
        type: item.type.trim(),
        name: item.name.trim(),
        ...(typeof item.description === 'string'
          ? { description: item.description }
          : {}),
        providers,
        ...(typeof item.endpoints?.purchase === 'string'
          ? { purchaseEndpoint: item.endpoints.purchase }
          : {}),
      };
    });
},
};

export function networkSlugFor(network: NetworkCode): string {
  const slug = VTU_NG_CONTRACT.networkSlug[network];
  if (!slug) throw new ProviderContractNotConfiguredError(`network slug for ${network}`);
  return slug;
}

export const toMajor = (kobo: number): number => kobo / 100;
export const toKobo = (major: number): number => Math.round(major * 100);

/** Which services are fully specified. Used by assertReady(). */
export function contractGaps(service: 'airtime' | 'data'): string[] {
  const gaps: string[] = [];
  const probe = (label: string, fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      if (e instanceof ProviderContractNotConfiguredError) gaps.push(label);
      // any other error means the builder is implemented but rejected our dummy input: that's fine
    }
  };
  if (service === 'airtime') {
    probe('airtime request body', () =>
      VTU_NG_CONTRACT.buildAirtimeBody({ providerRequestId: 'probe', network: 'MTN', phone: '08000000000', amountKobo: 10000 }),
    );
    if (!VTU_NG_CONTRACT.networkSlug.MTN) gaps.push('network slugs');
  } else {
    if (!VTU_NG_CONTRACT.paths.dataPurchase) gaps.push('data purchase path');
    probe('data request body', () =>
      VTU_NG_CONTRACT.buildDataBody({ providerRequestId: 'probe', network: 'MTN', phone: '08000000000', planCode: 'probe' }),
    );
    probe('data plan parsing', () => VTU_NG_CONTRACT.parseDataPlans({}, 'MTN'));
  }
  return gaps;
}
