/**
 * Internal VtuTransaction.status values. Stored as strings (no enum migration).
 *
 * PENDING                 debit + row created, provider not yet called
 * PROCESSING              provider call started / provider accepted, awaiting final outcome
 * SUCCESSFUL              provider confirmed `completed`
 * FAILED                  provider confirmed failure (or definitively rejected the request); debit reversed
 * CANCELLED               provider cancelled; waiting for `refunded`
 * REFUNDED                provider refunded; debit reversed
 * REQUIRES_RECONCILIATION outcome unknown (timeout etc.). NEVER auto-refunded until the provider is asked.
 */
export const VtuStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SUCCESSFUL: 'SUCCESSFUL',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
  REQUIRES_RECONCILIATION: 'REQUIRES_RECONCILIATION',
} as const;

export type VtuStatusValue = (typeof VtuStatus)[keyof typeof VtuStatus];

/** Provider outcomes, normalised from VTU.ng statuses (processing/completed/failed/refunded/cancelled). */
export type ProviderOutcome =
  | 'processing'
  | 'completed'
  | 'failed'
  | 'refunded'
  | 'cancelled';

/** Statuses from which the provider outcome is still open. */
export const OPEN_STATUSES: readonly string[] = [
  VtuStatus.PENDING,
  VtuStatus.PROCESSING,
  VtuStatus.REQUIRES_RECONCILIATION,
];

export type OutcomeDecision =
  | { action: 'noop' }
  | { action: 'set_status'; to: VtuStatusValue; reverseDebit: boolean }
  /** Provider says X but our books say something incompatible: never move money, flag for humans. */
  | { action: 'conflict'; reason: string };

/**
 * Pure decision table. Money moves only on `reverseDebit: true`.
 * - Never downgrades a final state, never auto-credits after SUCCESSFUL.
 */
export function decideOutcome(
  current: string,
  outcome: ProviderOutcome,
): OutcomeDecision {
  const open = OPEN_STATUSES.includes(current);

  switch (outcome) {
    case 'processing':
      if (current === VtuStatus.PENDING || current === VtuStatus.REQUIRES_RECONCILIATION) {
        return { action: 'set_status', to: VtuStatus.PROCESSING, reverseDebit: false };
      }
      return { action: 'noop' };

    case 'completed':
      if (open) return { action: 'set_status', to: VtuStatus.SUCCESSFUL, reverseDebit: false };
      if (current === VtuStatus.SUCCESSFUL) return { action: 'noop' };
      return {
        action: 'conflict',
        reason: `Provider reports completed but local status is ${current} (debit may already be reversed).`,
      };

    case 'failed':
      if (open) return { action: 'set_status', to: VtuStatus.FAILED, reverseDebit: true };
      if (current === VtuStatus.CANCELLED) {
        return { action: 'set_status', to: VtuStatus.FAILED, reverseDebit: true };
      }
      if (current === VtuStatus.FAILED || current === VtuStatus.REFUNDED) return { action: 'noop' };
      return {
        action: 'conflict',
        reason: `Provider reports failed but local status is ${current}.`,
      };

    case 'refunded':
      if (open || current === VtuStatus.FAILED || current === VtuStatus.CANCELLED) {
        return { action: 'set_status', to: VtuStatus.REFUNDED, reverseDebit: true };
      }
      if (current === VtuStatus.REFUNDED) return { action: 'noop' };
      return {
        action: 'conflict',
        reason: `Provider reports refunded but local status is ${current}; no automatic wallet credit.`,
      };

    case 'cancelled':
      if (open) return { action: 'set_status', to: VtuStatus.CANCELLED, reverseDebit: false };
      if (current === VtuStatus.CANCELLED || current === VtuStatus.FAILED || current === VtuStatus.REFUNDED) {
        return { action: 'noop' };
      }
      return {
        action: 'conflict',
        reason: `Provider reports cancelled but local status is ${current}.`,
      };
  }
}
