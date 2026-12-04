import {
  AirtimePurchaseRequest,
  CablePackage,
  CableProvider,
  CablePurchaseRequest,
  CableVerificationRequest,
  DataPlan,
  DataPurchaseRequest,
  ElectricityPurchaseRequest,
  ElectricityVerificationRequest,
  MeterType,
  NetworkCode,
  ProviderContractNotConfiguredError,
  ProviderCatalogService,
  AggregatorService,
} from './aggregator.types';

export const VTU_NG_CONTRACT = {
  paths: {
    airtime: '/bills/airtime',
    dataPurchase: '/bills/data',
    dataPlans: '/bills/data-plans',
    transactions: '/transactions',
    wallet: '/wallet',
    catalog: '/bills/catalog',

    electricityVerify: '/bills/electricity/verify-meter',
    electricityPurchase: '/bills/electricity',

    cableVerify: '/bills/cable-tv/verify-smartcard',
    cablePackages: '/bills/cable-packages',
    cablePurchase: '/bills/cable-tv',
  },

  networkSlug: {
    MTN: 'mtn',
    GLO: 'glo',
    AIRTEL: 'airtel',
    T2MOBILE: 't2mobile',
  } as Record<NetworkCode, string>,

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

  buildElectricityVerificationBody(req: ElectricityVerificationRequest) {
    return {
      disco_slug: req.discoSlug,
      meter_number: req.meterNumber,
      meter_type: req.meterType,
    };
  },

  buildElectricityBody(req: ElectricityPurchaseRequest) {
    // OpenAPI schema incorrectly describes amount as an object;
    // its examples and transaction examples show a numeric naira amount.
    return {
      disco_slug: req.discoSlug,
      meter_number: req.meterNumber,
      meter_type: req.meterType,
      amount: req.amountNaira,
    };
  },

  buildCableVerificationBody(req: CableVerificationRequest) {
    return {
      provider: req.provider,
      smartcard_number: req.smartcardNumber,
    };
  },

  buildCableBody(req: CablePurchaseRequest) {
    const body: Record<string, unknown> = {
      provider: req.provider,
      smartcard_number: req.smartcardNumber,
      subscription_type: req.subscriptionType,
    };

    if (req.subscriptionType === 'change' && req.variationCode) {
      body.variation_code = req.variationCode;
    }

    if (req.quantity !== undefined) {
      body.quantity = req.quantity;
    }

    return body;
  },

  parseDataPlans(body: unknown, network: NetworkCode): DataPlan[] {
    const items = (body as any)?.data;
    if (!Array.isArray(items)) {
      throw new Error('Unexpected data-plans response: `data` is not an array.');
    }

    const plans: DataPlan[] = [];

    for (const i of items) {
      if (
        i &&
        typeof i.variation_code === 'string' &&
        i.variation_code.trim() &&
        typeof i.name === 'string' &&
        typeof i.amount === 'number' &&
        Number.isFinite(i.amount) &&
        i.amount > 0 &&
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

  parseCablePackages(body: unknown): CablePackage[] {
    const items = (body as any)?.data;

    if (!Array.isArray(items)) {
      throw new Error('Unexpected cable packages response: `data` is not an array.');
    }

    return items
      .filter(
        (item: any) =>
          item &&
          typeof item.variation_code === 'string' &&
          item.variation_code.trim() &&
          typeof item.name === 'string' &&
          item.name.trim() &&
          typeof item.amount === 'number' &&
          Number.isFinite(item.amount) &&
          item.amount > 0,
      )
      .map((item: any) => ({
        code: item.variation_code.trim(),
        name: item.name.trim(),
        priceKobo: toKobo(item.amount),
        fixedPrice: item.fixed_price === true,
      }));
  },

  parseVerification(body: unknown, label: string): Record<string, unknown> {
    const verification = (body as any)?.verification;

    if (
      !verification ||
      typeof verification !== 'object' ||
      Array.isArray(verification)
    ) {
      throw new Error(`Unexpected ${label} verification response.`);
    }

    return verification as Record<string, unknown>;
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
  if (!slug) {
    throw new ProviderContractNotConfiguredError(`network slug for ${network}`);
  }
  return slug;
}

export const toMajor = (kobo: number): number => kobo / 100;
export const toKobo = (major: number): number => Math.round(major * 100);

export function contractGaps(service: AggregatorService): string[] {
  const gaps: string[] = [];

  const probe = (label: string, fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      if (e instanceof ProviderContractNotConfiguredError) gaps.push(label);
    }
  };

  if (service === 'airtime') {
    probe('airtime request body', () =>
      VTU_NG_CONTRACT.buildAirtimeBody({
        providerRequestId: 'probe',
        network: 'MTN',
        phone: '08000000000',
        amountKobo: 10000,
      }),
    );
    if (!VTU_NG_CONTRACT.networkSlug.MTN) gaps.push('network slugs');
  }

  if (service === 'data') {
    if (!VTU_NG_CONTRACT.paths.dataPurchase) gaps.push('data purchase path');
    probe('data request body', () =>
      VTU_NG_CONTRACT.buildDataBody({
        providerRequestId: 'probe',
        network: 'MTN',
        phone: '08000000000',
        planCode: 'probe',
      }),
    );
    probe('data plan parsing', () => VTU_NG_CONTRACT.parseDataPlans({}, 'MTN'));
  }

  if (service === 'electricity') {
    if (!VTU_NG_CONTRACT.paths.electricityPurchase) gaps.push('electricity purchase path');
    probe('electricity verification body', () =>
      VTU_NG_CONTRACT.buildElectricityVerificationBody({
        discoSlug: 'ikedc',
        meterNumber: '1234567890',
        meterType: 'prepaid',
      }),
    );
    probe('electricity purchase body', () =>
      VTU_NG_CONTRACT.buildElectricityBody({
        providerRequestId: 'probe',
        discoSlug: 'ikedc',
        meterNumber: '1234567890',
        meterType: 'prepaid',
        amountNaira: 1000,
      }),
    );
  }

  if (service === 'cable_tv') {
    if (!VTU_NG_CONTRACT.paths.cablePurchase) gaps.push('cable purchase path');
    probe('cable verification body', () =>
      VTU_NG_CONTRACT.buildCableVerificationBody({
        provider: 'dstv',
        smartcardNumber: '1234567890',
      }),
    );
    probe('cable purchase body', () =>
      VTU_NG_CONTRACT.buildCableBody({
        providerRequestId: 'probe',
        provider: 'dstv',
        smartcardNumber: '1234567890',
        subscriptionType: 'change',
        variationCode: 'probe',
      }),
    );
    probe('cable package parsing', () => VTU_NG_CONTRACT.parseCablePackages({ data: [] }));
  }

  return gaps;
}