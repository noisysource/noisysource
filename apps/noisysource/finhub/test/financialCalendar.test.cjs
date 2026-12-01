// FinHub's financial calendar. Run: pnpm --filter finhub test
const assert = require('node:assert/strict');
const { financialCalendar, dayOffSpans, perDiemOf } = require('../node_modules/.tmp/test/financialCalendar.cjs');

const off = (date, kind = 'vacation', label = 'Summer') => ({ id: date, userId: 'b', date, kind, label, source: 'manual' });

// A week of vacation across a weekend is one span; a closure is its own.
const spans = dayOffSpans([off('2026-08-06'), off('2026-08-07'), off('2026-08-10'), off('2026-08-11'), off('2026-12-24', 'client_closure', 'Christmas')]);
assert.deepEqual(spans.map((s) => [s.date, s.endDate, s.title]), [['2026-08-06', '2026-08-11', 'Vacation: Summer'], ['2026-12-24', '2026-12-24', 'Client closure: Christmas']]);
assert.equal(spans[0].key, 'dayoff:2026-08-06:vacation');

const trip = { id: 't1', userId: 'b', entityId: 'ns', title: 'Brussels', destination: 'BE', startDate: '2026-09-14', endDate: '2026-09-17', traveller: 'Renato Lopes', status: 'booked', perDiemDaily: 175.42, perDiemDays: 4, costs: [], notes: '' };
assert.equal(perDiemOf(trip), 701.68);

const contract = { id: 'malt', userId: 'b', entityId: 'ns', clientName: 'Malt', reference: '', startDate: '2026-01-01', endDate: '2027-12-31', daysAllowed: 60, dailyRate: 500, vatRate: 23, paymentTermsDays: 10, warnMonths: 3, amendments: [], active: true, notes: '' };
const handovers = [{ id: 'h1', userId: 'b', contractId: 'malt', month: '2026-08', days: 15, dailyRate: 500, amount: 7500, handedOverAt: '2026-09-01', expectedPayDate: '2026-09-11', invoiceNumber: '' }];
const items = financialCalendar({
  from: '2026-09-01', to: '2026-10-31', today: '2026-09-01',
  daysOff: [], trips: [trip], contracts: [contract], handovers,
  payslips: [{ id: 'p9', employeeName: 'Renato Lopes', payDate: '2026-09-30', taxDueDate: '2026-10-20', netPay: 1500, employeeWithholdings: 400, employerTaxes: 475 }],
  subscriptions: [{ id: 'meo', name: 'MEO', amount: 126.08, frequency: 'monthly', billingDay: 31, billingMonth: 1, status: 'active' }],
  loans: [{ id: 'l1', name: 'Mortgage 165-003', monthlyPayment: 439.34, dueDay: 1, maturityDate: '2054-04-01', status: 'active' }],
});
const at = (key) => items.find((i) => i.key === key);
assert.equal(at('trip:t1').endDate, '2026-09-17');
assert.equal(at('trip:t1').plan, true);
assert.deepEqual([at('perdiem:t1').date, at('perdiem:t1').amount], ['2026-09-30', -701.68]);
assert.deepEqual([at('payin:h1').date, at('payin:h1').amount], ['2026-09-11', 7500]);
// September not handed over yet: projected, handed over 1 October, paid 10 days later.
assert.equal(at('payin:malt:2026-09').date, '2026-10-11');
assert.equal(at('payin:malt:2026-09').projected, true);
assert.equal(at('tax:p9').amount, -875);
// The 31st in September is the 30th.
assert.equal(at('sub:meo:2026-09').date, '2026-09-30');
assert.equal(at('loan:l1:2026-10').date, '2026-10-01');
// Only plans go to his Google Calendar.
assert.deepEqual(items.filter((i) => i.plan).map((i) => i.kind), ['trip']);
console.log('ok  financial calendar: days off as spans, trips and per diem, client payments, payslips, taxes, subscriptions, loans');

