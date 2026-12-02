import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, ExternalLink, Pencil, Plane, Plus, Trash2, X } from 'lucide-react';
import { useTreasury } from '../contexts/TreasuryContext';
import { formatMoney } from '../utils/financeMath';
import { addDays, isoDay } from '../utils/clientContracts';
import { balanceAnchor, bankBalances, withBankAndPlan, calendarMonths, financialCalendar, perDiemOf, withBalance, type CalendarItem, type CalendarMonth, type CalendarKind, type Trip, type TripCost, type TripCostKind, type TripStatus } from '../utils/financialCalendar';
import { deleteTrip, newId, saveTrip, useClientContracts } from '../lib/clientContracts';

interface FinancialCalendarViewProps {
  createModalOpen: boolean;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
}

const KIND: Record<CalendarKind, { label: string; dot: string }> = {
  day_off: { label: 'Days off', dot: 'bg-sky-400' },
  trip: { label: 'Trips', dot: 'bg-violet-400' },
  per_diem: { label: 'Per diem', dot: 'bg-violet-300' },
  payment_in: { label: 'Client payments', dot: 'bg-emerald-400' },
  payslip: { label: 'Salaries', dot: 'bg-amber-400' },
  tax: { label: 'Taxes', dot: 'bg-rose-400' },
  subscription: { label: 'Subscriptions', dot: 'bg-slate-400' },
  loan: { label: 'Loans', dot: 'bg-orange-400' },
  bank: { label: 'Other bank movements', dot: 'bg-cyan-400' },
};
const card = 'bg-[#0F172A] border border-slate-800 rounded-xl';
const input = 'w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500';
const label = 'block text-xs text-slate-400 mb-1';
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const COST_KINDS: TripCostKind[] = ['flight', 'hotel', 'transport', 'other'];
const STATUSES: TripStatus[] = ['planned', 'booked', 'done', 'cancelled'];

const daysBetween = (a: string, b: string) => Math.max(1, Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1);

