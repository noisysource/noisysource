import { describe, it, expect } from 'vitest';
import { byPrice, partyFrom, studyMonthly, transportMonthly } from './compare';

describe('transportMonthly', () => {
  it('is trips a week × price per trip × 4 weeks, as the enrolment page bills a child that goes every week', () => {
    // 1 child, 5 days, there and back, 7 € a trip: 10 trips a week.
    expect(transportMonthly({ flatRatePerTrip: 7 }, { children: 1, daysPerWeek: 5, tripsPerDay: 2 })).toBe(280);
    expect(transportMonthly({ flatRatePerTrip: 7 }, { children: 1, daysPerWeek: 5, tripsPerDay: 1 })).toBe(140);
    expect(transportMonthly({ flatRatePerTrip: 8.5 }, { children: 2, daysPerWeek: 3, tripsPerDay: 2 })).toBe(408);
  });
  it('has no price when the company set none', () => {
    for (const cfg of [null, undefined, {}, { flatRatePerTrip: 0 }, { flatRatePerTrip: NaN }]) {
      expect(transportMonthly(cfg, { children: 1, daysPerWeek: 5, tripsPerDay: 2 })).toBeNull();
    }
  });
});

describe('studyMonthly', () => {
  it('uses the rate per day and week when the company set it, as the enrolment page does', () => {
    // 6 € a day × 4 weeks = 24 € per weekday a month; 5 weekdays = 120 €.
    expect(studyMonthly({ pricePerDayPerWeek: 6, weeksPerMonth: 4, monthlyPricePerWeekday: 99 }, { children: 1, daysPerWeek: 5 }))
      .toEqual({ monthly: 120, oneOff: 0 });
  });
  it('falls back to the monthly price per weekday', () => {
    expect(studyMonthly({ monthlyPricePerWeekday: 25 }, { children: 2, daysPerWeek: 3 })).toEqual({ monthly: 150, oneOff: 0 });
  });
  it('adds up what is paid once, per child', () => {
    expect(studyMonthly({ monthlyPricePerWeekday: 25, registrationFee: 30, insuranceFee: 12 }, { children: 2, daysPerWeek: 1 }))
      .toEqual({ monthly: 50, oneOff: 84 });
  });
  it('has no price when the company set none', () => {
    expect(studyMonthly({}, { children: 1, daysPerWeek: 5 })).toBeNull();
    expect(studyMonthly(null, { children: 1, daysPerWeek: 5 })).toBeNull();
  });
});

describe('partyFrom', () => {
  it('is the cheapest party type', () => {
    const cfg = { partyTypes: [
      { id: 'a', name: 'Completa', description: '', basePrice: 180, includedKids: 12, pricePerExtraChild: 12 },
      { id: 'b', name: 'Simples', description: '', basePrice: 120, includedKids: 10, pricePerExtraChild: 10 },
      { id: 'c', name: 'Sem preço', description: '', basePrice: 0, includedKids: 10, pricePerExtraChild: 10 },
    ], extras: [] };
    expect(partyFrom(cfg)).toEqual({ price: 120, name: 'Simples', includedKids: 10 });
  });
  it('is nothing when the company has no party types', () => {
    expect(partyFrom({ partyTypes: [], extras: [] })).toBeNull();
    expect(partyFrom(null)).toBeNull();
  });
});

describe('byPrice', () => {
  it('orders every company the same way: priced first, cheapest first, then by name', () => {
    const rows = [
      { item: { name: 'Zebra' }, price: 100 },
      { item: { name: 'Sem preço' }, price: null },
      { item: { name: 'Arco-Íris da Pequenada' }, price: 280 },
      { item: { name: 'Abelha' }, price: 100 },
    ];
    expect(byPrice(rows).map((r) => r.item.name)).toEqual(['Abelha', 'Zebra', 'Arco-Íris da Pequenada', 'Sem preço']);
  });
});
