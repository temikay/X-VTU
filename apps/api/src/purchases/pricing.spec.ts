import { priceFromFace } from './pricing';

describe('priceFromFace', () => {
  it('defaults to face value, never below 1 kobo, integer kobo only', () => {
    expect(priceFromFace(10000, 0)).toEqual({ wholesaleCostKobo: 10000, sellingPriceKobo: 10000 });
    expect(priceFromFace(10000, 150)).toEqual({ wholesaleCostKobo: 9850, sellingPriceKobo: 10000 });
    expect(Number.isInteger(priceFromFace(9999, 150).wholesaleCostKobo)).toBe(true);
  });
  it('rejects bad inputs and absurd discounts', () => {
    expect(() => priceFromFace(0, 0)).toThrow();
    expect(() => priceFromFace(1.5, 0)).toThrow();
    expect(() => priceFromFace(10000, -1)).toThrow();
    expect(() => priceFromFace(10000, 2001)).toThrow();
  });
});
