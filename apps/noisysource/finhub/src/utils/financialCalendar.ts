// FinHub's financial calendar (decided 2026-11-27): the dates that involve money, FinHub their
// master. Plans he makes here (days off, trips) and the money dates the book already knows
// (client payments due, payslips and their taxes, subscriptions, loan instalments) in one list.
// Atlas writes the plans to a "FinHub" Google calendar and shows all of it beside his other
// calendars; FinHub shows only this. Pure.

import type { EmploymentContract, LedgerTransaction } from '../types/finance';
import { addMonths, projectedPayroll } from './financeMath';
import { addDays, endDateOf, projectContract, type ClientContract, type ContractHandover, type DayOff, type DayOffKind } from './clientContracts';

export type TripStatus = 'planned' | 'booked' | 'done' | 'cancelled';
export type TripCostKind = 'flight' | 'hotel' | 'per_diem' | 'transport' | 'other';

/** A cost the trip is expected to bring: an invoice to come, or the per diem in a salary. */
export interface TripCost {
  kind: TripCostKind;
  label: string;
  amount: number;
}

export interface Trip {
  id: string;
  userId: string;
  /** Who pays (the company, for a business trip). */
  entityId: string;
  title: string;
  destination: string;
  /** YYYY-MM-DD, both days included. */
  startDate: string;
  endDate: string;
  traveller: string;
  status: TripStatus;
  /** Per day away, paid with the next salary. */
  perDiemDaily: number;
  /** Days of per diem (usually every day of the trip). */
  perDiemDays: number;
  costs: TripCost[];
  notes: string;
}

export type CalendarKind = 'day_off' | 'trip' | 'per_diem' | 'payment_in' | 'payslip' | 'tax' | 'subscription' | 'loan' | 'bank';

export interface CalendarItem {
  /** Stable across reads: Atlas keys its Google events on it. */
  key: string;
  kind: CalendarKind;
  /** YYYY-MM-DD. */
  date: string;
  /** The last day, for something that spans days (YYYY-MM-DD, included). */
  endDate?: string;
  title: string;
  /** Money in (+) or out (−), when there is any. */
  amount?: number;
  /** Expected, not yet seen on the bank: worked out from a contract, a subscription, a loan. */
  projected?: boolean;
  /**
   * Expected in a period the statements already cover, but not found on them (29/11): the bank is
   * the truth there, so it doesn't count in the balance. A late payment, a wrong amount, or an
   * expectation to fix.
   */
  missing?: boolean;
  /** A plan he makes in FinHub (days off, trips): these go to his Google Calendar. */
  plan: boolean;
  /** Whose money it is (none for days off and trips themselves). */
  entityId?: string;
  /** With withBalance: the balance after this movement. */
  balance?: number;
  /** When it was due, if the bank paid it on another day (1/12): `date` is the day it was paid. */
  dueDate?: string;
  /** What was expected, when the bank paid it (2/12): `amount` is then what the bank shows. */
  expected?: number;
  /** The plan's running balance (2/12): the planned amounts, and the bank's for what wasn't planned. */
  planBalance?: number;
  /** The real bank movement it turned out to be (once the statements are in): its date and amount win. */
  actual?: { transactionId: string; date: string; amount: number; description: string; link: string };
  /** What a summed line is made of (one payment the bank makes for several people): shown when it's opened. */
  parts?: CalendarPart[];
}

/** One piece of a summed line: whose it is and how much (out is negative, like the line). */
export interface CalendarPart {
  label: string;
  amount: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const monthDays = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** The day in a month, kept within it (the 31st in February is the 28th). */
const dayIn = (month: string, day: number) => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(Math.min(Math.max(1, day), monthDays(y, m)))}`;
};
const monthsBetween = (from: string, to: string) => {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number);
  for (let i = 0; i < 60; i += 1) {
    const mo = `${y}-${pad(m)}`;
    if (mo > to.slice(0, 7)) break;
    out.push(mo);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
};
const lastDay = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(monthDays(y, m))}`;
};

const KIND_TITLE: Record<DayOff['kind'], string> = { vacation: 'Vacation', day_off: 'Day off', client_closure: 'Client closure', public_holiday: 'Public holiday' };

