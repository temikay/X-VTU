export type DetectedNetwork = 'MTN' | 'GLO' | 'AIRTEL' | 'T2MOBILE';

const PREFIX_TO_NETWORK: Readonly<Record<string, DetectedNetwork>> = {
  // MTN
  '07025': 'MTN',
  '07026': 'MTN',
  '0703': 'MTN',
  '0704': 'MTN',
  '0706': 'MTN',
  '0707': 'MTN',
  '0803': 'MTN',
  '0806': 'MTN',
  '0810': 'MTN',
  '0813': 'MTN',
  '0814': 'MTN',
  '0816': 'MTN',
  '0903': 'MTN',
  '0906': 'MTN',
  '0910': 'MTN',
  '0913': 'MTN',
  '0916': 'MTN',

  // Airtel
  '0701': 'AIRTEL',
  '0708': 'AIRTEL',
  '0802': 'AIRTEL',
  '0808': 'AIRTEL',
  '0812': 'AIRTEL',
  '0901': 'AIRTEL',
  '0902': 'AIRTEL',
  '0904': 'AIRTEL',
  '0907': 'AIRTEL',
  '0911': 'AIRTEL',
  '0912': 'AIRTEL',

  // Globacom
  '0705': 'GLO',
  '0805': 'GLO',
  '0807': 'GLO',
  '0811': 'GLO',
  '0815': 'GLO',
  '0905': 'GLO',
  '0915': 'GLO',

  // 9mobile / T2
  '0809': 'T2MOBILE',
  '0817': 'T2MOBILE',
  '0818': 'T2MOBILE',
  '0908': 'T2MOBILE',
  '0909': 'T2MOBILE',
};

export function detectNigerianNetwork(phone: string): DetectedNetwork | null {
  const digits = phone.replace(/\D/g, '');

  let nationalNumber = digits;

  if (digits.startsWith('234') && digits.length === 13) {
    nationalNumber = `0${digits.slice(3)}`;
  } else if (digits.length === 10 && /^[789]/.test(digits)) {
    nationalNumber = `0${digits}`;
  }

  if (nationalNumber.length < 4 || !nationalNumber.startsWith('0')) {
    return null;
  }

  // Match the longest prefix first (e.g. 07025 before 0702).
  for (let length = 5; length >= 4; length--) {
    const network = PREFIX_TO_NETWORK[nationalNumber.slice(0, length)];
    if (network) return network;
  }

  return null;
}