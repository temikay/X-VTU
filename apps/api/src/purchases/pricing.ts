/**
 * ============================================================================
 *  PRICING POLICY  >>> INPUT REQUIRED (decision for you, not the provider)
 * ============================================================================
 * `wholesaleCostKobo` = what the VENDOR'S WALLET is debited.
 * `sellingPriceKobo`  = what the vendor sells for (used for the vendor's profit report).
 *
 * Until you decide X-VTU's own margin, this uses face value / catalogue price with an
 * optional discount in basis points, configured by env (default 0 = vendor pays full price):
 *
 *   VTU_AIRTIME_WHOLESALE_DISCOUNT_BPS   e.g. 150  => vendor pays 98.5% of face value
 *   VTU_DATA_WHOLESALE_DISCOUNT_BPS
 *
 * SAFETY: do not set a discount larger than the discount VTU.ng actually gives X-VTU,
 * or every sale loses money. Confirm what the provider debits per sale (the `amount` /
 * `fee` / `net_amount` fields) before setting these.
 */
export interface Pricing {
  wholesaleCostKobo: number;
  sellingPriceKobo: number;
}

export function priceFromFace(faceKobo: number, discountBps: number): Pricing {
  if (!Number.isSafeInteger(faceKobo) || faceKobo <= 0) throw new Error('Invalid face value.');
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 2000) {
    throw new Error('Discount basis points must be an integer between 0 and 2000.');
  }
  const discount = Math.floor((faceKobo * discountBps) / 10000);
  return { wholesaleCostKobo: faceKobo - discount, sellingPriceKobo: faceKobo };
}