/** Consecutive days off of the same kind and label, as one span (weekends don't break it). */
export const dayOffSpans = (days: readonly DayOff[]): CalendarItem[] => {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const out: CalendarItem[] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    const title = d.label ? `${KIND_TITLE[d.kind]}: ${d.label}` : KIND_TITLE[d.kind];
    const gapOk = last && last.title === title && (() => {
      // The next day, or across a weekend.
      for (let n = 1, x = last.endDate ?? last.date; n <= 3; n += 1) {
        x = addDays(x, 1);
        if (x === d.date) return true;
        const wd = new Date(`${x}T00:00:00Z`).getUTCDay();
        if (wd !== 0 && wd !== 6) return false;
      }
      return false;
    })();
    if (last && gapOk) last.endDate = d.date;
    else out.push({ key: `dayoff:${d.date}:${d.kind}`, kind: 'day_off', date: d.date, endDate: d.date, title, plan: true });
  }
  return out;
};

/** A trip's per diem: daily × days. */
export const perDiemOf = (t: Trip) => Math.round((t.perDiemDaily || 0) * (t.perDiemDays || 0) * 100) / 100;

export const financialCalendar = (input: {
  readonly from: string;
  readonly to: string;
  readonly today: string;
  readonly daysOff?: readonly DayOff[];
  readonly trips?: readonly Trip[];
  readonly contracts?: readonly ClientContract[];
  readonly handovers?: readonly ContractHandover[];
  /** Months without a payslip get the contract's pay, projected; the owner's pay also lands in his household. */
  readonly employmentContracts?: readonly EmploymentContract[];
  /** The bank's movements (from the statements): each money item is matched to its real one. */
  readonly transactions?: readonly LedgerTransaction[];
  /** Whose each account is: a movement with no company takes its account's. */
  readonly accounts?: readonly { id: string; entityId: string }[];
  readonly payslips?: readonly { id: string; entityId?: string; contractId?: string; employeeName: string; payDate: string; taxDueDate: string; netPay: number; employeeWithholdings: number; employerTaxes: number }[];
  readonly subscriptions?: readonly { id: string; entityId?: string; paidByEntityId?: string; active?: boolean; name: string; amount: number; frequency: string; billingDay: number; billingMonth: number; status?: string }[];
  readonly loans?: readonly { id: string; entityId?: string; name: string; monthlyPayment: number; dueDay: number; maturityDate: string; status?: string }[];
}): CalendarItem[] => {
  // With statements, the items around the view are worked out too (6 weeks either side): a payment
  // the bank made early or late (January's Malt, paid on 30 December) still finds its item, and
  // shows in the month it was really paid (1/12).
  const shift = input.transactions?.length ? SHIFT_DAYS : 0;
  const view = { from: input.from, to: input.to };
  const from = addDays(view.from, -shift);
  const to = addDays(view.to, shift);
  const inRange = (i: CalendarItem) => (i.endDate ?? i.date) >= from && i.date <= to;
  const items: CalendarItem[] = [...dayOffSpans(input.daysOff ?? [])];

  for (const t of input.trips ?? []) {
    if (t.status === 'cancelled') continue;
    items.push({ key: `trip:${t.id}`, kind: 'trip', date: t.startDate, endDate: t.endDate, title: `Trip: ${t.title}${t.destination ? ` (${t.destination})` : ''}`, plan: true });
    const perDiem = perDiemOf(t);
    // Paid with the salary of the month the trip ends.
    if (perDiem > 0) items.push({ key: `perdiem:${t.id}`, kind: 'per_diem', date: lastDay(t.endDate.slice(0, 7)), title: `Per diem for ${t.title} (${t.traveller || 'salary'})`, amount: -perDiem, plan: false, entityId: t.entityId });
  }

  for (const c of input.contracts ?? []) {
    const mine = (input.handovers ?? []).filter((h) => h.contractId === c.id);
    for (const h of mine) items.push({ key: `payin:${h.id}`, kind: 'payment_in', date: h.expectedPayDate, title: `${c.clientName} pays ${h.month}`, amount: h.amount, plan: false, entityId: c.entityId });
    // Months not handed over yet: handed over on the 1st of the next month, paid N days later.
    if (!c.active) continue;
    const p = projectContract(c, input.handovers ?? [], input.daysOff ?? [], input.today);
    for (const m of p.months) {
      if (m.plannedDays <= 0) continue;
      const handOver = addDays(lastDay(m.month), 1);
      items.push({ key: `payin:${c.id}:${m.month}`, kind: 'payment_in', date: addDays(handOver, c.paymentTermsDays || 0), title: `${c.clientName} pays ${m.month} (${m.plannedDays} days, projected)`, amount: m.amount, projected: true, plan: false, entityId: c.entityId });
    }
    const end = p.projectedEnd ?? endDateOf(c);
    items.push({ key: `contractend:${c.id}`, kind: 'payment_in', date: end, title: `${c.clientName}: ${p.projectedEnd ? 'the days run out' : 'the period ends'}`, projected: true, plan: false });
  }

  const employment = input.employmentContracts ?? [];
  const ownerHome = (contractId?: string) => {
    const c = employment.find((x) => x.id === contractId);
    return c?.isOwnerIncome ? c.personalEntityId || '' : '';
  };
  for (const s of input.payslips ?? []) {
    if (s.payDate) items.push({ key: `pay:${s.id}`, kind: 'payslip', date: s.payDate, title: `Salary: ${s.employeeName}`, amount: -s.netPay, plan: false, entityId: s.entityId });
    const home = ownerHome(s.contractId);
    if (s.payDate && home) items.push({ key: `payin-salary:${s.id}`, kind: 'payslip', date: s.payDate, title: `Salary in: ${s.employeeName}`, amount: s.netPay, plan: false, entityId: home });
    if (s.taxDueDate) {
      const withheld = s.employeeWithholdings || 0;
      const employer = s.employerTaxes || 0;
      items.push({
        key: `tax:${s.id}`, kind: 'tax', date: s.taxDueDate, title: `IRS and Social Security: ${s.employeeName}`, amount: -(withheld + employer), plan: false, entityId: s.entityId,
        parts: [{ label: 'Withheld from the pay (IRS + Social Security)', amount: -withheld }, { label: "Employer's Social Security", amount: -employer }].filter((x) => x.amount !== 0),
      });
    }
  }

  // Pay from the contracts for months without a payslip (from the month before, for its taxes).
  // Salaries are one transfer each; the bank pays the meal cards, Social Security and IRS once
  // per company and date, so those are summed the same way (and so they match the statement).
  const together = new Map<string, CalendarItem & { people: number }>();
  const add = (key: string, base: Omit<CalendarItem, 'amount'>, amount: number, parts: readonly CalendarPart[]) => {
    if (!(amount > 0)) return;
    const pieces = parts.filter((x) => x.amount > 0).map((x) => ({ label: x.label, amount: -x.amount }));
    const was = together.get(key);
    if (was) {
      was.amount = Math.round(((was.amount ?? 0) - amount) * 100) / 100;
      was.people += 1;
      was.parts = [...(was.parts ?? []), ...pieces];
    } else together.set(key, { ...base, amount: -amount, people: 1, parts: pieces });
  };
  for (const p of projectedPayroll(employment, input.payslips ?? [], monthsBetween(addMonths(from.slice(0, 7), -1), to), { monthBefore: true })) {
    items.push({ key: `projpay:${p.key}`, kind: 'payslip', date: p.payDate, title: `Salary: ${p.employeeName}`, amount: -p.cashToBank, projected: true, plan: false, entityId: p.entityId });
    if (p.personalEntityId) items.push({ key: `projin:${p.key}`, kind: 'payslip', date: p.payDate, title: `Salary in: ${p.employeeName}`, amount: p.cashToBank, projected: true, plan: false, entityId: p.personalEntityId });
    add(`meal:${p.entityId}:${p.payDate}`, { key: `projmeal:${p.entityId}:${p.monthKey}`, kind: 'payslip', date: p.payDate, title: 'Meal cards', projected: true, plan: false, entityId: p.entityId }, p.mealCard, [{ label: p.employeeName, amount: p.mealCard }]);
    add(`ss:${p.entityId}:${p.taxDueDate}`, { key: `projss:${p.entityId}:${p.monthKey}`, kind: 'tax', date: p.taxDueDate, title: `Social Security for ${p.monthKey}`, projected: true, plan: false, entityId: p.entityId }, p.socialSecurity, [
      { label: `${p.employeeName} · withheld`, amount: p.employeeSs },
      { label: `${p.employeeName} · employer`, amount: p.employerSs },
    ]);
    add(`irs:${p.entityId}:${p.taxDueDate}`, { key: `projirs:${p.entityId}:${p.monthKey}`, kind: 'tax', date: p.taxDueDate, title: `IRS withheld for ${p.monthKey}`, projected: true, plan: false, entityId: p.entityId }, p.irs, [{ label: p.employeeName, amount: p.irs }]);
  }
  for (const { people, ...i } of together.values()) items.push({ ...i, title: `${i.title} (${people} ${people === 1 ? 'person' : 'people'})` });

  for (const s of input.subscriptions ?? []) {
    if (s.active === false || (s.status && s.status !== 'active')) continue;
    for (const m of monthsBetween(from, to)) {
      if (s.frequency === 'annual' && Number(m.slice(5)) !== s.billingMonth) continue;
      // The money leaves whoever pays it (a household card can pay a company's subscription).
      items.push({ key: `sub:${s.id}:${m}`, kind: 'subscription', date: dayIn(m, s.billingDay), title: s.name, amount: -s.amount, plan: false, entityId: s.paidByEntityId || s.entityId });
    }
  }

  for (const l of input.loans ?? []) {
    if (l.status && l.status !== 'active') continue;
    for (const m of monthsBetween(from, to)) {
      const date = dayIn(m, l.dueDay);
      if (l.maturityDate && date > l.maturityDate) continue;
      items.push({ key: `loan:${l.id}:${m}`, kind: 'loan', date, title: l.name, amount: -l.monthlyPayment, plan: false, entityId: l.entityId });
    }
  }

  const sorted = items.filter(inRange).sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  if (!input.transactions?.length) return sorted.map(expected);
  // The real dates can reorder them.
  const inView = (i: CalendarItem) => (i.endDate ?? i.date) >= view.from && i.date <= view.to;
  return withActuals(sorted, input.transactions, { ...view, accounts: input.accounts }).filter(inView).sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
};

