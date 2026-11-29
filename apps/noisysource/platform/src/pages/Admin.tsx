import { useState } from 'react';
import { Check, ExternalLink, Minus, Plus } from 'lucide-react';
import {
  AREAS, BOOKING_FEE_CENTS, EXTRA_CHILD_CENTS, MODULES, MODULE_IDS, PLANS, PLAN_IDS, cleanAccount, cleanCompanyProfile, euros, monthlyFee,
  type Account, type Company, type ModuleId, type PlanId,
} from '@shared/lib/platform';
import type { Data, Session, Store } from '../lib/store';
import { Badge, Button, Card, Empty, Field, Input, Modal, Select, Tabs, TextArea, messageOf } from '../components/ui';
import { FeeLines, confirmedThisMonth } from './Company';

const TABS = [
  { id: 'empresas', label: 'Empresas' },
  { id: 'precos', label: 'Planos e preços' },
  { id: 'demo', label: 'Abertura e demonstração' },
] as const;
export type AdminTab = (typeof TABS)[number]['id'];
export const isAdminTab = (v: string): v is AdminTab => TABS.some((t) => t.id === v);

export function PlatformAdmin({ data, session, store, tab, onTab, onOpenCompany }: {
  data: Data; session: Session; store: Store; tab: AdminTab; onTab: (t: AdminTab) => void; onOpenCompany: (id: string) => void;
}) {
  return (
    <div>
      <h1 className="text-2xl font-bold text-stone-900">Plataforma</h1>
      <p className="mb-4 text-sm text-stone-500">As empresas, o que cada uma pode fazer e o que paga.</p>
      <Tabs tabs={TABS} value={tab} onChange={onTab} />
      {tab === 'empresas' && <Companies data={data} store={store} onOpenCompany={onOpenCompany} />}
      {tab === 'precos' && <Pricing />}
      {tab === 'demo' && <Demo data={data} session={session} store={store} />}
    </div>
  );
}

