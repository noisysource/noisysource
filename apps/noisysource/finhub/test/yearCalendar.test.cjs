// The year in the calendars: pay projected from the contracts, the balance from the accounts' date.
const assert = require('node:assert/strict');
const { projectedPayroll, buildCalendarEvents } = require('../node_modules/.tmp/test/financeMath.cjs');
const { financialCalendar, withBalance } = require('../node_modules/.tmp/test/financialCalendar.cjs');

const contract = {
  id: 'ec1', userId: 'b', entityId: 'ns', fundingAccountId: 'a1', workerName: 'Renato Lopes', roleTitle: 'Manager',
  isOwnerIncome: true, personalEntityId: 'hh', paySchedule: '14_months', baseGrossMonthly: 2000, irsRate: 10,
  employeeSsRate: 11, employerSsRate: 23.75, mealAllowanceDaily: 10, mealPaymentMethod: 'card',
  childVoucherMonthly: 0, childVoucherSubjectToIrs: false, childVoucherSubjectToSs: false,
  otherBenefitName: '', otherBenefitMonthly: 0, otherBenefitSubjectToIrs: false, otherBenefitSubjectToSs: false, active: true,
};
const march = { id: 'p3', entityId: 'ns', contractId: 'ec1', employeeName: 'Renato Lopes (Manager)', payDate: '2026-03-31', taxDueDate: '2026-04-20', netPay: 1500, employeeWithholdings: 420, employerTaxes: 475 };

// Every month without a payslip; March has one. June carries the holiday subsidy (14 months).
const pay = projectedPayroll([contract], [march], ['2026-01', '2026-02', '2026-03', '2026-06']);
assert.deepEqual(pay.map((p) => p.monthKey), ['2026-01', '2026-02', '2026-06']);
assert.equal(pay[0].payDate, '2026-01-30');
assert.equal(pay[0].taxDueDate, '2026-02-20');
assert.equal(pay[0].personalEntityId, 'hh');
assert.equal(pay[0].cashToBank, 1580); // 2000 − 21% withheld; the meal card apart
assert.equal(pay[0].mealCard, 210); // 21 working days in January 2026 (New Year's Day off) × 10
assert.equal(pay[0].taxes, 895); // 420 withheld + 475 employer
assert.equal(pay[2].cashToBank, 3160); // the subsidy doubles June
assert.deepEqual(projectedPayroll([{ ...contract, active: false }], [], ['2026-01']), []);
assert.deepEqual(projectedPayroll([{ ...contract, versions: [{ effectiveFrom: '2026-02' }] }], [], ['2026-01', '2026-02']).map((p) => p.monthKey), ['2026-02']);

// The payslip calendar: projected pay in a month with no payslip, and last month's taxes.
const feb = buildCalendarEvents({ monthKey: '2026-02', payslips: [march], creditFacilities: [], transactions: [], entities: [{ id: 'ns', name: 'Noisy Source' }], employmentContracts: [contract] });
assert.deepEqual(feb.map((e) => [e.date, e.kind, e.status, e.amount]), [['2026-02-20', 'payslip_tax', 'projected', 895], ['2026-02-27', 'payslip_net', 'projected', 1580]]);
assert.deepEqual(buildCalendarEvents({ monthKey: '2026-02', payslips: [], creditFacilities: [], transactions: [], entities: [] }), []);

// The financial calendar for the year: the company pays, the household receives.
const year = financialCalendar({ from: '2026-01-01', to: '2026-02-28', today: '2026-11-29', employmentContracts: [contract], payslips: [] });
assert.deepEqual(
  year.map((i) => [i.date, i.title, i.amount, i.entityId]),
  [
    ['2026-01-20', 'Social Security for 2025-12 (1 person)', -695, 'ns'], // December 2025's: 11% + 23.75% of 2000
    ['2026-01-20', 'IRS withheld for 2025-12 (1 person)', -200, 'ns'],
    ['2026-01-30', 'Salary: Renato Lopes (Manager)', -1580, 'ns'],
    ['2026-01-30', 'Salary in: Renato Lopes (Manager)', 1580, 'hh'],
    ['2026-01-30', 'Meal cards (1 person)', -210, 'ns'],
    ['2026-02-20', 'Social Security for 2026-01 (1 person)', -695, 'ns'],
    ['2026-02-20', 'IRS withheld for 2026-01 (1 person)', -200, 'ns'],
    ['2026-02-27', 'Salary: Renato Lopes (Manager)', -1580, 'ns'],
    ['2026-02-27', 'Salary in: Renato Lopes (Manager)', 1580, 'hh'],
    ['2026-02-27', 'Meal cards (1 person)', -200, 'ns'],
  ],
);
// A stored payslip of the owner's contract lands in his household too.
assert.ok(financialCalendar({ from: '2026-03-01', to: '2026-03-31', today: '2026-11-29', employmentContracts: [contract], payslips: [march] }).some((i) => i.title.startsWith('Salary in') && i.amount === 1500 && i.entityId === 'hh'));

