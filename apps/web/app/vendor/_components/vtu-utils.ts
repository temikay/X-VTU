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