/** How far from its due date a payment can still be matched to its item, when the names agree. */
export const SHIFT_DAYS = 45;

const words = (s: string) => new Set(s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w)));
/** The item and the movement name the same thing: a shared word ("Malt" and "DD MALT COMMUNITY"). */
const sameName = (title: string, description: string) => {
  const d = words(description);
  return [...words(title)].some((w) => d.has(w));
};

const daysApart = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/** An expected money item not (yet) on the bank reads as projected, whatever made it. */
const expected = (i: CalendarItem): CalendarItem => (typeof i.amount === 'number' && !i.plan && !i.actual && !i.key.startsWith('pay:') && !i.key.startsWith('tax:') ? { ...i, projected: true } : i);

/**
 * Connects the dots once the statements are in. Up to the last statement of each company the
 * bank is the truth; after it, the projection:
 * - each expected money item finds its bank movement (the same company, money the same way, the
 *   amount within 3% or €1, the date within 7 days; the closest) and shows that one's date and
 *   amount; each movement is used once. Then, for those still unmatched, up to SHIFT_DAYS away
 *   when the names share a word or the amount is exact (paid early or late; `dueDate` keeps when
 *   it was due);
 * - an expected item the statements should have shown and don't is `missing` (out of the balance);
 * - every movement nothing expected is shown as itself (kind `bank`), so the month adds up to the
 *   statement.
 */
