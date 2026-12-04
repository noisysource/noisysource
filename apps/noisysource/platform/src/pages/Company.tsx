import { useState } from 'react';
import { Mail, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import {
  AREAS, COMPANY_STATUSES, MODULES, MODULE_IDS, PERIOD_LABEL, PLANS, PLAN_IDS, PRICING_KINDS, PRICING_KIND_LABEL, SERVICES,
  SERVICE_TYPES, VAT_CODES, cleanCompanyProfile, cleanOffer, describePrice, euros, monthlyFee, priceOf,
  type Account, type Booking, type BookingStatus, type Company, type ModuleId, type Offer, type PricingKind, type ServiceType,
} from '@shared/lib/platform';
import type { Data, OfferFields, Store } from '../lib/store';
import { Badge, Button, Card, Empty, Field, Input, Modal, Select, StatusBadge, Tabs, TextArea, eurosInput, messageOf, parseEuros } from '../components/ui';
import { BookingSummary } from './Parent';

const TABS = [
  { id: 'pedidos', label: 'Pedidos' },
  { id: 'servicos', label: 'Serviços' },
  { id: 'funcionalidades', label: 'Funcionalidades' },
  { id: 'perfil', label: 'Perfil' },
  { id: 'plano', label: 'Plano' },
] as const;
export type CompanyTab = (typeof TABS)[number]['id'];
export const isCompanyTab = (v: string): v is CompanyTab => TABS.some((t) => t.id === v);

const ACTION_LABEL: Record<string, string> = { confirmed: 'Confirmar', declined: 'Recusar', waiting: 'Lista de espera' };

/** Confirmed bookings in the current calendar month: what the booking fee counts. */
export const confirmedThisMonth = (bookings: Booking[], companyId: string): number => {
  const now = new Date();
  return bookings.filter((b) => {
    const d = new Date(b.updatedAt);
    return b.companyId === companyId && b.status === 'confirmed' && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;
};

export function CompanyBackOffice({ company, account, data, store, tab, onTab }: {
  company: Company; account: Account | undefined; data: Data; store: Store; tab: CompanyTab; onTab: (t: CompanyTab) => void;
}) {
  const bookings = data.bookings.filter((b) => b.companyId === company.id);
  const offers = data.offers.filter((o) => o.companyId === company.id);
  const pending = bookings.filter((b) => b.status === 'requested' || b.status === 'waiting').length;
  const [error, setError] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => { setError(null); p.catch((e) => setError(messageOf(e))); };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="h-10 w-10 shrink-0 rounded-xl" style={{ backgroundColor: company.color }} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-stone-900">{company.name}</h1>
          <p className="text-sm text-stone-500">Back office · {company.area}</p>
        </div>
        {company.demo && <Badge tone="info">Empresa de demonstração</Badge>}
        {company.status === 'paused' && <Badge tone="warn">Em pausa: não aparece aos pais</Badge>}
      </div>
      <Tabs tabs={TABS.map((t) => (t.id === 'pedidos' ? { ...t, count: pending } : t))} value={tab} onChange={onTab} />
      {error && <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}

      {tab === 'pedidos' && <Bookings bookings={bookings} onStatus={(id, s, note) => run(store.setBookingStatus(id, s, note))} />}
      {tab === 'servicos' && <Offers company={company} offers={offers} store={store} run={run} />}
      {tab === 'funcionalidades' && <Modules company={company} account={account} onChange={(m) => run(store.setModules(company.id, m))} />}
      {tab === 'perfil' && <Profile company={company} onSave={(p) => store.saveProfile(company.id, p)} />}
      {tab === 'plano' && <Plan account={account} confirmed={confirmedThisMonth(data.bookings, company.id)} />}
    </div>
  );
}

function Bookings({ bookings, onStatus }: { bookings: Booking[]; onStatus: (id: string, s: BookingStatus, note: string) => void }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  if (bookings.length === 0) return <Empty>Ainda não há pedidos. Aparecem aqui quando um pai escolher a sua empresa.</Empty>;
  return (
    <div className="space-y-3">
      {bookings.map((b) => {
        const note = notes[b.id] ?? b.companyNote;
        return (
          <Card key={b.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><BookingSummary booking={b} /></div>
              <StatusBadge status={b.status} />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-700">
              <span className="font-medium">{b.parentName}</span>
              <a className="inline-flex items-center gap-1 text-teal-800 hover:underline" href={`tel:${b.parentPhone.replace(/\s/g, '')}`}><Phone size={14} />{b.parentPhone}</a>
              <a className="inline-flex items-center gap-1 text-teal-800 hover:underline" href={`mailto:${b.parentEmail}`}><Mail size={14} />{b.parentEmail}</a>
            </div>
            {b.status !== 'cancelled' && (
              <div className="mt-3 border-t border-stone-100 pt-3">
                <Field label="Mensagem para os pais (opcional)">
                  <Input value={note} maxLength={500} placeholder={b.priceCents == null ? 'Por exemplo: o preço é 120 € por mês.' : 'Por exemplo: começamos na segunda-feira.'}
                    onChange={(e) => setNotes((n) => ({ ...n, [b.id]: e.target.value }))} />
                </Field>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  {COMPANY_STATUSES.filter((s) => s !== b.status).map((s) => (
                    <Button key={s} variant={s === 'confirmed' ? 'primary' : s === 'declined' ? 'danger' : 'secondary'} onClick={() => onStatus(b.id, s, note.trim())}>
                      {ACTION_LABEL[s]}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function Offers({ company, offers, store, run }: { company: Company; offers: Offer[]; store: Store; run: (p: Promise<unknown>) => void }) {
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
  const services = SERVICE_TYPES.filter((s) => company.modules.includes(s));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">O que os pais podem reservar, e como se calcula o preço.</p>
        <Button onClick={() => setEditing('new')} disabled={services.length === 0}><Plus size={16} /> Novo serviço</Button>
      </div>
      {services.length === 0 && <Empty>Ligue pelo menos um serviço em Funcionalidades para criar ofertas.</Empty>}
      <div className="space-y-3">
        {offers.map((o) => {
          const off = !company.modules.includes(o.service);
          return (
            <Card key={o.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{SERVICES[o.service].label}</p>
                  <p className="font-semibold text-stone-900">{o.title}</p>
                  <p className="mt-1 text-sm text-stone-700">{priceLine(o)}</p>
                  <p className="mt-1 text-sm text-stone-500">
                    {o.areas.length ? o.areas.join(', ') : 'Todas as zonas'}
                    {o.spotsLeft != null && ` · ${o.spotsLeft} ${o.spotsLeft === 1 ? 'vaga' : 'vagas'}`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!o.active && <Badge>Desligado</Badge>}
                    {off && <Badge tone="warn">Serviço desligado em Funcionalidades</Badge>}
                    {o.pricing.kind === 'quote' && !company.modules.includes('quotes') && <Badge tone="warn">Precisa de “Pedidos de orçamento”</Badge>}
                    {o.vat === 'por_confirmar' && <Badge tone="warn">IVA por confirmar</Badge>}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" aria-label={`Editar ${o.title}`} onClick={() => setEditing(o)}><Pencil size={16} /></Button>
                  <Button variant="danger" aria-label={`Apagar ${o.title}`} onClick={() => { if (window.confirm(`Apagar “${o.title}”?`)) run(store.deleteOffer(o.id)); }}><Trash2 size={16} /></Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      {editing && (
        <OfferEditor
          offer={editing === 'new' ? null : editing} services={editing === 'new' ? services : SERVICE_TYPES.filter((s) => services.includes(s) || s === editing.service)}
          onClose={() => setEditing(null)}
          onSave={async (fields) => { await store.saveOffer(company.id, editing === 'new' ? null : editing.id, fields); setEditing(null); }}
        />
      )}
    </div>
  );
}

function priceLine(o: Offer): string {
  const unit = SERVICES[o.service].unitLabel;
  const period = PERIOD_LABEL[SERVICES[o.service].period];
  switch (o.pricing.kind) {
    case 'per_unit': return `${euros(o.pricing.unitCents)} por ${unit}`;
    case 'base_included': return `${euros(o.pricing.baseCents)} até ${o.pricing.includedUnits} (${unit}), depois ${euros(o.pricing.extraUnitCents)} cada`;
    case 'fixed': return `${euros(o.pricing.amountCents)} ${period}`;
    case 'quote': return 'Sob orçamento';
  }
}

function OfferEditor({ offer, services, onClose, onSave }: {
  offer: Offer | null; services: ServiceType[]; onClose: () => void; onSave: (f: OfferFields) => Promise<void>;
}) {
  const p = offer?.pricing;
  const [service, setService] = useState<ServiceType>(offer?.service ?? services[0]);
  const [title, setTitle] = useState(offer?.title ?? '');
  const [description, setDescription] = useState(offer?.description ?? '');
  const [kind, setKind] = useState<PricingKind>(p?.kind ?? 'per_unit');
  const [amount, setAmount] = useState(p ? eurosInput(p.kind === 'per_unit' ? p.unitCents : p.kind === 'base_included' ? p.baseCents : p.kind === 'fixed' ? p.amountCents : 0) : '');
  const [included, setIncluded] = useState(p?.kind === 'base_included' ? String(p.includedUnits) : '10');
  const [extra, setExtra] = useState(p?.kind === 'base_included' ? eurosInput(p.extraUnitCents) : '');
  const [vat, setVat] = useState(String(offer?.vat ?? 'por_confirmar'));
  const [areas, setAreas] = useState<string[]>(offer?.areas ?? []);
  const [minChildren, setMin] = useState(offer?.minChildren?.toString() ?? '');
  const [maxChildren, setMax] = useState(offer?.maxChildren?.toString() ?? '');
  const [spots, setSpots] = useState(offer?.spotsLeft?.toString() ?? '');
  const [active, setActive] = useState(offer?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unit = SERVICES[service].unitLabel;

  function pricing(): unknown {
    const a = parseEuros(amount);
    if (kind === 'quote') return { kind };
    if (a == null) throw new Error('Preço: escreva um valor, por exemplo 7,50.');
    if (kind === 'per_unit') return { kind, unitCents: a };
    if (kind === 'fixed') return { kind, amountCents: a };
    const e = parseEuros(extra);
    if (e == null) throw new Error('Preço por unidade extra: escreva um valor.');
    return { kind, baseCents: a, includedUnits: Number(included), extraUnitCents: e };
  }
  let example: string | null = null;
  try {
    const rule = cleanOffer({ service, title: 'x', pricing: pricing() }).pricing;
    const units = service === 'transport' ? 40 : service === 'study_room' ? 5 : service === 'birthday_party' ? 15 : 5;
    const price = priceOf(rule, units);
    if (price != null) example = `Exemplo: ${units} × ${unit} = ${euros(price)} (${describePrice(service, rule, units)})`;
  } catch { /* shown on save */ }

  async function save() {
    try {
      const fields = cleanOffer({
        service, title, description, active, pricing: pricing(), vat: /^\d+$/.test(vat) ? Number(vat) : vat,
        areas, minChildren, maxChildren, spotsLeft: spots,
      });
      setBusy(true);
      await onSave(fields);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <Modal title={offer ? 'Editar serviço' : 'Novo serviço'} onClose={onClose}>
      <div className="grid gap-4">
        <Field label="Serviço">
          <Select value={service} onChange={(e) => setService(e.target.value as ServiceType)}>
            {services.map((s) => <option key={s} value={s}>{SERVICES[s].label}</option>)}
          </Select>
        </Field>
        <Field label="Título"><Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Descrição"><TextArea value={description} maxLength={400} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Como se calcula o preço" hint={`Unidade deste serviço: ${unit}. ${SERVICES[service].unitsNote}.`}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as PricingKind)}>
            {PRICING_KINDS.map((k) => <option key={k} value={k}>{PRICING_KIND_LABEL[k]}</option>)}
          </Select>
        </Field>
        {kind !== 'quote' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={kind === 'per_unit' ? `Preço por ${unit} (€)` : kind === 'fixed' ? 'Preço (€)' : 'Preço base (€)'} hint="Com IVA incluído.">
              <Input value={amount} inputMode="decimal" placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
            </Field>
            {kind === 'base_included' && (
              <>
                <Field label="Unidades incluídas"><Input type="number" min={0} value={included} onChange={(e) => setIncluded(e.target.value)} /></Field>
                <Field label={`Preço por ${unit} extra (€)`}><Input value={extra} inputMode="decimal" placeholder="0,00" onChange={(e) => setExtra(e.target.value)} /></Field>
              </>
            )}
            <Field label="Taxa de IVA">
              <Select value={vat} onChange={(e) => setVat(e.target.value)}>
                {VAT_CODES.map((v) => <option key={v} value={String(v)}>{typeof v === 'number' ? `${v}%` : v === 'isento' ? 'Isento' : 'Por confirmar'}</option>)}
              </Select>
            </Field>
          </div>
        )}
        {example && <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{example}</p>}
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-stone-700">Zonas servidas <span className="font-normal text-stone-500">(nenhuma marcada = todas)</span></legend>
          <div className="flex flex-wrap gap-2">
            {AREAS.map((a) => {
              const on = areas.includes(a);
              return (
                <button key={a} type="button" aria-pressed={on} onClick={() => setAreas(on ? areas.filter((x) => x !== a) : [...areas, a])}
                  className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-teal-800 bg-teal-800 text-white' : 'border-stone-300 bg-white text-stone-700'}`}>{a}</button>
              );
            })}
          </div>
        </fieldset>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Mín. crianças"><Input type="number" min={0} value={minChildren} onChange={(e) => setMin(e.target.value)} /></Field>
          <Field label="Máx. crianças"><Input type="number" min={0} value={maxChildren} onChange={(e) => setMax(e.target.value)} /></Field>
          <Field label="Vagas"><Input type="number" min={0} value={spots} placeholder="sem limite" onChange={(e) => setSpots(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-3 text-sm text-stone-800">
          <input type="checkbox" className="h-5 w-5 accent-teal-800" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Visível para os pais
        </label>
      </div>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={save} disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</Button>
      </div>
    </Modal>
  );
}

/** The cheapest plan that includes a module, for "available from…". */
const firstPlanWith = (m: ModuleId) => PLAN_IDS.find((p) => PLANS[p].modules.includes(m))!;

function Modules({ company, account, onChange }: { company: Company; account: Account | undefined; onChange: (m: ModuleId[]) => void }) {
  if (!account) return <Empty>Sem acesso à conta desta empresa.</Empty>;
  const groups = [
    { title: 'Serviços que oferece', ids: MODULE_IDS.filter((m) => MODULES[m].kind === 'service') },
    { title: 'Funcionalidades do back office', ids: MODULE_IDS.filter((m) => MODULES[m].kind === 'capability') },
  ];
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">{g.title}</h2>
          <div className="space-y-2">
            {g.ids.map((m) => {
              const def = MODULES[m];
              const available = account.available.includes(m);
              const on = company.modules.includes(m);
              return (
                <Card key={m} className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-stone-900">
                      {def.label}
                      {def.status === 'planned' && <Badge>Em breve</Badge>}
                    </p>
                    <p className="text-sm text-stone-600">{def.description}</p>
                    {!available && (
                      <p className="mt-1 text-sm text-amber-800">
                        {def.addOnCents != null
                          ? `Extra de ${euros(def.addOnCents)} por mês, ou incluído no plano ${PLANS[firstPlanWith(m)].label}. Peça à KidClub.`
                          : `Incluído a partir do plano ${PLANS[firstPlanWith(m)].label}.`}
                      </p>
                    )}
                  </div>
                  <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                    <input type="checkbox" className="peer sr-only" checked={on} disabled={!available} aria-label={def.label}
                      onChange={() => onChange(on ? company.modules.filter((x) => x !== m) : [...company.modules, m])} />
                    <span className="h-7 w-12 rounded-full bg-stone-300 transition peer-checked:bg-teal-700 peer-disabled:opacity-40 peer-focus-visible:ring-2 peer-focus-visible:ring-teal-700 peer-focus-visible:ring-offset-2" />
                    <span className="absolute left-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
                  </label>
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Profile({ company, onSave }: { company: Company; onSave: (p: ReturnType<typeof cleanCompanyProfile>) => Promise<void> }) {
  const [name, setName] = useState(company.name);
  const [description, setDescription] = useState(company.description);
  const [area, setArea] = useState(company.area);
  const [color, setColor] = useState(company.color);
  const [state, setState] = useState<{ error?: string; saved?: boolean; busy?: boolean }>({});
  async function save() {
    try {
      const profile = cleanCompanyProfile({ name, description, area, color });
      setState({ busy: true });
      await onSave(profile);
      setState({ saved: true });
    } catch (e) {
      setState({ error: messageOf(e) });
    }
  }
  return (
    <Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da empresa"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Zona"><Select value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Descrição" hint="O que os pais leem sobre a empresa."><TextArea value={description} maxLength={400} onChange={(e) => setDescription(e.target.value)} /></Field></div>
        <Field label="Cor"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-11 w-20 rounded-xl border border-stone-300 bg-white p-1" /></Field>
      </div>
      {state.error && <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p>}
      <div className="mt-5 flex items-center justify-end gap-3">
        {state.saved && <span className="text-sm text-emerald-700">Guardado.</span>}
        <Button onClick={save} disabled={state.busy}>{state.busy ? 'A guardar…' : 'Guardar'}</Button>
      </div>
    </Card>
  );
}

export function FeeLines({ account, confirmed }: { account: Account; confirmed: number }) {
  const fee = monthlyFee(account, confirmed);
  return (
    <table className="w-full text-sm">
      <tbody>
        {fee.lines.map((l) => (
          <tr key={l.label} className="border-b border-stone-100">
            <td className="py-2 pr-3 text-stone-700">{l.label}</td>
            <td className="py-2 text-right tabular-nums text-stone-900">{euros(l.cents)}</td>
          </tr>
        ))}
        <tr>
          <td className="pt-3 font-semibold text-stone-900">Total deste mês</td>
          <td className="pt-3 text-right text-lg font-bold tabular-nums text-stone-900">{euros(fee.totalCents)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Plan({ account, confirmed }: { account: Account | undefined; confirmed: number }) {
  if (!account) return <Empty>Sem acesso à conta desta empresa.</Empty>;
  return (
    <Card>
      <p className="text-sm text-stone-500">O seu plano</p>
      <p className="text-xl font-bold text-stone-900">{PLANS[account.plan].label}</p>
      <p className="mt-1 text-sm text-stone-600">{account.activeChildren} crianças ativas · {confirmed} {confirmed === 1 ? 'reserva confirmada' : 'reservas confirmadas'} este mês</p>
      <div className="mt-4"><FeeLines account={account} confirmed={confirmed} /></div>
      <p className="mt-4 text-xs text-stone-500">Valores sem IVA, a faturar pela KidClub. Para mudar de plano ou juntar um extra, fale com a KidClub.</p>
    </Card>
  );
}
