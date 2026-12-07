import { parseTransactionObject } from './vtu-ng.provider';

describe('provider payload sanitising (tokens and PINs must never be stored)', () => {
  it('removes nested delivery secrets such as metadata.electricity_token', () => {
    const t = parseTransactionObject({
      transaction: {
        id: 'x',
        reference: 'SBXELEC1',
        status: { value: 'completed', is_final: true },
        description: 'Electricity - IKEDC (12345671234)',
        metadata: { bill_type: 'Electricity', meter_number: '12345671234', electricity_token: '1111-2222-3333-4444', units: '12.5' },
        epin_cards: [{ serial: 'S1', pin: '9999' }],
        education_exam_pins: { pin: '123', serial: '456' },
      },
    });
    const json = JSON.stringify(t.raw);
    expect(json).not.toMatch(/1111-2222|9999|electricity_token|"pin"|epin_cards|education_exam_pins/);
    expect(json).toMatch(/meter_number/);
    expect(json).toMatch(/units/);
  });
});