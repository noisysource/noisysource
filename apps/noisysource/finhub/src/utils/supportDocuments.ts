// Support documents (decided 2026-11-29): every income and expense on the bank should have a
// document (an invoice, a receipt). One without counts as undocumented for taxes, so FinHub
// shows it. The accountant asks for the missing ones as a list of movements; Atlas searches
// Gmail and Drive, copies what it finds into Drive's "Support documents/YEAR/MONTH", and
// proposes the result. FinHub records it here and links the matching bank movement. Pure.

import type { LedgerTransaction, TransactionType } from '../types/finance';

export type SupportStatus = 'found' | 'missing';

/** One movement the accountant asked about, and what was found for it. */
export interface SupportDocument {
  id: string;
  userId: string;
  /** Whose movement ('' when Atlas couldn't tell). */
  entityId: string;
  /** YYYY-MM-DD, as the accountant listed it. */
  date: string;
  /** Signed: money in (+) or out (−); the bank's figure. */
  amount: number;
  description: string;
  status: SupportStatus;
  fileName: string;
  driveFileId: string;
  driveWebViewLink: string;
  /** Where it was found: "gmail:personal", "drive:noisysource", … */
  foundIn: string;
  /** The request it answers (the accountant's email). */
  requestFrom: string;
  requestSubject: string;
  /** YYYY-MM-DD, when the accountant asked. */
  requestedAt: string;
  /** The bank movement it was matched to, when there is one. */
  transactionId: string;
  notes: string;
}

/** What Atlas proposes for one listed movement. */
export interface SupportDraft {
  date: string;
  amount: number;
  description: string;
  /** The company, by name (Atlas doesn't know FinHub's ids). */
  entityHint: string;
  status: SupportStatus;
  fileName: string;
  driveFileId: string;
  driveWebViewLink: string;
  foundIn: string;
  notes: string;
}

export interface SupportRequest {
  from: string;
  subject: string;
  /** YYYY-MM-DD. */
  receivedAt: string;
}

/** Movements that need a document: income and expenses. Transfers, loans and payroll (it has its payslip) don't. */
const NEEDS: readonly TransactionType[] = ['income', 'expense'];
export const needsSupport = (tx: Pick<LedgerTransaction, 'type'>) => NEEDS.includes(tx.type);

export type TxSupport = { kind: 'documented'; link: string; name: string } | { kind: 'missing' } | { kind: 'not_needed' };