// Inactive subscriptions are out; the payer's money moves, not the owner's.
const subs = financialCalendar({ from: '2026-01-01', to: '2026-01-31', today: '2026-11-29', subscriptions: [{ id: 's1', entityId: 'ns', paidByEntityId: 'hh', name: 'Figma', amount: 15, frequency: 'monthly', billingDay: 3, billingMonth: 1, active: true }, { id: 's2', entityId: 'ns', name: 'Old', amount: 9, frequency: 'monthly', billingDay: 3, billingMonth: 1, active: false }] });
assert.deepEqual(subs.map((i) => [i.title, i.entityId]), [['Figma', 'hh']]);

// The balance runs forward from the accounts' date, and backward for the movements up to it (2/12).
const items = [
  { key: 'a', kind: 'payslip', date: '2026-01-05', title: 'before', amount: -100, plan: false, actual: { transactionId: 't1' } },
  { key: 'p', kind: 'loan', date: '2026-01-06', title: 'expected, not on this bank', amount: -4900, plan: false, projected: true },
  { key: 'b', kind: 'bank', date: '2026-01-09', title: 'on the day', amount: -100, plan: false },
  { key: 'c', kind: 'payment_in', date: '2026-01-11', title: 'after', amount: 500, plan: false },
];
assert.deepEqual(withBalance(items, 1000, '2026-01-09').map((i) => i.balance), [1100, undefined, 1000, 1500]);

// Two people: one Social Security, one IRS and one meal-card line for the company, as the bank pays them.
const marisa = { ...contract, id: 'ec2', workerName: 'Marisa', roleTitle: 'Admin', isOwnerIncome: false, baseGrossMonthly: 1000, mealPaymentMethod: 'none' };
const two = financialCalendar({ from: '2026-02-20', to: '2026-02-20', today: '2026-11-29', employmentContracts: [contract, marisa], payslips: [] });
assert.deepEqual(two.map((i) => [i.title, i.amount]), [['Social Security for 2026-01 (2 people)', -1042.5], ['IRS withheld for 2026-01 (2 people)', -300]]);

// Terms from January 2026: December 2025 is still projected for its taxes on 20 January (at January's terms).
const versioned = { ...contract, versions: [{ effectiveFrom: '2026-01', baseGrossMonthly: 2000 }] };
assert.deepEqual(projectedPayroll([versioned], [], ['2025-11', '2025-12', '2026-01'], { monthBefore: true }).map((p) => p.monthKey), ['2025-12', '2026-01']);
assert.deepEqual(projectedPayroll([versioned], [], ['2025-12', '2026-01']).map((p) => p.monthKey), ['2026-01']);
assert.ok(financialCalendar({ from: '2026-01-01', to: '2026-01-31', today: '2026-11-29', employmentContracts: [versioned], payslips: [] }).some((i) => i.title === 'Social Security for 2025-12 (1 person)'));

// Connecting the dots: with the statements in, each item takes its bank movement's date and amount.
// As the ledger keeps them (30/11): amounts positive, the direction in the type (income in, the rest out).
const bankTx = (id, date, amount, entityId = 'ns', extra = {}) => ({ id, userId: 'b', entityId, accountId: 'a1', facilityId: '', payslipId: '', date, description: id, category: 'Payroll', type: amount > 0 ? 'income' : 'payroll', amount: Math.abs(amount), status: 'cleared', ...extra });
const withBank = financialCalendar({
  from: '2026-01-01', to: '2026-01-31', today: '2026-11-29', employmentContracts: [contract], payslips: [],
  transactions: [
    bankTx('SS DEZ', '2026-01-19', -695),
    bankTx('AT IRS', '2026-01-20', -198.4), // within 3%
    bankTx('SALARIO', '2026-01-30', -1580, 'ns', { driveWebViewLink: 'https://drive.google.com/file/d/x/view' }),
    bankTx('EDENRED', '2026-02-12', -210), // 13 days late: not this one
    bankTx('SALARIO IN', '2026-01-30', 1580, 'hh'),
  ],
});
assert.deepEqual(
  withBank.map((i) => [i.date, i.title, i.amount, i.projected, i.actual?.transactionId ?? '']),
  [
    ['2026-01-19', 'Social Security for 2025-12 (1 person)', -695, false, 'SS DEZ'],
    ['2026-01-20', 'IRS withheld for 2025-12 (1 person)', -198.4, false, 'AT IRS'],
    ['2026-01-30', 'Salary: Renato Lopes (Manager)', -1580, false, 'SALARIO'],
    ['2026-01-30', 'Salary in: Renato Lopes (Manager)', 1580, false, 'SALARIO IN'],
    ['2026-01-30', 'Meal cards (1 person)', -210, true, ''],
  ],
);
assert.equal(withBank[2].actual.link, 'https://drive.google.com/file/d/x/view');

