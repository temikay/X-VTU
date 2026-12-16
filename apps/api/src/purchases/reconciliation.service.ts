import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma.service';
import { AGGREGATOR, MELE_DATA_AGGREGATOR, VtuAggregator, DataOnlyAggregator } from '../aggregators/aggregator.types';
import { WalletsService } from '../wallets/wallets.service';
import { OPEN_STATUSES } from '../wallets/vtu-transaction-status';

type Txn = {
  id: string;
  providerRequestId: string | null;
  createdAt: Date;
  status: string;
};

@Injectable()
export class ReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReconciliationService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallets: WalletsService,
    private readonly config: ConfigService,
    @Inject(AGGREGATOR) private readonly provider: VtuAggregator,
    @Inject(MELE_DATA_AGGREGATOR) private readonly meleDataProvider: DataOnlyAggregator,
  ) {}

  private num(key: string, fallback: number): number {
    const n = Number(this.config.get<string>(key));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  onModuleInit() {
    if (this.config.get<string>('VTU_RECONCILE_ENABLED') === 'false') return;
    const interval = this.num('VTU_RECONCILE_INTERVAL_MS', 60_000);
    this.timer = setInterval(() => void this.runOnce(), interval);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Seconds a transaction must exist before a provider 404 is trusted as "never created". Must exceed the HTTP timeout. */
  get minAgeMs(): number {
    return this.num('VTU_RECONCILE_MIN_AGE_SECONDS', 120) * 1000;
  }

  async runOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let handled = 0;
    try {
      // Transaction lookup does not require airtime contract readiness.

      const now = Date.now();
      const candidates = await this.prisma.vtuTransaction.findMany({
        where: {
          status: { in: [...OPEN_STATUSES, 'CANCELLED'] },
          createdAt: { lte: new Date(now - this.minAgeMs) },
          OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lte: new Date(now - 30_000) } }],
        },
        orderBy: [{ lastVerifiedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
        take: 10,
        select: { id: true, providerRequestId: true, createdAt: true, status: true },
      });

      for (const txn of candidates) {
        await this.reconcileOne(txn).catch((e) =>
          this.logger.error(`Reconcile ${txn.id} failed: ${e?.message ?? e}`),
        );
        handled++;
        await new Promise((r) => setTimeout(r, this.num('VTU_RECONCILE_DELAY_MS', 1000)));
      }
    } finally {
      this.running = false;
    }
    return handled;
  }

  /**
   * Ask the provider what happened, by OUR providerRequestId (documented lookup by idempotency key).
   *  - found     -> apply the provider's outcome (single atomic path)
   *  - 404, LIVE -> documented as "never created": fail + reverse, but only after minAge
   *  - 404, SANDBOX -> sandbox never persists transactions: learn nothing, never reverse
   *  - any lookup error (429, timeout...) -> leave untouched, try again later
   */
  async reconcileOne(txn: Txn): Promise<void> {
    if (!txn.providerRequestId) {
      await this.wallets.touchVerified(
        txn.id,
        'missing_provider_request_id_manual_review',
      );
      this.logger.warn(
        `Transaction ${txn.id} requires manual reconciliation: providerRequestId is missing.`,
      );
    return;
}

    const selectedProvider = txn.providerRequestId.startsWith('MELE-')
      ? this.meleDataProvider
      : this.provider;

    // Sandbox lookups always answer 404, so polling can never resolve anything: skip the call.
    // Set VTU_RECONCILE_IN_SANDBOX=true to force it (not useful with the VTU.ng sandbox).
    if (
      selectedProvider.environment === 'sandbox' &&
      this.config.get<string>('VTU_RECONCILE_IN_SANDBOX') !== 'true'
    ) {
      await this.wallets.touchVerified(txn.id);
      return;
    }

    let lookup;
    try {
      lookup = await selectedProvider.findByRequestId(txn.providerRequestId);
    } catch (error: any) {
      await this.wallets.touchVerified(txn.id, `lookup_failed:${error?.name ?? 'error'}`);
      return;
    }

    if (lookup.kind === 'found') {
      await this.wallets.applyProviderOutcome({
        match: { transactionId: txn.id },
        outcome: lookup.transaction.outcome,
        source: 'RECONCILIATION',
        providerReference: lookup.transaction.providerReference,
        providerResponse: lookup.transaction.raw,
      });
      return;
    }

    if (selectedProvider.environment === 'sandbox') {
      await this.wallets.touchVerified(txn.id, 'sandbox_lookup_404');
      return;
    }

    if (Date.now() - txn.createdAt.getTime() < this.minAgeMs) {
      await this.wallets.touchVerified(txn.id, 'not_found_too_recent');
      return;
    }

    await this.wallets.applyProviderOutcome({
      match: { transactionId: txn.id },
      outcome: 'failed',
      source: 'RECONCILIATION',
      failureReason: 'provider_never_created',
    });
  }
}
