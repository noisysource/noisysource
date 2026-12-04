import { describe, it, expect } from 'vitest';
import { FEATURES, SERVICE_FEATURES, featureState, isFeatureId } from '@shared/lib/features';
import { brandFrom, isTenantId } from '@shared/lib/tenant';
import { partyFrom, studyMonthly, transportMonthly } from '../../lib/compare';
import { SAMPLE_COMPANIES, sampleConfig } from './sampleCompanies';

const on = (c: (typeof SAMPLE_COMPANIES)[number]) => featureState({ allowed: c.allowed, enabled: c.enabled ?? c.allowed }, false).on;

describe('the sample companies', () => {
  it('are well formed, invented, and never given what needs accounts of their own', () => {
    expect(new Set(SAMPLE_COMPANIES.map((c) => c.id)).size).toBe(SAMPLE_COMPANIES.length);
    for (const c of SAMPLE_COMPANIES) {
      expect(isTenantId(c.id)).toBe(true);
      expect(c.id).not.toBe('arcoiris');
      expect(c.email.endsWith('.example')).toBe(true);
      for (const f of [...c.allowed, ...(c.enabled ?? [])]) {
        expect(isFeatureId(f)).toBe(true);
        expect(FEATURES[f].ownAccounts).toBe(false);
      }
      for (const f of c.enabled ?? []) expect(c.allowed).toContain(f);
      expect(brandFrom(c.id, { ...c, demo: true })).toMatchObject({ name: c.name, city: c.city, description: c.description, demo: true });
    }
  });
  it('cover what there is to test: every service by at least two, one with everything, several with one', () => {
    for (const s of SERVICE_FEATURES) expect(SAMPLE_COMPANIES.filter((c) => on(c).includes(s)).length).toBeGreaterThanOrEqual(2);
    const services = (c: (typeof SAMPLE_COMPANIES)[number]) => on(c).filter((f) => SERVICE_FEATURES.includes(f));
    expect(SAMPLE_COMPANIES.some((c) => services(c).length === SERVICE_FEATURES.length)).toBe(true);
    expect(SAMPLE_COMPANIES.filter((c) => services(c).length === 1).length).toBeGreaterThanOrEqual(2);
    // one has a service in its plan that it switched off
    expect(SAMPLE_COMPANIES.some((c) => c.allowed.includes('transport') && !on(c).includes('transport'))).toBe(true);
  });
  it('give each a price the compare page can read, from settings built on Arco-Íris\'s', () => {
    const base = { flatRatePerTrip: 7, weeksPerMonth: 4, pricePerDayPerWeek: 6, schedule: 'kept' };
    const request = { children: 1, daysPerWeek: 5, tripsPerDay: 2 as const };
    const prices = SAMPLE_COMPANIES.filter((c) => on(c).includes('transport'))
      .map((c) => [c.name, transportMonthly(sampleConfig(c, 'transportation', base), request)]);
    expect(prices).toEqual([['Girassol Kids', 260], ['Rota Júnior', 340], ['Trilho Seguro', null], ['Mundo dos Pequenos', 290]]);

    const sabios = SAMPLE_COMPANIES.find((c) => c.id === 'pequenos-sabios')!;
    const study = sampleConfig(sabios, 'studyCenter', base)!;
    expect(study.schedule).toBe('kept'); // the rest of Arco-Íris's settings stays
    expect(studyMonthly(study, { children: 1, daysPerWeek: 5 })).toEqual({ monthly: 95, oneOff: 40 });

    const lua = SAMPLE_COMPANIES.find((c) => c.id === 'festa-na-lua')!;
    expect(partyFrom(sampleConfig(lua, 'party', { extras: [{ id: 'x' }] }) as never)).toMatchObject({ price: 110, name: 'Animação em Casa' });
  });
  it('give no settings for a service a company does not have', () => {
    const rota = SAMPLE_COMPANIES.find((c) => c.id === 'rota-junior')!;
    expect(sampleConfig(rota, 'studyCenter', { x: 1 })).toBeNull();
    expect(sampleConfig(rota, 'party', { x: 1 })).toBeNull();
    expect(sampleConfig(rota, 'schoolCalendar', { x: 1 })).toEqual({ x: 1 });
    expect(sampleConfig(rota, 'schoolCalendar', undefined)).toBeNull();
  });
});