console.log("ok  year calendar: pay projected from the contracts (December's taxes too), summed as the bank pays it, matched to the bank, the balance from the accounts' date");

// A payroll year as FinHub counts it (what Atlas quotes): payslips where there are, the contract elsewhere.
{
  const { payrollYear, computeContractAnnualTotals } = require('../node_modules/.tmp/test/financeMath.cjs');
  const marchSlip = { ...march, grossPay: 2000, employerContributions: 0 };
  const y = payrollYear([contract], [marchSlip], 2026);
  assert.equal(y.total.payslipMonths, 1);
  assert.equal(y.total.projectedMonths, 11);
  assert.equal(y.months.find((m) => m.month === '2026-03').source, 'payslip');
  assert.equal(y.months.find((m) => m.month === '2026-03').employerCost, 2475);
  // With no payslips, it's the contract's year, the same figure the payroll page shows.
  const none = payrollYear([contract], [], 2026);
  const annual = computeContractAnnualTotals(contract, 2026);
  assert.equal(none.total.projectedMonths, 12);
  assert.equal(none.total.employerCost, Math.round(annual.annualTotalCost * 100) / 100);
  assert.equal(none.total.gross, Math.round(annual.annualGross * 100) / 100);
  assert.equal(none.people.length, 1);
  assert.equal(none.people[0].employeeName, 'Renato Lopes (Manager)');
  assert.deepEqual(payrollYear([contract], [], 2026, 'other').months, []);
  console.log('ok  payroll year: payslips where there are, the contracts elsewhere, per person and in total');
}

// A company's income source never counts in a person's IRS (29/11: Income covers companies too).
{
  const { computePersonalIrsSummary } = require('../node_modules/.tmp/test/financeMath.cjs');
  const inc = (id, entityId) => ({ id, userId: 'b', entityId, accountId: '', title: id, payerName: 'x', incomeCategory: 'cat_b_independent', frequency: 'monthly', grossAmount: 1000, irsWithheldRate: 0, ssRate: 0, countsTowardsIrs: true, active: true });
  const one = computePersonalIrsSummary({ personalIncomes: [inc('mine', 'me')], personalEntityIds: ['me'], transactions: [] });
  const both = computePersonalIrsSummary({ personalIncomes: [inc('mine', 'me'), inc('company', 'ns')], personalEntityIds: ['me'], transactions: [] });
  assert.equal(both.totalGrossIncome, one.totalGrossIncome);
  console.log("ok  IRS: a company's income source isn't counted in a person's IRS");
}

// Up to the last statement the bank is the truth (29/11): what's expected and not on it is missing,
// and what the bank shows that nothing expected is there as itself.
{
  const { financialCalendar: fc, withBalance: wb, calendarMonths: cm } = require('../node_modules/.tmp/test/financialCalendar.cjs');
  const subs = [
    { id: 'net', entityId: 'ns', name: 'Home internet', amount: 126.08, frequency: 'monthly', billingDay: 9, billingMonth: 1, active: true },
    { id: 'gone', entityId: 'ns', name: 'Old tool', amount: 20, frequency: 'monthly', billingDay: 15, billingMonth: 1, active: true },
  ];
  // As the ledger keeps them: positive, the direction in the type.
  const tx = (id, date, amount, description, accountId = 'acc') => ({ id, userId: 'b', entityId: '', accountId, facilityId: '', payslipId: '', date, description, category: '', type: amount > 0 ? 'income' : 'expense', amount: Math.abs(amount), status: 'cleared' });
  const items = fc({
    from: '2026-01-01', to: '2026-02-28', today: '2026-11-29', subscriptions: subs,
    accounts: [{ id: 'acc', entityId: 'ns' }],
    transactions: [tx('t1', '2026-01-09', -126.08, 'DD MEO'), tx('t2', '2026-01-21', -49.9, 'COMPRA LEROY MERLIN'), tx('t3', '2026-01-31', -3, 'COMISSAO')],
  });
  const jan = items.filter((i) => i.date.startsWith('2026-01'));
  const internet = jan.find((i) => i.title === 'Home internet');
  assert.equal(internet.actual.transactionId, 't1');
  assert.equal(internet.projected, false);
  // Expected in January, the January statement doesn't show it: missing, out of the balance.
  const old = jan.find((i) => i.title === 'Old tool');
  assert.equal(old.missing, true);
  // What the bank shows that nothing expected: there as itself, with the account's company.
  const shop = jan.find((i) => i.key === 'tx:t2');
  assert.equal(shop.kind, 'bank');
  assert.equal(shop.entityId, 'ns');
  // February is past the last statement: projected, not missing.
  const feb = items.filter((i) => i.date.startsWith('2026-02'));
  assert.ok(feb.every((i) => i.projected && !i.missing));
  // The balance follows the bank in January: the missing item doesn't count.
  const withB = wb(items, 1000);
  assert.equal(withB.filter((i) => i.date.startsWith('2026-01') && typeof i.balance === 'number').pop().balance, 1000 - 126.08 - 49.9 - 3);
  const months = cm(withB, () => 0);
  assert.equal(months[0].missing, 1);
  assert.equal(months[0].outflow, 178.98);
  console.log("ok  calendar: the bank is the truth up to the last statement (missing, other movements); projected after it");
}

