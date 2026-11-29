// Support documents: which movements need one, matching the accountant's list to the bank. Run: pnpm --filter finhub test
const assert = require('node:assert/strict');
const { needsSupport, supportOfTx, matchTransaction, supportPlanOf, undocumented } = require('../node_modules/.tmp/test/supportDocuments.cjs');

const tx = (id, date, amount, type = 'expense', extra = {}) => ({ id, userId: 'b', entityId: 'ns', accountId: 'a1', facilityId: '', payslipId: '', date, description: id, category: 'Software', type, amount, status: 'cleared', ...extra });
const LINK = 'https://drive.google.com/file/d/abc123/view';

// Income and expenses need a document; transfers, loans and payroll don't.
assert.deepEqual(['income', 'expense', 'transfer', 'debt_payment', 'payroll'].map((type) => needsSupport({ type })), [true, true, false, false, false]);
assert.deepEqual(supportOfTx(tx('t1', '2026-03-02', -49), []), { kind: 'missing' });
assert.deepEqual(supportOfTx(tx('t1', '2026-03-02', -49, 'transfer'), []), { kind: 'not_needed' });
assert.deepEqual(supportOfTx(tx('t1', '2026-03-02', -49, 'expense', { invoiceNumber: 'FT 1/2' }), []), { kind: 'documented', link: '', name: 'FT 1/2' });
assert.deepEqual(supportOfTx(tx('t1', '2026-03-02', -49), [{ transactionId: 't1', status: 'found', driveWebViewLink: LINK, fileName: 'figma.pdf' }]), { kind: 'documented', link: LINK, name: 'figma.pdf' });

// Matching: same amount (sign ignored), within 5 days, the closest; the company's when known.
const bank = [tx('a', '2026-03-01', -49), tx('b', '2026-03-04', -49), tx('c', '2026-03-20', -49), tx('d', '2026-03-03', -49, 'expense', { entityId: 'hh' })];
assert.equal(matchTransaction({ date: '2026-03-05', amount: 49, entityId: 'ns' }, bank)?.id, 'b');
assert.equal(matchTransaction({ date: '2026-03-03', amount: 49, entityId: 'hh' }, bank)?.id, 'd');
assert.equal(matchTransaction({ date: '2026-03-12', amount: 49, entityId: 'ns' }, bank), undefined);
assert.equal(matchTransaction({ date: '2026-03-05', amount: 49, entityId: 'ns' }, bank, new Set(['b']))?.id, 'a');

// The plan: one record per listed movement; a found one links its bank movement; repeats are left.
const entities = [{ id: 'ns', name: 'Noisy Source' }, { id: 'hh', name: 'Household' }];
const request = { from: 'contabilidade@example.pt', subject: 'Documentos em falta março', receivedAt: '2026-04-10' };
const draft = (date, amount, description, status, extra = {}) => ({ date, amount, description, entityHint: 'Noisy Source', status, fileName: status === 'found' ? `${description}.pdf` : '', driveFileId: status === 'found' ? 'abc123' : '', driveWebViewLink: status === 'found' ? LINK : '', foundIn: status === 'found' ? 'gmail:personal' : '', notes: '', ...extra });
let p = supportPlanOf([draft('2026-03-04', -49, 'Figma', 'found'), draft('2026-03-20', -49, 'Adobe', 'missing')], request, { entities, transactions: bank, existing: [] });
assert.deepEqual(p.problems, []);
assert.deepEqual(p.create.map((c) => [c.description, c.status, c.transactionId, c.entityId, c.requestSubject]), [['Figma', 'found', 'b', 'ns', 'Documentos em falta março'], ['Adobe', 'missing', 'c', 'ns', 'Documentos em falta março']]);
assert.deepEqual(p.links, [{ transactionId: 'b', driveFileId: 'abc123', driveWebViewLink: LINK }]);
assert.deepEqual(p.lines, ['2026-03-04 Figma -49.00: found (Figma.pdf), on the bank', '2026-03-20 Adobe -49.00: missing, on the bank']);

// Already recorded as found: left. Recorded missing and now found: a new record.
const existing = [{ ...p.create[0], id: 's1', userId: 'b' }, { ...p.create[1], id: 's2', userId: 'b' }];
p = supportPlanOf([draft('2026-03-04', -49, 'Figma', 'found'), draft('2026-03-20', -49, 'Adobe', 'found')], request, { entities, transactions: bank, existing });
assert.deepEqual(p.create.map((c) => c.description), ['Adobe']);
assert.equal(p.lines[0], '2026-03-04 Figma: already recorded (found)');

// Problems: an unknown company; found with no link.
p = supportPlanOf([draft('2026-03-04', -49, 'Figma', 'found', { entityHint: 'Acme' }), draft('2026-03-04', -12, 'Uber', 'found', { driveWebViewLink: '' })], request, { entities, transactions: bank, existing: [] });
assert.equal(p.problems.length, 2);

// Undocumented: income and expenses with no document, with their totals.
const u = undocumented([tx('x', '2026-01-02', -10), tx('y', '2026-01-03', 500, 'income'), tx('z', '2026-01-04', -99, 'transfer'), tx('w', '2026-01-05', -7, 'expense', { driveWebViewLink: LINK })], []);
assert.deepEqual([u.list.map((t) => t.id), u.inflow, u.outflow], [['x', 'y'], 500, 10]);

console.log('ok  support documents: which movements need one, matched to the bank, found or missing');
