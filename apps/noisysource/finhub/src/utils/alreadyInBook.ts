/**
 * What an import proposes that FinHub already has (1/12): Atlas proposed three worker contracts
 * that were in the book, and the review showed them as new. Pure.
 */

const key = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const close = (a: number, b: number) => Math.abs((a || 0) - (b || 0)) <= Math.max(0.01, Math.abs(b || 0) * 0.01);

/** `same`: already there with the same terms (nothing to add); `changed`: there, with different terms (adding updates it). */
export type InBook = { readonly state: 'same' | 'changed'; readonly what: string; readonly differences: readonly string[] };

type ContractLike = { workerName: string; baseGrossMonthly: number; irsRate: number; employeeSsRate: number; employerSsRate: number; mealAllowanceDaily: number; childVoucherMonthly: number; versions?: readonly unknown[] };

export const contractInBook = (draft: ContractLike, book: readonly (ContractLike & { entityId: string })[], entityId: string): InBook | undefined => {
  const had = book.find((c) => (!entityId || c.entityId === entityId) && key(c.workerName) === key(draft.workerName));
  if (!had) return undefined;
  const differences = (
    [
      ['gross', draft.baseGrossMonthly, had.baseGrossMonthly],
      ['IRS rate', draft.irsRate, had.irsRate],
      ['Social Security rate', draft.employeeSsRate, had.employeeSsRate],
      ["employer's rate", draft.employerSsRate, had.employerSsRate],
      ['meal allowance', draft.mealAllowanceDaily, had.mealAllowanceDaily],
      ['child voucher', draft.childVoucherMonthly, had.childVoucherMonthly],
    ] as const
  ).flatMap(([label, a, b]) => (close(a, b) ? [] : [`${label} ${b} → ${a}`]));
  const versions = (draft.versions?.length ?? 0) > (had.versions?.length ?? 0) ? [`${(draft.versions?.length ?? 0) - (had.versions?.length ?? 0)} more version(s)`] : [];
  const all = [...differences, ...versions];
  return { state: all.length ? 'changed' : 'same', what: `${had.workerName}'s contract`, differences: all };
};

type SubscriptionLike = { name: string; vendor?: string; amount: number; frequency?: string };

export const subscriptionInBook = (draft: SubscriptionLike, book: readonly (SubscriptionLike & { entityId: string; paidByEntityId?: string; active?: boolean })[], entityId: string): InBook | undefined => {
  const names = [draft.name, draft.vendor ?? ''].map(key).filter(Boolean);
  const had = book.find((s) => s.active !== false && (!entityId || s.entityId === entityId || s.paidByEntityId === entityId) && [s.name, s.vendor ?? ''].map(key).some((n) => n && names.includes(n)));
  if (!had) return undefined;
  const differences = [...(close(draft.amount, had.amount) ? [] : [`amount ${had.amount} → ${draft.amount}`]), ...(draft.frequency && had.frequency && draft.frequency !== had.frequency ? [`${had.frequency} → ${draft.frequency}`] : [])];
  return { state: differences.length ? 'changed' : 'same', what: had.name, differences };
};

type FacilityLike = { name: string; currentBalance?: number };

export const facilityInBook = (draft: FacilityLike, book: readonly (FacilityLike & { entityId: string })[], entityId: string): InBook | undefined => {
  const had = book.find((f) => (!entityId || f.entityId === entityId) && key(f.name) === key(draft.name));
  return had ? { state: 'same', what: had.name, differences: [] } : undefined;
};