export const withActuals = (
  items: readonly CalendarItem[],
  txs: readonly LedgerTransaction[],
  opts: { readonly from?: string; readonly to?: string; readonly accounts?: readonly { id: string; entityId: string }[] } = {},
): CalendarItem[] => {
  const accountEntity = new Map((opts.accounts ?? []).map((a) => [a.id, a.entityId]));
  // The ledger keeps amounts positive and the way the money went in the type (the reconciliation's
  // rule: income is money in, everything else money out). The calendar's are signed.
  const signed = (t: LedgerTransaction) => (t.type === 'income' ? Math.abs(Number(t.amount)) : -Math.abs(Number(t.amount)));
  const entityOf = (t: LedgerTransaction) => t.entityId || accountEntity.get(t.accountId) || '';
  // How far each company's statements go (and all of them, for an item with no company).
  const covered = new Map<string, string>();
  let coveredAll = '';
  for (const t of txs) {
    const e = entityOf(t);
    if (t.date > (covered.get(e) ?? '')) covered.set(e, t.date);
    if (t.date > coveredAll) coveredAll = t.date;
  }
  const taken = new Set<string>();
  const money = (i: CalendarItem) => typeof i.amount === 'number' && !i.plan;
  const candidates = (i: CalendarItem, days: number, also: (t: LedgerTransaction) => boolean) => {
    const want = i.amount ?? 0;
    return txs
      .filter((t) => !taken.has(t.id) && (!i.entityId || entityOf(t) === i.entityId) && Math.sign(signed(t)) === Math.sign(want) && Math.abs(signed(t) - want) <= Math.max(1, Math.abs(want) * 0.03) && daysApart(t.date, i.date) <= days && also(t))
      .sort((a, b) => Math.abs(signed(a) - want) - Math.abs(signed(b) - want) || daysApart(a.date, i.date) - daysApart(b.date, i.date))[0];
  };
  // First the payments within a week of their date; then, for what's left, one up to six weeks
  // away, when it names the same thing or is the exact amount (1/12: paid early or late).
  const found = new Map<string, LedgerTransaction>();
  for (const i of items) {
    if (!money(i)) continue;
    const t = candidates(i, 7, () => true);
    if (t) {
      taken.add(t.id);
      found.set(i.key, t);
    }
  }
  // The name first. An exact amount alone counts only with cents (taxes: "COBRANCA TSU" for
  // "Social Security"): another round €20 payment isn't Malt.
  const byName = (i: CalendarItem) => (x: LedgerTransaction) => sameName(i.title, x.description || '');
  const exact = (i: CalendarItem) => (x: LedgerTransaction) => !Number.isInteger(i.amount ?? 0) && Math.abs(signed(x) - (i.amount ?? 0)) < 0.005;
  for (const test of [byName, exact]) {
    for (const i of [...items].sort((a, b) => a.date.localeCompare(b.date))) {
      if (!money(i) || found.has(i.key)) continue;
      const t = candidates(i, SHIFT_DAYS, test(i));
      if (t) {
        taken.add(t.id);
        found.set(i.key, t);
      }
    }
  }
  const matched = items.map((i) => {
    if (!money(i)) return i;
    const near = found.get(i.key);
    if (near) {
      const amount = signed(near);
      return { ...i, date: near.date, ...(near.date !== i.date ? { dueDate: i.date } : {}), expected: i.amount, amount, projected: false, missing: false, actual: { transactionId: near.id, date: near.date, amount, description: near.description, link: near.driveWebViewLink ?? '' } };
    }
    const until = i.entityId ? covered.get(i.entityId) : coveredAll;
    return until && i.date <= until ? { ...expected(i), missing: true } : expected(i);
  });
  const bank: CalendarItem[] = txs
    .filter((t) => !taken.has(t.id) && (!opts.from || t.date >= opts.from) && (!opts.to || t.date <= opts.to) && Number(t.amount) !== 0)
    .map((t) => ({ key: `tx:${t.id}`, kind: 'bank' as const, date: t.date, title: t.description || t.category || 'Bank movement', amount: signed(t), plan: false, entityId: entityOf(t) || undefined, actual: { transactionId: t.id, date: t.date, amount: signed(t), description: t.description, link: t.driveWebViewLink ?? '' } }));
  return [...matched, ...bank];
};