/** A movement's support: its own link, a found support document, its invoice, or none. */
export const supportOfTx = (
  tx: Pick<LedgerTransaction, 'id' | 'type' | 'driveWebViewLink' | 'invoiceNumber' | 'invoiceDocId'>,
  docs: readonly Pick<SupportDocument, 'transactionId' | 'status' | 'driveWebViewLink' | 'fileName'>[],
  linkedDoc?: { driveWebViewLink?: string; invoiceNumber?: string },
): TxSupport => {
  const found = docs.find((d) => d.transactionId === tx.id && d.status === 'found' && d.driveWebViewLink);
  const link = tx.driveWebViewLink || linkedDoc?.driveWebViewLink || found?.driveWebViewLink || '';
  const name = tx.invoiceNumber || linkedDoc?.invoiceNumber || found?.fileName || '';
  if (link || name || tx.invoiceDocId) return { kind: 'documented', link, name: name || 'Document' };
  return needsSupport(tx) ? { kind: 'missing' } : { kind: 'not_needed' };
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const daysApart = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/** The bank movement a listed one is: same amount (sign ignored), within 5 days, the company's if known, closest first. */
export const matchTransaction = (
  d: Pick<SupportDraft, 'date' | 'amount'> & { entityId: string },
  txs: readonly LedgerTransaction[],
  taken: ReadonlySet<string> = new Set(),
): LedgerTransaction | undefined =>
  txs
    .filter((t) => !taken.has(t.id) && (!d.entityId || t.entityId === d.entityId) && Math.abs(Math.abs(t.amount) - Math.abs(d.amount)) < 0.005 && daysApart(t.date, d.date) <= 5)
    .sort((a, b) => daysApart(a.date, d.date) - daysApart(b.date, d.date))[0];

export interface SupportPlan {
  create: Omit<SupportDocument, 'id' | 'userId'>[];
  /** Bank movements that get the found document's link. */
  links: { transactionId: string; driveFileId: string; driveWebViewLink: string }[];
  lines: string[];
  problems: string[];
}

/**
 * Atlas's findings as FinHub's records: one support document per listed movement (a movement
 * already recorded with a document is left), matched to its bank movement; a found one links it.
 */
export const supportPlanOf = (
  drafts: readonly SupportDraft[],
  request: SupportRequest,
  book: { readonly entities: readonly { id: string; name: string }[]; readonly transactions: readonly LedgerTransaction[]; readonly existing: readonly SupportDocument[] },
): SupportPlan => {
  const plan: SupportPlan = { create: [], links: [], lines: [], problems: [] };
  const taken = new Set(book.existing.map((e) => e.transactionId).filter(Boolean));
  for (const d of drafts) {
    const hint = norm(d.entityHint);
    const entity = hint ? book.entities.find((e) => norm(e.name) === hint || norm(e.name).includes(hint) || hint.includes(norm(e.name))) : undefined;
    if (hint && !entity) {
      plan.problems.push(`${d.date} ${d.description}: "${d.entityHint}" isn't one of ${book.entities.map((e) => e.name).join(', ')}`);
      continue;
    }
    if (d.status === 'found' && !d.driveWebViewLink) {
      plan.problems.push(`${d.date} ${d.description}: found, but with no Drive link`);
      continue;
    }
    const entityId = entity?.id ?? '';
    const same = book.existing.find((e) => e.date === d.date && Math.abs(e.amount - d.amount) < 0.005 && norm(e.description) === norm(d.description));
    if (same && (same.status === 'found' || d.status === 'missing')) {
      plan.lines.push(`${d.date} ${d.description}: already recorded (${same.status})`);
      continue;
    }
    const tx = matchTransaction({ date: d.date, amount: d.amount, entityId }, book.transactions, taken);
    if (tx) taken.add(tx.id);
    plan.create.push({
      entityId: entityId || tx?.entityId || '',
      date: d.date,
      amount: d.amount,
      description: d.description,
      status: d.status,
      fileName: d.fileName,
      driveFileId: d.driveFileId,
      driveWebViewLink: d.driveWebViewLink,
      foundIn: d.foundIn,
      requestFrom: request.from,
      requestSubject: request.subject,
      requestedAt: request.receivedAt,
      transactionId: tx?.id ?? '',
      notes: d.notes,
    });
    if (tx && d.status === 'found' && !tx.driveWebViewLink) plan.links.push({ transactionId: tx.id, driveFileId: d.driveFileId, driveWebViewLink: d.driveWebViewLink });
    plan.lines.push(`${d.date} ${d.description} ${d.amount.toFixed(2)}: ${d.status === 'found' ? `found (${d.fileName || 'document'})` : 'missing'}${tx ? ', on the bank' : ''}`);
  }
  return plan;
};

/** Bank movements that need a document and have none: undocumented for taxes. */
export const undocumented = (
  txs: readonly LedgerTransaction[],
  docs: readonly SupportDocument[],
  linkedDocOf: (tx: LedgerTransaction) => { driveWebViewLink?: string; invoiceNumber?: string } | undefined = () => undefined,
) => {
  const list = txs.filter((t) => supportOfTx(t, docs, linkedDocOf(t)).kind === 'missing').sort((a, b) => a.date.localeCompare(b.date));
  const inflow = list.filter((t) => t.type === 'income').reduce((n, t) => n + Math.abs(t.amount), 0);
  const outflow = list.filter((t) => t.type === 'expense').reduce((n, t) => n + Math.abs(t.amount), 0);
  return { list, inflow: Math.round(inflow * 100) / 100, outflow: Math.round(outflow * 100) / 100 };
};
