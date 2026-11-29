import { useMemo, useState } from 'react';
import { ArrowLeft, Bus, BookOpen, Cake, Check, ChevronRight, Clock, Tent } from 'lucide-react';
import {
  AREAS, DIRECTIONS, DIRECTION_LABEL, PARENT_STATUSES, PERIOD_LABEL, SERVICES, SERVICE_TYPES,
  cleanContact, cleanRequest, describeRequest, euros, isOpen, matchOffers,
  type Booking, type FieldDef, type Option, type ServiceRequest, type ServiceType,
} from '@shared/lib/platform';
import type { Data, Session, Store } from '../lib/store';
import { Badge, Button, Card, Empty, Field, Input, Modal, Select, StatusBadge, messageOf } from '../components/ui';

const ICON: Record<ServiceType, typeof Bus> = { transport: Bus, study_room: BookOpen, birthday_party: Cake, holiday_camp: Tent };
const TINT: Record<ServiceType, string> = {
  transport: 'bg-sky-100 text-sky-800', study_room: 'bg-emerald-100 text-emerald-800',
  birthday_party: 'bg-pink-100 text-pink-800', holiday_camp: 'bg-amber-100 text-amber-900',
};
const DEFAULTS: Record<string, string> = { children: '1', daysPerWeek: '5', direction: 'round_trip', days: '5', area: 'Coimbra' };

