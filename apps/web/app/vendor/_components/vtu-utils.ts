export type Purchase = {
  reference: string;
  serviceType: string;
  network: string | null;
  recipient: string;
  amountNaira: number;
  chargedNaira: number;
  status: string;
  final: boolean;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
  reversedAt: string | null;
  duplicate?: boolean;
};

export const NETWORKS = [
  { value: 'MTN', label: 'MTN' },
  { value: 'GLO', label: 'Glo' },
  { value: 'AIRTEL', label: 'Airtel' },
  { value: 'T2MOBILE', label: 'T2mobile (9mobile)' },
];

export const PHONE_PATTERN = /^0[789][01]\d{8}$/;

export const naira = (n: number) =>
  `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type Tone = 'pending' | 'success' | 'failed';

export const toneOf = (status: string): Tone =>
  status === 'SUCCESSFUL' ? 'success' : status === 'FAILED' || status === 'REFUNDED' ? 'failed' : 'pending';

/** Only SUCCESSFUL is ever shown as success. Anything unconfirmed is shown as pending. */
export function describeStatus(p: Pick<Purchase, 'status' | 'chargedNaira'>): { tone: Tone; title: string; text: string } {
  switch (p.status) {
    case 'SUCCESSFUL':
      return { tone: 'success', title: 'Purchase successful', text: 'The provider has confirmed delivery.' };
    case 'FAILED':
    case 'REFUNDED':
      return {
        tone: 'failed',
        title: 'Purchase failed',
        text: `${naira(p.chargedNaira)} has been returned to your wallet.`,
      };
    case 'CANCELLED':
      return { tone: 'pending', title: 'Cancelled by provider', text: 'Your refund is being processed.' };
    default:
      return {
        tone: 'pending',
        title: 'Pending',
        text: 'Your purchase was sent and is awaiting confirmation. Do not buy again. This page updates automatically.',
      };
  }
}

export async function readError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    const m = data?.message;
    return Array.isArray(m) ? m.join(' ') : typeof m === 'string' ? m : 'Something went wrong.';
  } catch {
    return 'Something went wrong.';
  }
}

/** Ask the shell to re-read the wallet balance (call after any action that moves money). */
export function refreshBalance() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('xv:balance'));
}

export function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
}