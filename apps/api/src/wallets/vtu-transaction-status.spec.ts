import { decideOutcome, ProviderOutcome } from './vtu-transaction-status';

const d = (s: string, o: ProviderOutcome) => decideOutcome(s, o);

describe('decideOutcome (money moves only on reverseDebit)', () => {
  it('completed from any open state => SUCCESSFUL, no money movement', () => {
    for (const s of ['PENDING', 'PROCESSING', 'REQUIRES_RECONCILIATION']) {
      expect(d(s, 'completed')).toEqual({ action: 'set_status', to: 'SUCCESSFUL', reverseDebit: false });
    }
  });

  it('failed/refunded from open states reverse the debit', () => {
    for (const s of ['PENDING', 'PROCESSING', 'REQUIRES_RECONCILIATION']) {
      expect(d(s, 'failed')).toEqual({ action: 'set_status', to: 'FAILED', reverseDebit: true });
      expect(d(s, 'refunded')).toEqual({ action: 'set_status', to: 'REFUNDED', reverseDebit: true });
    }
  });

  it('failed then refunded (documented sequence) ends REFUNDED; reversal is a ledger-level no-op', () => {
    expect(d('FAILED', 'refunded')).toEqual({ action: 'set_status', to: 'REFUNDED', reverseDebit: true });
  });

  it('out of order: failed after refunded does not downgrade', () => {
    expect(d('REFUNDED', 'failed')).toEqual({ action: 'noop' });
    expect(d('REFUNDED', 'refunded')).toEqual({ action: 'noop' });
  });

  it('NEVER credits after SUCCESSFUL: refund/failed after success is a conflict for humans', () => {
    expect(d('SUCCESSFUL', 'refunded').action).toBe('conflict');
    expect(d('SUCCESSFUL', 'failed').action).toBe('conflict');
    expect(d('SUCCESSFUL', 'cancelled').action).toBe('conflict');
  });

  it('completed after the debit was reversed is a conflict (not silently ignored)', () => {
    for (const s of ['FAILED', 'REFUNDED', 'CANCELLED']) expect(d(s, 'completed').action).toBe('conflict');
  });

  it('duplicate completed is a noop', () => {
    expect(d('SUCCESSFUL', 'completed')).toEqual({ action: 'noop' });
  });

  it('cancelled waits for refunded (no credit yet); refunded afterwards credits', () => {
    expect(d('PROCESSING', 'cancelled')).toEqual({ action: 'set_status', to: 'CANCELLED', reverseDebit: false });
    expect(d('CANCELLED', 'refunded')).toEqual({ action: 'set_status', to: 'REFUNDED', reverseDebit: true });
  });

  it('processing never moves a final state backwards', () => {
    for (const s of ['SUCCESSFUL', 'FAILED', 'REFUNDED', 'CANCELLED', 'PROCESSING']) {
      expect(d(s, 'processing')).toEqual({ action: 'noop' });
    }
    expect(d('REQUIRES_RECONCILIATION', 'processing').action).toBe('set_status');
  });
});
