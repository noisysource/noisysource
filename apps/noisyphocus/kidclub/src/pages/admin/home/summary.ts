import { SubItem, BillRow } from '../subscriptions/model';

/** Bills a family still owes: not paid, not cancelled. */
const OWED = ['pending', 'processing', 'failed'];

export interface HomeSummary {
  /** Enrolments waiting for the company's answer, oldest first. */
  waiting: SubItem[];
  /** Families behind those enrolments (an enrolment with no family counts as its own). */
  waitingFamilies: number;
  /** Children with an active subscription, per service (a child with two transport subscriptions counts once). */
  transportChildren: number;
  studyChildren: number;
  /** What is still owed on this month's bills, and by how many families. */
  owedThisMonth: number;
  owedFamilies: number;
  /** Bills owed whose due date has passed, any month. */
  overdue: number;
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const childKey = (i: SubItem) => i.childId || `sub:${i.id}`;

/** The numbers on the admin home ("Hoje"), from what the families page already loads. */
export function homeSummary(items: SubItem[], bills: BillRow[], now: Date): HomeSummary {
  const waiting = items.filter((i) => i.status === 'pending').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const active = items.filter((i) => i.status === 'active');
  const children = (type: SubItem['_type']) => new Set(active.filter((i) => i._type === type).map(childKey)).size;
  const owed = bills.filter((b) => OWED.includes(b.status));
  const thisMonth = owed.filter((b) => b.periodKey === monthKey(now));
  return {
    waiting,
    waitingFamilies: new Set(waiting.map((i) => i.familyId || `sub:${i.id}`)).size,
    transportChildren: children('transport'),
    studyChildren: children('study'),
    owedThisMonth: Math.round(thisMonth.reduce((s, b) => s + b.total, 0) * 100) / 100,
    owedFamilies: new Set(thisMonth.map((b) => b.familyId || `bill:${b.id}`)).size,
    overdue: owed.filter((b) => b.dueDate && b.dueDate.getTime() < now.getTime()).length,
  };
}

/** "Bom dia", "Boa tarde" or "Boa noite", by the hour. */
export function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite';
}

/** "hoje", "ontem" or "há N dias", for how long a family has waited. */
export function waitedSince(created: Date, now: Date): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.max(0, Math.round((day(now) - day(created)) / 86_400_000));
  return days === 0 ? 'hoje' : days === 1 ? 'ontem' : `há ${days} dias`;
}
