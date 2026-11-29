import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, FileSearch } from 'lucide-react';
import { useTreasury } from '../contexts/TreasuryContext';
import { formatMoney } from '../utils/financeMath';
import { undocumented, type SupportDocument } from '../utils/supportDocuments';
import { linkTransactionDocument, markSupportFound, useSupportDocuments } from '../lib/supportDocuments';

const card = 'bg-[#0F172A] border border-slate-800 rounded-xl';
const input = 'bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500';
const DRIVE = /^https:\/\/(drive|docs)\.google\.com\//;

/**
 * Support documents: the accountant's requests and what was found for them, and every bank
 * movement that needs a document and has none (undocumented for taxes).
 */
export const SupportDocumentsView: React.FC = () => {
  const { entities, filteredTransactions, filteredInvoiceDocuments, currencyCode, entityFilter, pushToast } = useTreasury();
  const { supportDocs, error } = useSupportDocuments();
  const money = (n: number) => formatMoney(n, currencyCode);
  const entityName = (id: string) => entities.find((e) => e.id === id)?.name ?? '';
  const mine = supportDocs.filter((d) => entityFilter === 'all' || !d.entityId || d.entityId === entityFilter);

  // One group per request (the accountant's email), newest first.
  const requests = useMemo(() => {
    const by = new Map<string, SupportDocument[]>();
    for (const d of mine) {
      const k = `${d.requestedAt}|${d.requestSubject}|${d.requestFrom}`;
      by.set(k, [...(by.get(k) ?? []), d]);
    }
    return [...by.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [mine]);

  const linkedDocOf = (tx: { id: string; invoiceDocId?: string }) => filteredInvoiceDocuments.find((d) => (tx.invoiceDocId && d.id === tx.invoiceDocId) || d.transactionId === tx.id);
  const missing = undocumented(filteredTransactions, supportDocs, linkedDocOf);

  const [links, setLinks] = useState<Record<string, string>>({});
  const found = async (d: SupportDocument) => {
    const link = (links[d.id] ?? '').trim();
    if (!DRIVE.test(link)) {
      pushToast('Not a Drive link', 'Paste the document\'s Google Drive link (https://drive.google.com/…).', 'error');
      return;
    }
    const fileId = link.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? '';
    try {
      await markSupportFound(d.id, { fileName: d.description, driveWebViewLink: link });
      if (d.transactionId) await linkTransactionDocument(d.transactionId, { driveFileId: fileId, driveWebViewLink: link });
      setLinks((l) => ({ ...l, [d.id]: '' }));
    } catch (e) {
      pushToast("Couldn't save it", e instanceof Error ? e.message : String(e), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-rose-300">Couldn't read the support documents: {error}</p>}
      <div className={`${card} p-5 flex flex-wrap items-start gap-4`}>
        <FileSearch className="w-5 h-5 text-slate-400 mt-0.5" />
        <div className="flex-1 min-w-[16rem] text-sm text-slate-300 space-y-1">
          <p>Every income and expense on the bank needs its document. One without counts as undocumented for taxes.</p>
          <p className="text-xs text-slate-400">
            When the accountant sends the list of movements, give it to Atlas: he searches Gmail and Drive in every account, copies what he finds into Drive's
            "Support documents" folder and sends it here for you to record (From Atlas → Record these).
          </p>
        </div>
        <div className="text-right font-mono tabular-nums text-xs">
          <p className={missing.list.length ? 'text-rose-300' : 'text-emerald-300'}>{missing.list.length} movement{missing.list.length === 1 ? '' : 's'} with no document</p>
          <p className="text-slate-400">in {money(missing.inflow)} · out {money(missing.outflow)}</p>
        </div>
      </div>

      <section className={`${card} p-5`}>
        <h2 className="text-base font-semibold text-slate-50">The accountant's requests</h2>
        {requests.length === 0 && <p className="text-sm text-slate-400 mt-2">None yet.</p>}
        {requests.map(([key, list]) => {
          const [at, subject, from] = key.split('|');
          const done = list.filter((d) => d.status === 'found').length;
          return (
            <div key={key} className="mt-4">
              <p className="text-sm text-slate-200">
                {subject || 'Request'} <span className="text-slate-400">· {from || 'the accountant'}{at ? ` · ${at}` : ''}</span>
                <span className={`ml-2 text-xs ${done === list.length ? 'text-emerald-300' : 'text-amber-300'}`}>{done} of {list.length} found</span>
              </p>
              <ul className="mt-2 divide-y divide-slate-800">
                {list.map((d) => (
                  <li key={d.id} className="py-2 flex flex-wrap items-center gap-3 text-sm">
                    <span className="w-24 text-xs font-mono tabular-nums text-slate-400">{d.date}</span>
                    <span className="flex-1 min-w-[10rem] text-slate-200 truncate">
                      {d.description}
                      {d.entityId ? <span className="text-slate-500"> · {entityName(d.entityId)}</span> : null}
                      {d.transactionId ? <span className="text-slate-500"> · on the bank</span> : null}
                    </span>
                    <span className="w-28 text-right font-mono tabular-nums text-xs text-slate-300">{money(d.amount)}</span>
                    {d.status === 'found' ? (
                      <a href={d.driveWebViewLink} target="_blank" rel="noopener noreferrer" className="w-56 inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 truncate">
                        <ExternalLink className="w-3 h-3 shrink-0" /> {d.fileName || 'Document'}
                        {d.foundIn ? <span className="text-slate-500"> ({d.foundIn})</span> : null}
                      </a>
                    ) : (
                      <span className="w-56 flex items-center gap-1">
                        <span className="inline-flex items-center gap-1 text-xs text-rose-300 font-medium shrink-0"><AlertTriangle className="w-3 h-3" /> Missing</span>
                        <input className={`${input} flex-1 min-w-0`} placeholder="Drive link, if you find it" value={links[d.id] ?? ''} onChange={(e) => setLinks((l) => ({ ...l, [d.id]: e.target.value }))} />
                        <button onClick={() => void found(d)} disabled={!links[d.id]} className="text-xs text-blue-400 hover:text-blue-300 disabled:opacity-40">Save</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <section className={`${card} p-5`}>
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-50">
          <AlertTriangle className="w-4 h-4 text-rose-300" /> Bank movements with no support document
        </h2>
        <p className="text-xs text-slate-400 mt-1">Income and expenses only: transfers, loan payments and payroll (it has its payslip) don't need one.</p>
        {missing.list.length === 0 ? (
          <p className="mt-3 text-sm text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Every movement has its document.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800">
            {missing.list.map((t) => (
              <li key={t.id} className="py-2 flex items-center gap-3 text-sm">
                <span className="w-24 text-xs font-mono tabular-nums text-slate-400">{t.date}</span>
                <span className="flex-1 truncate text-slate-200">{t.description} <span className="text-slate-500">· {entityName(t.entityId)} · {t.category}</span></span>
                <span className={`w-28 text-right font-mono tabular-nums text-xs ${t.type === 'income' ? 'text-emerald-400' : 'text-slate-300'}`}>{money(t.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