/**
 * The balance after each movement, in date order. `start` is what the accounts held at the end of
 * `asOf`: movements after it run forward from it; those on or before it (the statements' own
 * movements) run backward from it, so their balance is the bank's (2/12).
 */
export const withBalance = (items: readonly CalendarItem[], start: number, asOf = ''): CalendarItem[] => {
  const counts = (i: CalendarItem) => typeof i.amount === 'number' && !i.missing;
  // Up to the statements' day only what the bank shows counts: something expected that isn't on
  // the statement (a loan paid from another account) would already be in the bank's balance if it
  // had gone through this one (2/12: projected loans pushed January's balances €4,900 too high).
  const onBank = (i: CalendarItem) => counts(i) && (Boolean(i.actual) || i.kind === 'bank');
  const out = [...items];
  let back = start;
  for (let k = out.length - 1; k >= 0; k--) {
    const i = out[k];
    if (!onBank(i) || i.date > asOf) continue;
    out[k] = { ...i, balance: back };
    back = Math.round((back - (i.amount ?? 0)) * 100) / 100;
  }
  let balance = start;
  return out.map((i) => {
    if (!counts(i) || (asOf && i.date <= asOf)) return i;
    balance = Math.round((balance + (i.amount ?? 0)) * 100) / 100;
    return { ...i, balance };
  });
};