{
  // 2/12: the balance comes from the statements: the latest one's closing balance, at its last line.
  const { balanceAnchor } = require('../node_modules/.tmp/test/financialCalendar.cjs');
  const accounts = [{ id: 'bpi', balance: 24586.36, lastReconciledDate: '2026-01-30' }];
  const batches = [{ id: 'dec', accountId: 'bpi', closingBalance: 16041.65 }, { id: 'jan', accountId: 'bpi', closingBalance: 1107.46 }];
  const lines = [{ batchId: 'dec', date: '2025-12-30' }, { batchId: 'jan', date: '2026-01-02' }, { batchId: 'jan', date: '2026-01-30' }];
  assert.deepEqual(balanceAnchor(accounts, batches, lines, []), { balance: 1107.46, asOf: '2026-01-30' });
  assert.deepEqual(balanceAnchor([{ id: 'x', balance: 50, lastReconciledDate: '2026-01-01' }], [], [], []), { balance: 50, asOf: '2026-01-01' });
  console.log('ok  calendar: the balance is the latest statement\'s closing balance, and runs backward over its movements');
}

{
  // 2/12: two balances side by side: the bank's from the statements alone, and the plan's.
  const { bankBalances, withBankAndPlan } = require('../node_modules/.tmp/test/financialCalendar.cjs');
  const batches = [{ id: 'dec', accountId: 'bpi', openingBalance: 7496.94, closingBalance: 16041.65 }, { id: 'jan', accountId: 'bpi', openingBalance: 16041.65, closingBalance: 15558.67 }];
  const lines = [
    { batchId: 'dec', accountId: 'bpi', date: '2025-12-30', amount: 8544.71, direction: 'credit' },
    { batchId: 'jan', accountId: 'bpi', date: '2026-01-02', amount: 137.98, direction: 'debit' },
    { batchId: 'jan', accountId: 'bpi', date: '2026-01-07', amount: 345, direction: 'debit' },
  ];
  const bank = bankBalances(batches, lines, ['bpi']);
  assert.equal(bank.on('2025-12-31'), 16041.65);
  assert.equal(bank.on('2026-01-07'), 15558.67);
  assert.equal(bank.last, '2026-01-07');
  const items = [
    { key: 'loan', kind: 'loan', date: '2026-01-01', title: 'Mortgage', amount: -400, plan: false, projected: true },
    { key: 'tx:a', kind: 'bank', date: '2026-01-02', title: 'Via Verde', amount: -137.98, plan: false },
    { key: 'tax', kind: 'tax', date: '2026-01-07', title: 'IRS', amount: -345, expected: -300, plan: false, actual: { transactionId: 'b' } },
    { key: 'net', kind: 'subscription', date: '2026-01-09', title: 'Home internet', amount: -126.08, plan: false, missing: true },
    { key: 'feb', kind: 'subscription', date: '2026-02-09', title: 'Home internet', amount: -100, plan: false, projected: true },
  ];
  const out = withBankAndPlan(items, bank, 0);
  assert.deepEqual(out.map((i) => i.balance), [16041.65, 15903.67, 15558.67, undefined, 15458.67]);
  assert.deepEqual(out.map((i) => i.planBalance), [15641.65, 15503.67, 15203.67, 15077.59, 14977.59]);
  console.log('ok  calendar: the bank\'s balance from the statements alone, beside the plan\'s');
}