export const FinancialCalendarView: React.FC<FinancialCalendarViewProps> = ({ createModalOpen, onOpenCreateModal, onCloseCreateModal }) => {
  const { entities, accounts, currencyCode, pushToast, payslips, recurringExpenses, creditFacilities, employmentContracts, transactions, entityFilter, statementBatches, statementLines } = useTreasury();
  // Whose money the balance follows: the company picked at the top of FinHub, or all of them.
  const entityId = entityFilter;
  const { contracts, handovers, daysOff, trips, error } = useClientContracts();
  // 'year': all of this year, the past included; a number: the days ahead from today.
  const [span, setSpan] = useState<'year' | number>('year');
  const [hidden, setHidden] = useState<Set<CalendarKind>>(new Set());
  const [editing, setEditing] = useState<Trip | null>(null);
  const today = isoDay(new Date());
  const money = (n: number) => formatMoney(n, currencyCode);
  const fail = (what: string) => (e: unknown) => pushToast(`Couldn't ${what}`, e instanceof Error ? e.message : String(e), 'error');

  const from = span === 'year' ? `${today.slice(0, 4)}-01-01` : today;
  const to = span === 'year' ? `${today.slice(0, 4)}-12-31` : addDays(today, span);
  const items = useMemo(
    () =>
      financialCalendar({
        from,
        to,
        today,
        daysOff,
        trips,
        contracts,
        handovers,
        payslips,
        employmentContracts,
        transactions,
        accounts,
        subscriptions: recurringExpenses,
        loans: creditFacilities,
      }),
    [from, to, today, daysOff, trips, contracts, handovers, payslips, employmentContracts, transactions, accounts, recurringExpenses, creditFacilities],
  );
  const mine = (id?: string) => entityId === 'all' || id === entityId;
  // The accounts' balance is what they held on their last reconciliation (the opening balance,
  // until the bank statements come in): every movement after that date runs from it.
  // From the bank statements: the latest one's closing balance, on its last day (2/12).
  const anchor = useMemo(
    () => balanceAnchor(accounts.filter((a) => mine(a.entityId)), statementBatches, statementLines, transactions),
    [accounts, statementBatches, statementLines, transactions, entityId],
  );
  const startBalance = anchor.balance;
  const reconciled = anchor.asOf;
  // 2/12: where there are statements, two balances side by side: the bank's own (from the
  // statements alone) and the plan's (what was expected). Without statements, one as before.
  const bank = useMemo(
    () => bankBalances(statementBatches, statementLines, accounts.filter((a) => mine(a.entityId)).map((a) => a.id)),
    [accounts, statementBatches, statementLines, entityId],
  );
  const twoColumns = Boolean(bank.last) && bank.last >= from;
  // What happened between the reconciliation and the window's start counts too, even if not shown.
  const all = twoColumns
    ? withBankAndPlan(items.filter((i) => typeof i.amount !== 'number' || mine(i.entityId)), bank, startBalance)
    : withBalance(
    (reconciled && reconciled < from
      ? financialCalendar({ from: addDays(reconciled, 1), to, today, daysOff, trips, contracts, handovers, payslips, employmentContracts, transactions, accounts, subscriptions: recurringExpenses, loans: creditFacilities })
      : items
    ).filter((i) => typeof i.amount !== 'number' || mine(i.entityId)),
    startBalance,
    reconciled,
  );
  // Days off and trips belong to no one's money: always shown. A hidden kind still counts in the balance.
  const shown = all.filter((i) => !hidden.has(i.kind) && (i.endDate ?? i.date) >= from);
  const balanceOn = (day: string) => [...all].reverse().find((i) => typeof i.balance === 'number' && i.date <= day)?.balance ?? startBalance;
  const todayBalance = balanceOn(today);
  const endBalance = balanceOn(to);
  // A plan that started before the window (a trip) shows on the window's first day.
  const months = calendarMonths(shown.map((i) => (i.date < from ? { ...i, date: from } : i)), balanceOn);
  const thisMonth = today.slice(0, 7);
  // The month shown in full: this month when it's in the window, else the first one.
  const [picked, setPicked] = useState<string | null>(null);
  const selected = months.find((m) => m.month === picked) ?? months.find((m) => m.month === thisMonth) ?? months[0];
  const at = selected ? months.indexOf(selected) : -1;
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());
  const toggleItem = (k: string) => setOpenItems((o) => {
    const next = new Set(o);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    return next;
  });
  const inflow = shown.reduce((n, i) => n + (i.amount && i.amount > 0 ? i.amount : 0), 0);
  const outflow = shown.reduce((n, i) => n + (i.amount && i.amount < 0 ? -i.amount : 0), 0);
  const toggle = (k: CalendarKind) => setHidden((h) => {
    const next = new Set(h);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    return next;
  });

  const blankTrip = (): Trip => ({ id: newId('trip'), userId: '', entityId: entities[0]?.id ?? '', title: '', destination: '', startDate: today, endDate: today, traveller: '', status: 'planned', perDiemDaily: 0, perDiemDays: 1, costs: [], notes: '' });
  const open = createModalOpen ? { trip: blankTrip(), isNew: true } : editing ? { trip: editing, isNew: false } : null;
  const close = () => {
    setEditing(null);
    onCloseCreateModal();
  };

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-rose-300">Couldn't read the calendar: {error}</p>}
      <div className={`${card} px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2`}>
        <CalendarDays className="w-5 h-5 text-slate-400" />
        <p className="text-xs text-slate-400 font-mono tabular-nums flex-1 min-w-[16rem]">
          {entityId === 'all' ? 'All companies' : entities.find((e) => e.id === entityId)?.name ?? ''} ·{' '}
          {reconciled ? `${money(startBalance)} on ${reconciled} · ` : ''}today <span className="text-slate-200">{money(todayBalance)}</span> · in <span className="text-emerald-400">{money(inflow)}</span> · out {money(outflow)} ·{' '}
          <span className={endBalance < 0 ? 'text-rose-400' : 'text-slate-200'}>{to.slice(5) === '12-31' ? 'year end' : 'after'} {money(endBalance)}</span>
        </p>
        <select aria-label="Period" className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-sm text-slate-100" value={String(span)} onChange={(e) => { setSpan(e.target.value === 'year' ? 'year' : Number(e.target.value)); setPicked(null); }}>
          <option value="year">This year</option>
          <option value={30}>Next 30 days</option>
          <option value={60}>Next 60 days</option>
          <option value={120}>Next 4 months</option>
          <option value={365}>Next year</option>
        </select>
        <div className="w-full flex flex-wrap gap-1.5">
          {(Object.keys(KIND) as CalendarKind[]).map((k) => (
            <button key={k} onClick={() => toggle(k)} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border ${hidden.has(k) ? 'border-slate-800 text-slate-500' : 'border-slate-700 text-slate-200 bg-slate-800/60'}`}>
              <span className={`w-2 h-2 rounded-full ${KIND[k].dot}`} /> {KIND[k].label}
            </button>
          ))}
        </div>
      </div>

      {/* The year at a glance: one tile per month; the one picked shows below. */}
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-12 gap-2">
        {months.map((m) => (
          <MonthTile key={m.month} m={m} money={money} selected={m === selected} current={m.month === thisMonth} past={m.month < thisMonth} onPick={() => setPicked(m.month)} />
        ))}
      </div>

      <div className="grid xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 space-y-3">
          {!selected && <p className={`${card} p-5 text-sm text-slate-400`}>Nothing in this window.</p>}
          {bank.unbalanced.length > 0 && (
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-3 text-xs text-amber-200 space-y-1">
          <p className="font-medium">Some statements don't add up: lines were lost or misread on the way in.</p>
          {bank.unbalanced.map((u) => (
            <p key={u.filename + u.period} className="font-mono tabular-nums">
              {u.filename || u.period}: the lines take it to {money(u.adds)}, the bank says {money(u.closing)} ({money(u.closing - u.adds)} unaccounted for)
            </p>
          ))}
        </div>
      )}
      {selected && (
            <MonthCard
              m={selected}
              current={selected.month === thisMonth}
              past={selected.month < thisMonth}
              onPrev={at > 0 ? () => setPicked(months[at - 1].month) : undefined}
              onNext={at >= 0 && at < months.length - 1 ? () => setPicked(months[at + 1].month) : undefined}
              today={today}
              money={money}
              openItems={openItems}
              onToggleItem={toggleItem}
            />
          )}
        </section>

        <section className={`${card} p-5`}>
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-50"><Plane className="w-4 h-4" /> Trips</h2>
            <button onClick={onOpenCreateModal} className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Plan a trip</button>
          </div>
          <p className="text-xs text-slate-400 mt-1">What a trip should bring: flights and hotel invoices, and the per diem in the next salary.</p>
          <ul className="mt-3 space-y-3">
            {trips.length === 0 && <li className="text-sm text-slate-400">No trips planned.</li>}
            {trips.filter((t) => t.endDate >= addDays(today, -60)).map((t) => {
              const costs = t.costs.reduce((n, c) => n + c.amount, 0);
              return (
                <li key={t.id} className="border border-slate-800 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <div className="flex-1">
                      <p className="text-sm text-slate-100">{t.title}{t.destination ? <span className="text-slate-400"> · {t.destination}</span> : null}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{dayLabel(t.startDate)} → {dayLabel(t.endDate)} · {t.traveller || 'no traveller'} · {t.status}</p>
                      <p className="text-xs text-slate-300 mt-1 font-mono tabular-nums">expected {money(costs)} · per diem {money(perDiemOf(t))}</p>
                    </div>
                    <button onClick={() => setEditing(t)} className="p-1 text-slate-400 hover:text-slate-100" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => window.confirm(`Delete the trip ${t.title}?`) && deleteTrip(t.id).catch(fail('delete it'))} className="p-1 text-slate-500 hover:text-rose-300" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {open && <TripModal key={open.trip.id} initial={open.trip} isNew={open.isNew} entities={entities} onClose={close} fail={fail} />}
    </div>
  );
};

const MonthTile: React.FC<{ m: CalendarMonth; money: (n: number) => string; selected: boolean; current: boolean; past: boolean; onPick: () => void }> = ({ m, money, selected, current, past, onPick }) => {
  const scale = Math.max(m.inflow, m.outflow, 1);
  const short = new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return (
    <button
      onClick={onPick}
      aria-pressed={selected}
      className={`text-left rounded-lg border px-2.5 py-2 transition-colors ${selected ? 'border-blue-500/70 bg-blue-950/30' : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'} ${past && !selected ? 'opacity-70' : ''}`}
    >
      <span className="flex items-center justify-between text-xs">
        <span className={`font-semibold ${current ? 'text-blue-300' : 'text-slate-200'}`}>{short}</span>
      </span>
      <span className="mt-1.5 flex flex-col gap-0.5">
        <span className="h-1 rounded-full bg-slate-800 overflow-hidden"><span className="block h-full bg-emerald-500/70" style={{ width: `${(m.inflow / scale) * 100}%` }} /></span>
        <span className="h-1 rounded-full bg-slate-800 overflow-hidden"><span className="block h-full bg-rose-500/60" style={{ width: `${(m.outflow / scale) * 100}%` }} /></span>
      </span>
      <span className={`mt-1.5 block text-[11px] font-mono tabular-nums ${m.net < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{m.net > 0 ? '+' : ''}{money(m.net)}</span>
      <span className={`block text-[11px] font-mono tabular-nums ${m.closing < 0 ? 'text-rose-400' : 'text-slate-400'}`} title="Balance at the end of the month">→ {money(m.closing)}</span>
    </button>
  );
};

const MonthCard: React.FC<{
  m: CalendarMonth;
  current: boolean;
  past: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  today: string;
  money: (n: number) => string;
  openItems: Set<string>;
  onToggleItem: (key: string) => void;
}> = ({ m, current, past, onPrev, onNext, today, money, openItems, onToggleItem }) => {
  const byDay = new Map<string, CalendarItem[]>();
  for (const i of m.items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);
  const scale = Math.max(m.inflow, m.outflow, 1);
  return (
    <div className={`${card} ${current ? 'ring-1 ring-blue-500/40' : ''}`}>
      <div className="w-full text-left px-5 py-4 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <button onClick={onPrev} disabled={!onPrev} title="Previous month" className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-30"><ChevronRight className="w-4 h-4 rotate-180" /></button>
          <h3 className={`text-sm font-semibold ${past ? 'text-slate-300' : 'text-slate-50'}`}>{monthLabel(m.month)}</h3>
          <button onClick={onNext} disabled={!onNext} title="Next month" className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          {current && <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-blue-950/70 text-blue-300">this month</span>}
          {m.projected > 0 && <span title="Expected from contracts, subscriptions and loans: not on the bank yet" className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">{m.projected} projected</span>}
          {m.missing > 0 && <span title="Expected, but the month's bank statements don't show them: left out of the totals and the balance" className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300">{m.missing} not on the bank</span>}
          <span className="ml-auto grid grid-cols-[auto_auto_auto] gap-x-4 text-xs font-mono tabular-nums text-right">
            <span className="text-emerald-400">+{money(m.inflow)}</span>
            <span className="text-slate-300">−{money(m.outflow)}</span>
            <span className={m.closing < 0 ? 'text-rose-400' : 'text-slate-100'} title="Balance at the end of the month">→ {money(m.closing)}</span>
          </span>
        </div>
        {/* In and out, side by side, to the scale of the bigger one. */}
        <div className="flex flex-col gap-1">
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div className="h-full bg-emerald-500/70" style={{ width: `${(m.inflow / scale) * 100}%` }} /></div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div className="h-full bg-rose-500/60" style={{ width: `${(m.outflow / scale) * 100}%` }} /></div>
        </div>
        {m.byKind.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {m.byKind.map((k) => (
              <span key={k.kind} className="inline-flex items-center gap-1.5 text-slate-400">
                <span className={`w-2 h-2 rounded-full ${KIND[k.kind].dot}`} />
                {KIND[k.kind].label}
                <span className={`font-mono tabular-nums ${k.amount > 0 ? 'text-emerald-400' : 'text-slate-300'}`}>{k.amount > 0 ? '+' : ''}{money(k.amount)}</span>
              </span>
            ))}
            <span className={`ml-auto font-mono tabular-nums ${m.net < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>net {m.net > 0 ? '+' : ''}{money(m.net)}</span>
          </div>
        )}
      </div>
      {(
        <div className="px-5 pb-4">
          {m.items.some((i) => typeof i.planBalance === 'number') && (
            <div className="flex gap-4 pb-1 text-[10px] uppercase tracking-wide text-slate-500">
              <span className="w-28 shrink-0" />
              <span className="flex-1" />
              <span className="w-24 shrink-0 text-right">amount</span>
              <span className="w-28 shrink-0 text-right" title="The bank's own balance at the end of the day, from the statements alone; after the last statement, plus what's expected">bank</span>
              <span className="w-28 shrink-0 text-right" title="What the balance would be if everything expected went as planned (it starts again from the bank's each month)">plan</span>
            </div>
          )}
          {[...byDay.entries()].map(([day, list]) => (
            <div key={day} className="flex gap-4 py-1.5 border-t border-slate-800/70">
              <p className={`w-28 shrink-0 text-xs font-mono tabular-nums pt-0.5 ${day < today ? 'text-slate-500' : 'text-slate-400'}`}>{day === today ? 'Today' : dayLabel(day)}</p>
              <ul className="flex-1 min-w-0 space-y-1">
                {list.map((i) => (
                  <ItemRow key={i.key} i={i} money={money} open={openItems.has(i.key)} onToggle={() => onToggleItem(i.key)} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const ItemRow: React.FC<{ i: CalendarItem; money: (n: number) => string; open: boolean; onToggle: () => void }> = ({ i, money, open, onToggle }) => {
  const parts = i.parts && i.parts.length > 1 ? i.parts : i.parts && i.parts.length === 1 && i.parts[0].label !== i.title ? i.parts : undefined;
  return (
    <li>
      <div className="flex items-center gap-2 text-sm">
        <span className={`w-2 h-2 rounded-full shrink-0 ${KIND[i.kind].dot}`} />
        {parts ? (
          <button onClick={onToggle} title={open ? 'Hide the breakdown' : 'Show the breakdown'} className={`flex-1 min-w-0 truncate text-left inline-flex items-center gap-1 hover:text-slate-50 ${i.projected ? 'text-slate-400 italic' : 'text-slate-200'}`}>
            {open ? <ChevronDown className="w-3.5 h-3.5 shrink-0 not-italic" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">{i.title}</span>
          </button>
        ) : (
          <span title={i.title} className={`flex-1 min-w-0 truncate ${i.projected ? 'text-slate-400 italic' : 'text-slate-200'}`}>
            {i.title}
            {i.endDate && i.endDate !== i.date ? <span className="text-slate-500"> · until {dayLabel(i.endDate)}</span> : null}
            {i.dueDate ? <span title="The bank paid it on another day than it was due" className="text-slate-500"> · due {dayLabel(i.dueDate)}, paid {i.dueDate > i.date ? 'early' : 'late'}</span> : null}
            {typeof i.expected === 'number' && typeof i.amount === 'number' && Math.abs(i.expected - i.amount) >= 0.01 ? <span title="What was expected; the amount on the right is what the bank shows" className="text-amber-300/80 not-italic"> · planned {money(i.expected)}</span> : null}
          </span>
        )}
        {i.actual ? (
          i.actual.link ? (
            <a href={i.actual.link} target="_blank" rel="noopener noreferrer" title={`On the bank: ${i.actual.description}. Open its document`} className="shrink-0 inline-flex items-center gap-1 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300 hover:text-emerald-200">
              on the bank <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <span title={`On the bank: ${i.actual.description}`} className="shrink-0 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-300">on the bank</span>
          )
        ) : i.missing ? (
          <span title="Expected, but the bank statements for this period don't show it: not counted in the balance" className="shrink-0 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300">not on the bank</span>
        ) : i.projected ? (
          <span title="Expected: not on the bank yet" className="shrink-0 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">projected</span>
        ) : null}
        {typeof i.amount === 'number' && (
          <span className={`w-24 shrink-0 text-right font-mono tabular-nums text-xs ${i.missing ? 'text-slate-500 line-through' : i.amount > 0 ? 'text-emerald-400' : 'text-slate-300'}`}>{i.amount > 0 ? '+' : ''}{money(i.amount)}</span>
        )}
        {typeof i.balance === 'number' ? (
          <span className={`w-28 shrink-0 text-right font-mono tabular-nums text-xs ${i.balance < 0 ? 'text-rose-400' : 'text-slate-500'}`}>→ {money(i.balance)}</span>
        ) : typeof i.amount === 'number' ? (
          <span className="w-28 shrink-0" />
        ) : null}
        {typeof i.planBalance === 'number' ? (
          <span title="The plan's balance: what was expected, and the bank's figure for what wasn't planned" className={`w-28 shrink-0 text-right font-mono tabular-nums text-xs ${typeof i.balance === 'number' && Math.abs(i.balance - i.planBalance) >= 0.01 ? 'text-amber-300/80' : 'text-slate-600'}`}>{money(i.planBalance)}</span>
        ) : typeof i.amount === 'number' && typeof i.expected !== 'undefined' ? (
          <span className="w-28 shrink-0" />
        ) : null}
      </div>
      {parts && open && (
        <ul className="ml-6 mt-1 mb-2 border-l border-slate-800 pl-3 space-y-0.5">
          {parts.map((p, n) => (
            <li key={n} className="flex items-center gap-2 text-xs text-slate-400">
              <span className="flex-1 min-w-0 truncate" title={p.label}>{p.label}</span>
              <span className="w-24 shrink-0 text-right font-mono tabular-nums">{money(p.amount)}</span>
              <span className="w-28 shrink-0" />
            </li>
          ))}
          {typeof i.amount === 'number' && Math.abs(parts.reduce((n, p) => n + p.amount, 0) - i.amount) > 0.01 && (
            <li className="text-[11px] text-slate-500 italic">Projected {money(parts.reduce((n, p) => n + p.amount, 0))}; the bank paid {money(i.amount)}.</li>
          )}
        </ul>
      )}
    </li>
  );
};

const TripModal: React.FC<{ initial: Trip; isNew: boolean; entities: { id: string; name: string }[]; onClose: () => void; fail: (w: string) => (e: unknown) => void }> = ({ initial, isNew, entities, onClose, fail }) => {
  const [t, setT] = useState<Trip>(initial);
  const set = <K extends keyof Trip>(k: K, v: Trip[K]) => setT((x) => ({ ...x, [k]: v }));
  const num = (v: string) => Number(v.replace(',', '.')) || 0;
  const setCost = (i: number, c: Partial<TripCost>) => set('costs', t.costs.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const valid = t.title.trim() && t.entityId && t.startDate && t.endDate && t.endDate >= t.startDate;
  const setDates = (startDate: string, endDate: string) => setT((x) => ({ ...x, startDate, endDate, perDiemDays: endDate >= startDate ? daysBetween(startDate, endDate) : x.perDiemDays }));
  const submit = () => {
    if (!valid) return;
    void saveTrip({ ...t, title: t.title.trim(), costs: t.costs.filter((c) => c.label.trim() || c.amount) }, isNew).then(onClose).catch(fail('save the trip'));
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className={`${card} w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-50">{isNew ? 'Plan a trip' : `Edit ${initial.title}`}</h2>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>Trip</label><input className={input} value={t.title} onChange={(e) => set('title', e.target.value)} placeholder="Brussels workshop" /></div>
          <div><label className={label}>Destination</label><input className={input} value={t.destination} onChange={(e) => set('destination', e.target.value)} placeholder="Brussels" /></div>
          <div><label className={label}>From</label><input type="date" className={input} value={t.startDate} onChange={(e) => setDates(e.target.value, t.endDate < e.target.value ? e.target.value : t.endDate)} /></div>
          <div><label className={label}>To</label><input type="date" className={input} value={t.endDate} onChange={(e) => setDates(t.startDate, e.target.value)} /></div>
          <div>
            <label className={label}>Paid by</label>
            <select className={input} value={t.entityId} onChange={(e) => set('entityId', e.target.value)}>
              {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div><label className={label}>Traveller</label><input className={input} value={t.traveller} onChange={(e) => set('traveller', e.target.value)} placeholder="Renato Lopes" /></div>
          <div><label className={label}>Per diem a day</label><input inputMode="decimal" className={input} value={t.perDiemDaily || ''} onChange={(e) => set('perDiemDaily', num(e.target.value))} placeholder="175.42" /></div>
          <div><label className={label}>Per diem days</label><input inputMode="decimal" className={input} value={t.perDiemDays || ''} onChange={(e) => set('perDiemDays', num(e.target.value))} /></div>
          <div>
            <label className={label}>Status</label>
            <select className={input} value={t.status} onChange={(e) => set('status', e.target.value as TripStatus)}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-200">Expected costs</h3>
            <button onClick={() => set('costs', [...t.costs, { kind: 'flight', label: '', amount: 0 }])} className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add</button>
          </div>
          {t.costs.map((c, i) => (
            <div key={i} className="grid grid-cols-4 gap-2 items-end mt-2">
              <div>
                <label className={label}>Kind</label>
                <select className={input} value={c.kind} onChange={(e) => setCost(i, { kind: e.target.value as TripCostKind })}>
                  {COST_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div><label className={label}>What</label><input className={input} value={c.label} onChange={(e) => setCost(i, { label: e.target.value })} placeholder="TAP OPO–BRU" /></div>
              <div><label className={label}>Amount</label><input inputMode="decimal" className={input} value={c.amount || ''} onChange={(e) => setCost(i, { amount: num(e.target.value) })} /></div>
              <button onClick={() => set('costs', t.costs.filter((_, j) => j !== i))} className="px-3 py-2 text-xs text-slate-400 hover:text-rose-300">Remove</button>
            </div>
          ))}
        </div>
        <div><label className={label}>Notes</label><textarea className={input} rows={2} value={t.notes} onChange={(e) => set('notes', e.target.value)} /></div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800">Cancel</button>
          <button onClick={submit} disabled={!valid} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-sm text-white">Save</button>
        </div>
      </div>
    </div>
  );
};