// Month cards and the breakdown of summed lines (2026-11-29).
{
  const { financialCalendar: fc, calendarMonths } = require('../node_modules/.tmp/test/financialCalendar.cjs');
  const person = (id, name, gross) => ({
    id, userId: 'b', entityId: 'ns', fundingAccountId: 'a1', workerName: name, roleTitle: 'Staff', isOwnerIncome: false, personalEntityId: '',
    paySchedule: '14_months', baseGrossMonthly: gross, irsRate: 10, employeeSsRate: 11, employerSsRate: 23.75, mealAllowanceDaily: 10, mealPaymentMethod: 'card',
    childVoucherMonthly: 0, childVoucherSubjectToIrs: false, childVoucherSubjectToSs: false, otherBenefitName: '', otherBenefitMonthly: 0,
    otherBenefitSubjectToIrs: false, otherBenefitSubjectToSs: false, active: true,
  });
  const items = fc({ from: '2026-03-01', to: '2026-04-30', today: '2026-03-01', employmentContracts: [person('a', 'Ana', 2000), person('b', 'Bruno', 1000)] });
  const ss = items.find((i) => i.key === 'projss:ns:2026-03');
  assert.equal(ss.parts.length, 4); // each person: withheld and employer
  assert.deepEqual(ss.parts.slice(0, 2).map((p) => p.label), ['Ana (Staff) · withheld', 'Ana (Staff) · employer']);
  assert.equal(Math.round(ss.parts.reduce((n, p) => n + p.amount, 0) * 100) / 100, ss.amount);
  assert.ok(ss.parts.every((p) => p.amount < 0));
  const irs = items.find((i) => i.key === 'projirs:ns:2026-03');
  assert.deepEqual(irs.parts.map((p) => p.label), ['Ana (Staff)', 'Bruno (Staff)']);

  const stored = fc({ from: '2026-04-01', to: '2026-04-30', today: '2026-04-01', payslips: [{ id: 'p', entityId: 'ns', employeeName: 'Ana', payDate: '2026-03-31', taxDueDate: '2026-04-20', netPay: 1500, employeeWithholdings: 420, employerTaxes: 475 }] });
  assert.deepEqual(stored.find((i) => i.key === 'tax:p').parts.map((p) => p.amount), [-420, -475]);

  const months = calendarMonths([
    { key: 'x', kind: 'payment_in', date: '2026-03-10', title: 'Client', amount: 1000, plan: false },
    { key: 'y', kind: 'tax', date: '2026-03-20', title: 'IRS', amount: -100, projected: true, plan: false },
    { key: 'z', kind: 'tax', date: '2026-03-20', title: 'SS', amount: -50, plan: false },
    { key: 'd', kind: 'day_off', date: '2026-03-21', title: 'Off', plan: true },
    { key: 'w', kind: 'payslip', date: '2026-04-30', title: 'Salary', amount: -700, plan: false },
  ], (day) => (day === '2026-03-31' ? 850 : 150));
  assert.deepEqual(months.map((m) => m.month), ['2026-03', '2026-04']);
  assert.deepEqual([months[0].inflow, months[0].outflow, months[0].net, months[0].closing, months[0].projected], [1000, 150, 850, 850, 1]);
  assert.deepEqual(months[0].byKind, [{ kind: 'payment_in', amount: 1000 }, { kind: 'tax', amount: -150 }]);
  assert.equal(months[0].items.length, 4);
  assert.equal(months[1].closing, 150);
  console.log('ok  calendar: month cards (in, out, by kind, closing balance) and the breakdown of summed tax and meal lines');
}

{
  // 1/12: January's Malt, due 11/01, paid on 30/12; MEO paid on time; an unrelated payment of the same size stays a bank movement.
  const { financialCalendar: fc } = require('../node_modules/.tmp/test/financialCalendar.cjs');
  const subscriptions = [
    { id: 'malt', entityId: 'ns', name: 'Malt', amount: 20, frequency: 'monthly', billingDay: 11, billingMonth: 1 },
    { id: 'meo', entityId: 'ns', name: 'MEO', amount: 124.08, frequency: 'monthly', billingDay: 9, billingMonth: 1 },
  ];
  const transactions = [
    { id: 't1', entityId: 'ns', date: '2025-12-11', amount: 20, type: 'expense', description: 'DD MALT COMMUNITY' },
    { id: 't2', entityId: 'ns', date: '2025-12-30', amount: 20, type: 'expense', description: 'DD MALT COMMUNITY' },
    { id: 't3', entityId: 'ns', date: '2026-01-09', amount: 124.08, type: 'expense', description: 'DD MEO, SA' },
    { id: 't4', entityId: 'ns', date: '2026-01-20', amount: 20, type: 'expense', description: 'COMPRA LIVRARIA' },
    { id: 't5', entityId: 'ns', date: '2026-01-31', amount: 1, type: 'expense', description: 'COMISSAO' },
  ];
  const jan = fc({ from: '2026-01-01', to: '2026-01-31', today: '2026-02-15', subscriptions, transactions });
  assert.equal(jan.find((i) => i.key === 'sub:malt:2026-01'), undefined, "January's Malt shows in December, where it was paid");
  assert.ok(!jan.some((i) => i.missing), 'nothing missing in January');
  assert.ok(jan.some((i) => i.key === 'tx:t4'), 'the bookshop stays a bank movement');
  assert.equal(jan.find((i) => i.key === 'sub:meo:2026-01').actual.transactionId, 't3');
  const dec = fc({ from: '2025-12-01', to: '2025-12-31', today: '2026-02-15', subscriptions, transactions });
  const early = dec.find((i) => i.key === 'sub:malt:2026-01');
  assert.equal(early.date, '2025-12-30');
  assert.equal(early.dueDate, '2026-01-11');
  assert.equal(dec.find((i) => i.key === 'sub:malt:2025-12').actual.transactionId, 't1');
  assert.ok(!dec.some((i) => i.key.startsWith('tx:')), 'every December movement is explained');
  console.log('ok  calendar: a payment made weeks early or late finds its item, and shows when it was paid');
}