function RequestField({ field, value, onChange }: { field: FieldDef; value: string; onChange: (v: string) => void }) {
  if (field.kind === 'area') {
    return <Select value={value} onChange={(e) => onChange(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</Select>;
  }
  if (field.kind === 'direction') {
    return <Select value={value} onChange={(e) => onChange(e.target.value)}>{DIRECTIONS.map((d) => <option key={d} value={d}>{DIRECTION_LABEL[d]}</option>)}</Select>;
  }
  if (field.kind === 'number') {
    return <Input type="number" inputMode="numeric" min={field.min} max={field.max} value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  if (field.kind === 'date') return <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} />;
  return <Input value={value} placeholder={field.hint} onChange={(e) => onChange(e.target.value)} />;
}

function Price({ option }: { option: Pick<Option, 'priceCents' | 'period'> }) {
  if (option.priceCents == null) return <span className="text-base font-semibold text-stone-700">Sob orçamento</span>;
  return (
    <span className="whitespace-nowrap">
      <span className="text-2xl font-bold text-stone-900">{euros(option.priceCents)}</span>
      <span className="ml-1 text-sm text-stone-500">{PERIOD_LABEL[option.period]}</span>
    </span>
  );
}

export function ParentHome({ data, session, store, onBooked }: { data: Data; session: Session; store: Store; onBooked: () => void }) {
  const [service, setService] = useState<ServiceType | null>(null);
  const [values, setValues] = useState<Record<string, string>>(DEFAULTS);
  const [request, setRequest] = useState<ServiceRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Option | null>(null);

  const options = useMemo(
    () => (service && request ? matchOffers(service, request, data.offers, data.companies) : []),
    [service, request, data.offers, data.companies],
  );
  // Only the services at least one active company has switched on.
  const offered = SERVICE_TYPES.filter((s) => data.companies.some((c) => c.status === 'active' && c.modules.includes(s)));

  if (!service) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">De que é que precisa?</h1>
        <p className="mt-2 text-stone-600">Diga-nos o que procura. Mostramos-lhe as empresas que o podem fazer, cada uma com o seu preço.</p>
        {offered.length === 0 ? (
          <div className="mt-6"><Empty>Ainda não há empresas na plataforma.</Empty></div>
        ) : (
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {offered.map((s) => {
              const Icon = ICON[s];
              return (
                <button key={s} type="button" onClick={() => { setService(s); setRequest(null); setError(null); }}
                  className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:border-teal-700 hover:shadow">
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${TINT[s]}`}><Icon size={24} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-stone-900">{SERVICES[s].label}</span>
                    <span className="block text-sm text-stone-600">{SERVICES[s].blurb}</span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-stone-400" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const def = SERVICES[service];
  const back = () => (request ? setRequest(null) : setService(null));

  return (
    <div>
      <button type="button" onClick={back} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800 hover:underline">
        <ArrowLeft size={16} /> {request ? 'Alterar o pedido' : 'Outro serviço'}
      </button>
      <h1 className="text-2xl font-bold text-stone-900">{def.label}</h1>

      {!request ? (
        <Card className="mt-4">
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              try { setRequest(cleanRequest(service, values)); setError(null); } catch (err) { setError(messageOf(err)); }
            }}
          >
            {def.fields.map((f) => (
              <Field key={f.key} label={f.label}>
                <RequestField field={f} value={values[f.key] ?? ''} onChange={(v) => setValues((old) => ({ ...old, [f.key]: v }))} />
              </Field>
            ))}
            <div className="sm:col-span-2">
              {error && <p className="mb-3 text-sm text-red-700" role="alert">{error}</p>}
              <Button type="submit" className="w-full sm:w-auto">Ver opções e preços</Button>
            </div>
          </form>
        </Card>
      ) : (
        <>
          <p className="mt-1 text-stone-600">{describeRequest(service, request)}</p>
          <div className="mt-4 space-y-3">
            {options.length === 0 && <Empty>Ainda não há empresas para este pedido nesta zona. Experimente outra zona ou outro número de crianças.</Empty>}
            {options.map((o) => (
              <Card key={o.offerId}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: o.companyColor }} />
                      <span className="font-semibold text-stone-900">{o.companyName}</span>
                    </div>
                    <p className="mt-1 text-stone-800">{o.title}</p>
                    {o.description && <p className="mt-0.5 text-sm text-stone-600">{o.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {o.waitingList && <Badge tone="warn"><Clock size={12} className="mr-1" />Sem vagas: lista de espera</Badge>}
                      {o.priceCents == null && <Badge tone="info">A empresa envia o preço</Badge>}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <Price option={o} />
                    {o.priceCents != null && <p className="mt-0.5 text-xs text-stone-500">{o.priceNote} · IVA incluído</p>}
                  </div>
                </div>
                <div className="mt-4 flex justify-end">
                  <Button onClick={() => setChosen(o)}>{o.waitingList ? 'Entrar na lista de espera' : o.priceCents == null ? 'Pedir orçamento' : 'Reservar'}</Button>
                </div>
              </Card>
            ))}
            {options.length > 0 && (
              <p className="text-xs text-stone-500">
                Ordem igual para todas as empresas: primeiro as que têm vagas, depois por preço. {def.unitsNote}.
              </p>
            )}
          </div>
        </>
      )}

      {chosen && request && (
        <Confirm
          option={chosen} service={service} request={request} session={session} store={store} enabled={data.enabled}
          onClose={() => setChosen(null)}
          onDone={() => { setChosen(null); setService(null); setRequest(null); onBooked(); }}
        />
      )}
    </div>
  );
}

function Confirm({ option, service, request, session, store, enabled, onClose, onDone }: {
  option: Option; service: ServiceType; request: ServiceRequest; session: Session; store: Store; enabled: boolean;
  onClose: () => void; onDone: () => void;
}) {
  const [name, setName] = useState(session.name);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    try {
      const contact = cleanContact({ name, phone });
      setBusy(true);
      setError(null);
      await store.createBooking(session, option, service, request, contact);
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <Modal title="Confirmar o pedido" onClose={onClose}>
      <div className="rounded-xl bg-stone-50 p-3 text-sm">
        <p className="font-semibold text-stone-900">{option.companyName} · {option.title}</p>
        <p className="mt-1 text-stone-600">{describeRequest(service, request)}</p>
        <p className="mt-2"><Price option={option} /></p>
      </div>
      <p className="mt-3 text-sm text-stone-600">
        {option.waitingList
          ? 'Fica na lista de espera desta empresa. É avisado quando houver vaga.'
          : option.priceCents == null
            ? 'A empresa recebe o seu pedido e responde-lhe com o preço.'
            : 'A empresa recebe o seu pedido e confirma a reserva. Não paga nada agora.'}
      </p>
      <div className="mt-4 grid gap-4">
        <Field label="O seu nome"><Input value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Telemóvel" hint="Para a empresa falar consigo."><Input value={phone} type="tel" inputMode="tel" autoComplete="tel" onChange={(e) => setPhone(e.target.value)} /></Field>
      </div>
      {!enabled && <p className="mt-3 text-sm text-amber-800">A plataforma ainda não está aberta a pedidos.</p>}
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>Voltar</Button>
        <Button onClick={send} disabled={busy || !enabled}>{busy ? 'A enviar…' : 'Enviar pedido'}</Button>
      </div>
    </Modal>
  );
}

export function BookingSummary({ booking }: { booking: Booking }) {
  return (
    <>
      <p className="font-semibold text-stone-900">{SERVICES[booking.service].label} · {booking.offerTitle}</p>
      <p className="mt-0.5 text-sm text-stone-600">{describeRequest(booking.service, booking.request)}</p>
      <p className="mt-1 text-sm text-stone-800">
        {booking.priceCents == null ? 'Sob orçamento' : `${euros(booking.priceCents)} ${PERIOD_LABEL[booking.period]}`}
        {booking.priceCents != null && <span className="text-stone-500"> · {booking.priceNote}</span>}
      </p>
    </>
  );
}

export function ParentBookings({ data, session, store, onNew }: { data: Data; session: Session; store: Store; onNew: () => void }) {
  const mine = data.bookings.filter((b) => b.parentUid === session.uid);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">Os meus pedidos</h1>
        <Button onClick={onNew}>Novo pedido</Button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      <div className="mt-4 space-y-3">
        {mine.length === 0 && <Empty>Ainda não fez nenhum pedido.</Empty>}
        {mine.map((b) => (
          <Card key={b.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm font-semibold text-teal-900">{b.companyName}</p>
              <StatusBadge status={b.status} />
            </div>
            <div className="mt-1"><BookingSummary booking={b} /></div>
            {b.companyNote && <p className="mt-2 rounded-lg bg-stone-50 p-2 text-sm text-stone-700">{b.companyName}: {b.companyNote}</p>}
            {b.status === 'confirmed' && <p className="mt-2 inline-flex items-center gap-1 text-sm text-emerald-800"><Check size={14} /> A empresa confirmou.</p>}
            {isOpen(b.status) && (
              <div className="mt-3 flex justify-end">
                <Button variant="danger" onClick={() => {
                  if (window.confirm('Cancelar este pedido?')) store.setBookingStatus(b.id, PARENT_STATUSES[0]).catch((e) => setError(messageOf(e)));
                }}>Cancelar pedido</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