type Line = { batchId: string; accountId: string; date: string; amount: number; direction: string };
type Batch = { id: string; accountId: string; openingBalance: number; closingBalance: number; filename?: string; statementPeriod?: string };

/**
 * The bank's own balance at the end of each day, from the statements alone (2/12): each statement's
 * opening balance plus its lines. Nothing FinHub expected or matched goes into it. `on(day)` is the
 * sum over the accounts whose statements reach that day (undefined before the first and after the
 * last); `last` is the last day a statement shows.
 */
export const bankBalances = (batches: readonly Batch[], lines: readonly Line[], accountIds: readonly string[]) => {
  const per = accountIds.map((accountId) => {
    const own = batches.filter((b) => b.accountId === accountId);
    const days: { date: string; balance: number }[] = [];
    let first = '';
    for (const b of own) {
      const ls = lines.filter((l) => l.batchId === b.id).sort((x, y) => x.date.localeCompare(y.date));
      if (!ls.length) continue;
      let run = Number(b.openingBalance) || 0;
      if (!first || ls[0].date < first) first = ls[0].date;
      for (const l of ls) {
        run = Math.round((run + (l.direction === 'credit' ? 1 : -1) * Math.abs(Number(l.amount) || 0)) * 100) / 100;
        days.push({ date: l.date, balance: run });
      }
    }
    // By date; on a day two statements both show (an overlap), the later statement's figure wins.
    days.sort((x, y) => x.date.localeCompare(y.date));
    const earliest = own.filter((b) => lines.some((l) => l.batchId === b.id)).sort((x, y) => (lines.filter((l) => l.batchId === x.id).map((l) => l.date).sort()[0] ?? '').localeCompare(lines.filter((l) => l.batchId === y.id).map((l) => l.date).sort()[0] ?? ''))[0];
    return { first, days, last: days.length ? days[days.length - 1].date : '', opening: Number(earliest?.openingBalance) || 0 };
  }).filter((a) => a.days.length);
  const last = per.map((a) => a.last).sort()[0] ?? '';
  const first = per.map((a) => a.first).sort().pop() ?? '';
  const opening = Math.round(per.reduce((n, a) => n + a.opening, 0) * 100) / 100;
  // A statement whose lines don't add up to its own closing balance lost or misread some lines.
  const mine = new Set(accountIds);
  const unbalanced = batches
    .filter((b) => mine.has(b.accountId) && lines.some((l) => l.batchId === b.id))
    .map((b) => {
      const sum = lines.filter((l) => l.batchId === b.id).reduce((n, l) => n + (l.direction === 'credit' ? 1 : -1) * Math.abs(Number(l.amount) || 0), 0);
      const adds = Math.round(((Number(b.openingBalance) || 0) + sum) * 100) / 100;
      return { filename: b.filename ?? '', period: b.statementPeriod ?? '', adds, closing: Number(b.closingBalance) || 0 };
    })
    .filter((x) => Math.abs(x.adds - x.closing) >= 0.01);
  const on = (day: string): number | undefined => {
    if (!per.length || day > last) return undefined;
    if (day < first) return day >= addDays(first, -31) ? opening : undefined;
    return Math.round(per.reduce((n, a) => n + ([...a.days].reverse().find((d) => d.date <= day)?.balance ?? 0), 0) * 100) / 100;
  };
  return { on, first, last, opening, unbalanced };
};

/**
 * Two running balances side by side (2/12). `balance`: the bank's, at the end of the day, on the
 * day's last row, up to the last statement; after it, that figure plus what's expected. `planBalance`:
 * from the bank's balance the day before the first item, the planned amounts as planned (even when
 * the bank showed another amount, or nothing), and the bank's for movements nobody planned.
 */
