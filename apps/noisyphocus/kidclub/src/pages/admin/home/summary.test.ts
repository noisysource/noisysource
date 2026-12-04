import { describe, it, expect } from 'vitest';
import { homeSummary, greeting, waitedSince } from './summary';
import { SubItem, BillRow } from '../subscriptions/model';

const now = new Date(2026, 11, 2, 9, 0);
const sub = (o: Partial<SubItem>): SubItem => ({ id: 'x', _type: 'transport', childName: 'A', status: 'active', createdAt: new Date(2026, 10, 1), ...o });
const bill = (o: Partial<BillRow>): BillRow => ({ id: 'b', familyId: 'f1', status: 'pending', total: 100, periodLabel: '', periodKey: '2026-12', lines: [], ...o } as BillRow);

describe('homeSummary', () => {
  it('lists waiting enrolments oldest first and counts their families once', () => {
    const s = homeSummary([
      sub({ id: 'new', status: 'pending', familyId: 'f1', createdAt: new Date(2026, 11, 2) }),
      sub({ id: 'old', status: 'pending', familyId: 'f1', createdAt: new Date(2026, 11, 1) }),
      sub({ id: 'other', status: 'pending', familyId: 'f2', createdAt: new Date(2026, 11, 1, 12) }),
      sub({ id: 'gone', status: 'cancelled', familyId: 'f3' }),
    ], [], now);
    expect(s.waiting.map((i) => i.id)).toEqual(['old', 'other', 'new']);
    expect(s.waitingFamilies).toBe(2);
  });

  it('counts a child once per service, active subscriptions only', () => {
    const s = homeSummary([
      sub({ id: '1', childId: 'c1' }), sub({ id: '2', childId: 'c1' }), sub({ id: '3', childId: 'c2', status: 'pending' }),
      sub({ id: '4', childId: 'c1', _type: 'study' }), sub({ id: '5', _type: 'study' }), sub({ id: '6', _type: 'study' }),
    ], [], now);
    expect(s.transportChildren).toBe(1);
    expect(s.studyChildren).toBe(3);
  });

  it('adds up what is owed this month, and counts overdue bills of any month', () => {
    const s = homeSummary([], [
      bill({ id: 'a', total: 120.1 }), bill({ id: 'b', total: 80.2, status: 'failed' }), bill({ id: 'c', familyId: 'f2', total: 50, status: 'processing' }),
      bill({ id: 'paid', status: 'paid' }), bill({ id: 'inv', status: 'invoiced' }), bill({ id: 'void', status: 'cancelled' }),
      bill({ id: 'nov', periodKey: '2026-11', dueDate: new Date(2026, 10, 8) }),
      bill({ id: 'later', familyId: 'f3', total: 1, dueDate: new Date(2026, 11, 8) }),
    ], now);
    expect(s.owedThisMonth).toBe(251.3);
    expect(s.owedFamilies).toBe(3);
    expect(s.overdue).toBe(1);
  });
});

describe('greeting and waitedSince', () => {
  it('greets by the hour', () => {
    expect(greeting(new Date(2026, 0, 1, 8))).toBe('Bom dia');
    expect(greeting(new Date(2026, 0, 1, 15))).toBe('Boa tarde');
    expect(greeting(new Date(2026, 0, 1, 21))).toBe('Boa noite');
  });
  it('says how long ago by calendar day', () => {
    expect(waitedSince(new Date(2026, 11, 2, 0, 5), now)).toBe('hoje');
    expect(waitedSince(new Date(2026, 11, 1, 23, 50), now)).toBe('ontem');
    expect(waitedSince(new Date(2026, 10, 28), now)).toBe('há 4 dias');
  });
});
