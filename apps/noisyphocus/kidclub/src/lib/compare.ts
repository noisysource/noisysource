import type { PartyConfig, StudyCenterConfig, TransportationConfig } from '@shared/models';

// Prices for the "compare companies" page (/explorar): what a request would
// cost a month at one company, from that company's own settings. The formulas
// are the enrolment pages' (computeTransportFee and computeStudyFee in
// pages/client/enrollment), for a child that goes every week, before any
// discount: a company's discounts depend on the family (siblings, school) and
// are applied when the family actually signs up there.

export interface TransportRequest { children: number; daysPerWeek: number; tripsPerDay: 1 | 2 }
export interface StudyRequest { children: number; daysPerWeek: number }

/** Weeks in a month the enrolment pages bill a child that goes every week (activeWeeksInPattern('all')). */
const WEEKS_EVERY_WEEK = 4;

const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Monthly transport price, or null when the company hasn't set a price per trip. */
export function transportMonthly(cfg: Partial<TransportationConfig> | null | undefined, r: TransportRequest): number | null {
  const perTrip = positive(cfg?.flatRatePerTrip);
  if (perTrip == null) return null;
  return r.children * r.daysPerWeek * r.tripsPerDay * perTrip * WEEKS_EVERY_WEEK;
}

/** Monthly study room price and the fees paid once, or null when the company hasn't set a price. */
export function studyMonthly(cfg: Partial<StudyCenterConfig> | null | undefined, r: StudyRequest): { monthly: number; oneOff: number } | null {
  const perDay = cfg?.pricePerDayPerWeek != null && cfg?.weeksPerMonth != null
    ? positive(cfg.pricePerDayPerWeek * cfg.weeksPerMonth)
    : positive(cfg?.monthlyPricePerWeekday);
  if (perDay == null) return null;
  const oneOff = ((positive(cfg?.registrationFee) ?? 0) + (positive(cfg?.insuranceFee) ?? 0)) * r.children;
  return { monthly: r.children * r.daysPerWeek * perDay, oneOff };
}

/** The cheapest party a company offers, before IVA (as its price list is), or null when it has none. */
export function partyFrom(cfg: Partial<PartyConfig> | null | undefined): { price: number; name: string; includedKids: number } | null {
  const types = (cfg?.partyTypes ?? []).filter((t) => positive(t.basePrice) != null);
  if (types.length === 0) return null;
  const cheapest = types.reduce((a, b) => (b.basePrice < a.basePrice ? b : a));
  return { price: cheapest.basePrice, name: cheapest.name, includedKids: cheapest.includedKids };
}

export interface Priced<T> { item: T; price: number | null }
/** The same order for every company: with a price before without, cheapest first, then by name. */
export function byPrice<T extends { name: string }>(rows: Priced<T>[]): Priced<T>[] {
  return [...rows].sort((a, b) =>
    Number(a.price == null) - Number(b.price == null)
    || (a.price ?? 0) - (b.price ?? 0)
    || a.item.name.localeCompare(b.item.name, 'pt'));
}