export const withBankAndPlan = (items: readonly CalendarItem[], bank: ReturnType<typeof bankBalances>, fallbackStart: number): CalendarItem[] => {
  const money = (i: CalendarItem) => typeof i.amount === 'number' && !i.plan;
  const firstDay = items.find(money)?.date ?? '';
  let plan = (firstDay ? bank.on(addDays(firstDay, -1)) : undefined) ?? fallbackStart;
  let month = '';
  let after = bank.last ? bank.on(bank.last) ?? fallbackStart : fallbackStart;
  const lastOfDay = new Map<string, string>();
  for (const i of items) if (money(i) && !i.missing) lastOfDay.set(i.date, i.key);
  return items.map((i) => {
    if (!money(i)) return i;
    // Each month the plan starts again from what the bank held, so a gap shows in the month it opens.
    if (i.date.slice(0, 7) !== month) {
      month = i.date.slice(0, 7);
      const held = bank.on(addDays(`${month}-01`, -1));
      if (held !== undefined) plan = held;
    }
    plan = Math.round((plan + (i.kind === 'bank' ? (i.amount ?? 0) : (i.expected ?? i.amount ?? 0))) * 100) / 100;
    let balance: number | undefined;
    if (!i.missing) {
      if (bank.last && i.date <= bank.last) balance = lastOfDay.get(i.date) === i.key ? bank.on(i.date) : undefined;
      else {
        after = Math.round((after + (i.amount ?? 0)) * 100) / 100;
        balance = after;
      }
    }
    return { ...i, balance, planBalance: plan };
  });
};

/**
 * What the accounts held, and on which day, from the bank statements themselves (2/12): each
 * account's latest statement closes at its last line's date with its closing balance; an account
 * with none uses its own balance and reconciliation date. Accounts on different days are brought
 * to the latest of them with their movements in between.
 */
export const balanceAnchor = (
  accounts: readonly { id: string; balance: number; lastReconciledDate?: string }[],
  batches: readonly { id: string; accountId: string; closingBalance: number }[],
  lines: readonly { batchId: string; date: string }[],
  txs: readonly LedgerTransaction[],
): { balance: number; asOf: string } => {
  const lastLine = new Map<string, string>();
  for (const l of lines) if (l.date > (lastLine.get(l.batchId) ?? '')) lastLine.set(l.batchId, l.date);
  const each = accounts.map((a) => {
    const latest = batches
      .filter((b) => b.accountId === a.id && lastLine.has(b.id))
      .sort((x, y) => (lastLine.get(y.id) ?? '').localeCompare(lastLine.get(x.id) ?? ''))[0];
    return latest
      ? { id: a.id, balance: Number(latest.closingBalance) || 0, asOf: lastLine.get(latest.id) ?? '' }
      : { id: a.id, balance: Number(a.balance) || 0, asOf: a.lastReconciledDate ?? '' };
  });
  const asOf = each.map((e) => e.asOf).filter(Boolean).sort().pop() ?? '';
  const signed = (t: LedgerTransaction) => (t.type === 'income' ? Math.abs(Number(t.amount)) : -Math.abs(Number(t.amount)));
  const balance = each.reduce((n, e) => n + e.balance + txs.filter((t) => t.accountId === e.id && t.date > e.asOf && t.date <= asOf).reduce((m, t) => m + signed(t), 0), 0);
  return { balance: Math.round(balance * 100) / 100, asOf };
};

// ── Plans Atlas proposes ("I'm off 22 Dec to 2 Jan", "a trip to Brussels 9–11 Dec") ──

export interface DaysOffDraft {
  /** YYYY-MM-DD, both days included. */
  from: string;
  to: string;
  kind: DayOffKind;
  label: string;
}

export interface TripDraft {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  traveller: string;
  /** The paying company, by name (Atlas doesn't know FinHub's ids). */
  entityHint: string;
  perDiemDaily: number;
  perDiemDays: number;
}