function Companies({ data, store, onOpenCompany }: { data: Data; store: Store; onOpenCompany: (id: string) => void }) {
  const [editing, setEditing] = useState<Company | 'new' | null>(null);
  const total = data.companies.reduce((sum, c) => {
    const a = data.accounts[c.id];
    return sum + (a && c.status === 'active' ? monthlyFee(a, confirmedThisMonth(data.bookings, c.id)).totalCents : 0);
  }, 0);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">
          {data.companies.length} {data.companies.length === 1 ? 'empresa' : 'empresas'} · receita deste mês: <strong className="text-stone-900">{euros(total)}</strong>
        </p>
        <Button onClick={() => setEditing('new')}><Plus size={16} /> Nova empresa</Button>
      </div>
      {data.companies.length === 0 && <Empty>Ainda não há empresas. Crie uma, ou crie as empresas de demonstração no separador “Abertura e demonstração”.</Empty>}
      <div className="space-y-3">
        {data.companies.map((c) => {
          const a = data.accounts[c.id];
          const confirmed = confirmedThisMonth(data.bookings, c.id);
          return (
            <Card key={c.id}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="h-9 w-9 shrink-0 rounded-xl" style={{ backgroundColor: c.color }} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-stone-900">
                    {c.name}
                    {c.demo && <Badge tone="info">Demo</Badge>}
                    {c.status === 'paused' && <Badge tone="warn">Em pausa</Badge>}
                  </p>
                  <p className="text-sm text-stone-600">
                    {c.area}{a && ` · Plano ${PLANS[a.plan].label} · ${a.activeChildren} crianças · ${c.modules.length} ${c.modules.length === 1 ? 'módulo ligado' : 'módulos ligados'}`}
                  </p>
                </div>
                {a && <p className="text-right text-sm"><span className="block text-lg font-bold tabular-nums text-stone-900">{euros(monthlyFee(a, confirmed).totalCents)}</span><span className="text-stone-500">este mês</span></p>}
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button variant="ghost" onClick={() => onOpenCompany(c.id)}><ExternalLink size={16} /> Abrir back office</Button>
                <Button variant="secondary" onClick={() => setEditing(c)}>Plano e acesso</Button>
              </div>
            </Card>
          );
        })}
      </div>
      {editing && <CompanyEditor company={editing === 'new' ? null : editing} account={editing === 'new' ? undefined : data.accounts[editing.id]} data={data} store={store} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CompanyEditor({ company, account, data, store, onClose }: { company: Company | null; account: Account | undefined; data: Data; store: Store; onClose: () => void }) {
  const [name, setName] = useState(company?.name ?? '');
  const [area, setArea] = useState(company?.area ?? 'Coimbra');
  const [plan, setPlan] = useState<PlanId>(account?.plan ?? 'starter');
  const [addOns, setAddOns] = useState<ModuleId[]>(account?.addOns ?? []);
  const [children, setChildren] = useState(String(account?.activeChildren ?? 0));
  const [contactEmail, setContactEmail] = useState(account?.contactEmail ?? '');
  const [members, setMembers] = useState((account?.members ?? []).join('\n'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const addOnChoices = MODULE_IDS.filter((m) => MODULES[m].addOnCents != null && !PLANS[plan].modules.includes(m));

  let preview: Account | null = null;
  try { preview = cleanAccount({ plan, addOns, activeChildren: children, contactEmail, members: members.split(/[\s,;]+/) }); } catch { /* shown on save */ }

  const act = async (fn: () => Promise<unknown>) => {
    try { setBusy(true); setError(null); await fn(); onClose(); } catch (e) { setError(messageOf(e)); setBusy(false); }
  };
  const save = () => act(async () => {
    const next = cleanAccount({ plan, addOns, activeChildren: children, contactEmail, members: members.split(/[\s,;]+/) });
    if (company) await store.saveAccount(company, next);
    else await store.createCompany(cleanCompanyProfile({ name, area, description: '', color: '#0f766e' }), next);
  });

  return (
    <Modal title={company ? `${company.name}: plano e acesso` : 'Nova empresa'} onClose={onClose}>
      <div className="grid gap-4">
        {!company && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome da empresa"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Zona"><Select value={area} onChange={(e) => setArea(e.target.value)}>{AREAS.map((a) => <option key={a}>{a}</option>)}</Select></Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plano">
            <Select value={plan} onChange={(e) => setPlan(e.target.value as PlanId)}>
              {PLAN_IDS.map((p) => <option key={p} value={p}>{PLANS[p].label} · {euros(PLANS[p].monthlyCents)}/mês</option>)}
            </Select>
          </Field>
          <Field label="Crianças ativas"><Input type="number" min={0} value={children} onChange={(e) => setChildren(e.target.value)} /></Field>
        </div>
        {addOnChoices.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-stone-700">Extras</legend>
            <div className="space-y-2">
              {addOnChoices.map((m) => (
                <label key={m} className="flex items-center gap-3 text-sm text-stone-800">
                  <input type="checkbox" className="h-5 w-5 accent-teal-800" checked={addOns.includes(m)}
                    onChange={(e) => setAddOns(e.target.checked ? [...addOns, m] : addOns.filter((x) => x !== m))} />
                  {MODULES[m].label} · {euros(MODULES[m].addOnCents!)}/mês
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field label="Email de contacto da empresa"><Input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} /></Field>
        <Field label="Quem pode abrir o back office" hint="Um email por linha. Cada pessoa entra com a sua conta Google.">
          <TextArea value={members} placeholder="nome@empresa.pt" onChange={(e) => setMembers(e.target.value)} />
        </Field>
        {preview && <div className="rounded-xl bg-stone-50 p-3"><FeeLines account={preview} confirmed={company ? confirmedThisMonth(data.bookings, company.id) : 0} /></div>}
      </div>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          {company && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => act(() => store.setCompanyStatus(company.id, company.status === 'active' ? 'paused' : 'active'))}>
                {company.status === 'active' ? 'Pôr em pausa' : 'Reativar'}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => { if (window.confirm(`Apagar ${company.name}, com os seus serviços e pedidos? Não dá para desfazer.`)) act(() => store.deleteCompany(company.id)); }}>Apagar</Button>
            </>
          )}
        </div>
        <Button onClick={save} disabled={busy}>{busy ? 'A guardar…' : company ? 'Guardar' : 'Criar empresa'}</Button>
      </div>
    </Modal>
  );
}

function Pricing() {
  return (
    <div className="space-y-4">
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left">
              <th className="pb-3 pr-3 font-medium text-stone-500">Módulo</th>
              {PLAN_IDS.map((p) => (
                <th key={p} className="pb-3 text-center">
                  <span className="block font-bold text-stone-900">{PLANS[p].label}</span>
                  <span className="block font-semibold text-teal-800">{euros(PLANS[p].monthlyCents)}/mês</span>
                  <span className="block text-xs font-normal text-stone-500">até {PLANS[p].includedChildren} crianças</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULE_IDS.map((m) => (
              <tr key={m} className="border-t border-stone-100">
                <td className="py-2 pr-3 text-stone-800">
                  {MODULES[m].label} {MODULES[m].status === 'planned' && <Badge>Em breve</Badge>}
                </td>
                {PLAN_IDS.map((p) => (
                  <td key={p} className="py-2 text-center">
                    {PLANS[p].modules.includes(m)
                      ? <Check size={18} className="mx-auto text-emerald-700" aria-label="Incluído" />
                      : MODULES[m].addOnCents != null
                        ? <span className="text-xs text-stone-600">+{euros(MODULES[m].addOnCents!)}</span>
                        : <Minus size={16} className="mx-auto text-stone-300" aria-label="Não incluído" />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card>
        <ul className="space-y-1 text-sm text-stone-700">
          <li>Cada criança ativa acima do plano: <strong>{euros(EXTRA_CHILD_CENTS)}</strong> por mês.</li>
          <li>Cada reserva confirmada que veio pela plataforma: <strong>{euros(BOOKING_FEE_CENTS)}</strong>.</li>
          <li>As empresas recebem dos pais diretamente; a plataforma fatura às empresas no fim do mês.</li>
        </ul>
        <p className="mt-3 text-xs text-stone-500">Proposta inicial, sem IVA, para testar com as primeiras empresas. Os valores estão em packages/shared/lib/platform.ts.</p>
      </Card>
    </div>
  );
}

function Demo({ data, session, store }: { data: Data; session: Session; store: Store }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: string }>({});
  const act = (done: string, fn: () => Promise<unknown>) => {
    setState({ busy: true });
    fn().then(() => setState({ done }), (e) => setState({ error: messageOf(e) }));
  };
  const demoCount = data.companies.filter((c) => c.demo).length;
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="font-semibold text-stone-900">Pedidos dos pais</h2>
        <p className="mt-1 text-sm text-stone-600">
          {data.enabled ? 'A plataforma está aberta: os pais podem fazer pedidos.' : 'A plataforma está fechada: os pais veem as opções mas não conseguem fazer pedidos.'}
        </p>
        <div className="mt-3"><Button variant={data.enabled ? 'secondary' : 'primary'} disabled={state.busy} onClick={() => act(data.enabled ? 'Plataforma fechada.' : 'Plataforma aberta.', () => store.setEnabled(!data.enabled))}>{data.enabled ? 'Fechar a plataforma' : 'Abrir a plataforma'}</Button></div>
      </Card>
      <Card>
        <h2 className="font-semibold text-stone-900">Empresas de demonstração</h2>
        <p className="mt-1 text-sm text-stone-600">
          Cinco empresas inventadas que, juntas, cobrem todos os serviços e regras de preço: uma carrinha cheia com lista de espera, um transporte sob orçamento, festas com mínimo e máximo de crianças.
          {session.mode === 'demo' ? ' Nesta demonstração os dados ficam só neste navegador.' : ' Ficam marcadas como “Demo” e apagam-se todas de uma vez.'}
        </p>
        <p className="mt-2 text-sm text-stone-700">Agora: {demoCount} {demoCount === 1 ? 'empresa' : 'empresas'} de demonstração.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={state.busy} onClick={() => act('Empresas de demonstração criadas.', () => store.seedDemo())}>{session.mode === 'demo' ? 'Repor a demonstração' : 'Criar empresas de demonstração'}</Button>
          <Button variant="danger" disabled={state.busy || demoCount === 0} onClick={() => { if (window.confirm('Apagar as empresas de demonstração, com os seus serviços e pedidos?')) act('Dados de demonstração apagados.', () => store.clearDemo()); }}>Apagar dados de demonstração</Button>
        </div>
        {state.done && <p className="mt-3 text-sm text-emerald-700">{state.done}</p>}
        {state.error && <p className="mt-3 text-sm text-red-700" role="alert">{state.error}</p>}
      </Card>
    </div>
  );
}