export interface CalendarPlan {
  daysOff: Omit<DayOff, 'id' | 'userId' | 'source'>[];
  trips: Omit<Trip, 'id' | 'userId'>[];
  lines: string[];
  problems: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const weekday = (d: string) => {
  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
  return wd !== 0 && wd !== 6;
};
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

/**
 * Atlas's plans as FinHub's records: days off on the weekdays of each span (a day already off
 * stays as it is), trips paid by the company named. Pure.
 */
export const calendarPlanOf = (
  drafts: { readonly daysOff: readonly DaysOffDraft[]; readonly trips: readonly TripDraft[] },
  book: { readonly entities: readonly { id: string; name: string }[]; readonly daysOff: readonly DayOff[]; readonly trips: readonly Trip[] },
): CalendarPlan => {
  const plan: CalendarPlan = { daysOff: [], trips: [], lines: [], problems: [] };
  const taken = new Set(book.daysOff.map((d) => d.date));
  for (const d of drafts.daysOff) {
    if (!DATE.test(d.from) || !DATE.test(d.to) || d.to < d.from) {
      plan.problems.push(`days off ${d.from} to ${d.to}: not a date range`);
      continue;
    }
    let added = 0;
    let had = 0;
    for (let x = d.from, n = 0; x <= d.to && n < 400; x = addDays(x, 1), n += 1) {
      if (!weekday(x)) continue;
      if (taken.has(x)) {
        had += 1;
        continue;
      }
      taken.add(x);
      plan.daysOff.push({ date: x, kind: d.kind, label: d.label });
      added += 1;
    }
    plan.lines.push(`${d.label || d.kind.replace('_', ' ')} ${d.from}${d.to !== d.from ? ` to ${d.to}` : ''}: ${added} weekday${added === 1 ? '' : 's'} off${had ? ` (${had} already off)` : ''}`);
  }
  for (const t of drafts.trips) {
    if (!t.title.trim() || !DATE.test(t.startDate) || !DATE.test(t.endDate) || t.endDate < t.startDate) {
      plan.problems.push(`trip "${t.title}": needs a title and its dates`);
      continue;
    }
    const hint = norm(t.entityHint);
    const entity = (hint && book.entities.find((e) => norm(e.name) === hint || norm(e.name).includes(hint) || hint.includes(norm(e.name)))) || (book.entities.length === 1 ? book.entities[0] : undefined);
    if (!entity) {
      plan.problems.push(`trip "${t.title}": which company pays ("${t.entityHint}" isn't one of ${book.entities.map((e) => e.name).join(', ')})`);
      continue;
    }
    if (book.trips.some((x) => norm(x.title) === norm(t.title) && x.startDate === t.startDate)) {
      plan.lines.push(`Trip ${t.title} ${t.startDate}: already planned`);
      continue;
    }
    plan.trips.push({ entityId: entity.id, title: t.title.trim(), destination: t.destination, startDate: t.startDate, endDate: t.endDate, traveller: t.traveller, status: 'planned', perDiemDaily: t.perDiemDaily, perDiemDays: t.perDiemDays, costs: [], notes: 'From Atlas' });
    plan.lines.push(`Trip ${t.title} (${t.destination || 'no destination'}) ${t.startDate} to ${t.endDate}, paid by ${entity.name}${t.perDiemDaily > 0 ? `, per diem ${t.perDiemDays} × ${t.perDiemDaily}` : ''}`);
  }
  return plan;
};

/** A month of the calendar: its items, its money in and out by kind, and the balance at its end. */
export interface CalendarMonth {
  /** YYYY-MM. */
  month: string;
  items: CalendarItem[];
  inflow: number;
  outflow: number;
  net: number;
  /** Money out (−) or in (+) per kind, largest first; kinds with no money are left out. */
  byKind: { kind: CalendarKind; amount: number }[];
  /** How many money items are still projected (no document, not on the bank yet). */
  projected: number;
  /** Expected items the month's statements don't show (out of the totals and the balance). */
  missing: number;
  /** The balance after the month's last day (with every kind, hidden ones too). */
  closing: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The items, month by month in date order. `balanceOn(day)` is the balance at the end of a day
 * (from withBalance over everything, so hiding a kind doesn't change it).
 */
export const calendarMonths = (items: readonly CalendarItem[], balanceOn: (day: string) => number): CalendarMonth[] => {
  const months = new Map<string, CalendarItem[]>();
  for (const i of items) months.set(i.date.slice(0, 7), [...(months.get(i.date.slice(0, 7)) ?? []), i]);
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, list]) => {
      const money = list.filter((i) => typeof i.amount === 'number' && !i.missing) as (CalendarItem & { amount: number })[];
      const kinds = new Map<CalendarKind, number>();
      for (const i of money) kinds.set(i.kind, round2((kinds.get(i.kind) ?? 0) + i.amount));
      const inflow = round2(money.reduce((n, i) => n + (i.amount > 0 ? i.amount : 0), 0));
      const outflow = round2(money.reduce((n, i) => n + (i.amount < 0 ? -i.amount : 0), 0));
      const [y, m] = month.split('-').map(Number);
      return {
        month,
        items: list,
        inflow,
        outflow,
        net: round2(inflow - outflow),
        byKind: [...kinds.entries()].filter(([, a]) => a !== 0).map(([kind, amount]) => ({ kind, amount })).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)),
        projected: money.filter((i) => i.projected && !i.actual).length,
        missing: list.filter((i) => i.missing).length,
        closing: balanceOn(`${month}-${pad(monthDays(y, m))}`),
      };
    });
};
