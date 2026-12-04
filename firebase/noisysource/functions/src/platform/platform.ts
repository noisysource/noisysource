// A copy of packages/shared/lib/platform.ts (the KidClub platform's logic).
// This codebase type-checks with rootDir src, so it can't import that file;
// platform.test.ts fails when the part below the marker differs from it.
// Edit packages/shared/lib/platform.ts, then copy it here.
// ---- mirrored below: packages/shared/lib/platform.ts = firebase/noisysource/functions/src/platform/platform.ts ----
// The KidClub platform: one place where parents say what they need (transport,
// a birthday party, a holiday camp, a study room) and see which companies can
// provide it, each with its price. Every company is a tenant with its own back
// office; what a company can do is a set of modules, some in its plan, some
// add-ons.
// Pure logic only (no Firebase), shared by the app (apps/noisysource/platform)
// and the callable that creates bookings
// (firebase/noisysource/functions/src/platform/). Edit this file, then copy it
// there: a test fails when the two differ.
//
// Money is integer cents, VAT included (the repo's VAT convention), and every
// offer carries its VAT code. Labels shown to parents and companies are in
// Portuguese; the code is in English.

// ── Services ────────────────────────────────────────────────────────────────

export const SERVICE_TYPES = ['transport', 'study_room', 'birthday_party', 'holiday_camp'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

/** Where a service can be asked for. One list, so a request and an offer's coverage always match. */
export const AREAS = [
  'Coimbra', 'Cantanhede', 'Condeixa-a-Nova', 'Figueira da Foz', 'Lousã', 'Mealhada',
  'Miranda do Corvo', 'Montemor-o-Velho', 'Penacova', 'Soure',
] as const;

export const DIRECTIONS = ['round_trip', 'morning', 'afternoon'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const DIRECTION_LABEL: Record<Direction, string> = {
  round_trip: 'Ida e volta',
  morning: 'Só de manhã (ida)',
  afternoon: 'Só à tarde (volta)',
};

export type FieldKind = 'area' | 'text' | 'number' | 'date' | 'direction';
export interface FieldDef {
  key: 'area' | 'children' | 'school' | 'daysPerWeek' | 'direction' | 'date' | 'days';
  label: string;
  kind: FieldKind;
  min?: number;
  max?: number;
  optional?: boolean;
  hint?: string;
}

/** What a parent asked for. Every service uses `area` and `children`; the rest depends on the service. */
export interface ServiceRequest {
  area: string;
  children: number;
  school?: string;
  daysPerWeek?: number;
  direction?: Direction;
  date?: string; // YYYY-MM-DD
  days?: number;
}

export type Period = 'month' | 'event' | 'booking';
export const PERIOD_LABEL: Record<Period, string> = {
  month: 'por mês',
  event: 'por festa',
  booking: 'no total',
};

export interface ServiceDef {
  label: string;
  blurb: string;
  fields: FieldDef[];
  /** What a price rule counts: one unit of it. */
  unitLabel: string;
  period: Period;
  /** A plain note on how the units are counted, shown next to the price. */
  unitsNote: string;
}

const AREA: FieldDef = { key: 'area', label: 'Zona', kind: 'area' };
const CHILDREN = (max: number, min = 1): FieldDef => ({ key: 'children', label: 'Número de crianças', kind: 'number', min, max });

/** Weeks a monthly price counts. A convention, so two companies' prices compare. */
export const WEEKS_PER_MONTH = 4;

export const SERVICES: Record<ServiceType, ServiceDef> = {
  transport: {
    label: 'Transporte escolar',
    blurb: 'Levar e trazer as crianças da escola, todas as semanas.',
    fields: [
      AREA,
      { key: 'school', label: 'Escola', kind: 'text', hint: 'Nome da escola ou colégio' },
      CHILDREN(6),
      { key: 'daysPerWeek', label: 'Dias por semana', kind: 'number', min: 1, max: 5 },
      { key: 'direction', label: 'Viagens', kind: 'direction' },
    ],
    unitLabel: 'viagem',
    period: 'month',
    unitsNote: `Viagens num mês de ${WEEKS_PER_MONTH} semanas`,
  },
  study_room: {
    label: 'Sala de estudo',
    blurb: 'Acompanhamento ao estudo depois das aulas.',
    fields: [AREA, CHILDREN(6), { key: 'daysPerWeek', label: 'Dias por semana', kind: 'number', min: 1, max: 5 }],
    unitLabel: 'dia por semana',
    period: 'month',
    unitsNote: 'Dias por semana, por criança',
  },
  birthday_party: {
    label: 'Festa de aniversário',
    blurb: 'Uma festa organizada, com espaço e animação.',
    fields: [AREA, { key: 'date', label: 'Data da festa', kind: 'date' }, CHILDREN(60, 2)],
    unitLabel: 'criança',
    period: 'event',
    unitsNote: 'Crianças na festa',
  },
  holiday_camp: {
    label: 'Campo de férias',
    blurb: 'Natal, Páscoa e verão: dias de atividades nas férias.',
    fields: [
      AREA,
      { key: 'date', label: 'Primeiro dia', kind: 'date' },
      { key: 'days', label: 'Número de dias', kind: 'number', min: 1, max: 30 },
      CHILDREN(6),
    ],
    unitLabel: 'dia',
    period: 'booking',
    unitsNote: 'Dias, por criança',
  },
};

export const isServiceType = (v: unknown): v is ServiceType => SERVICE_TYPES.includes(v as ServiceType);

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** The request a service needs, checked field by field. Throws an Error a person can read. */
export function cleanRequest(service: ServiceType, raw: unknown): ServiceRequest {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: ServiceRequest = { area: '', children: 0 };
  for (const f of SERVICES[service].fields) {
    const v = r[f.key];
    if (f.kind === 'area') {
      if (!AREAS.includes(v as (typeof AREAS)[number])) throw new Error('Escolha a zona.');
      out.area = v as string;
    } else if (f.kind === 'number') {
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isInteger(n) || n < (f.min ?? 1) || n > (f.max ?? 999)) {
        throw new Error(`${f.label}: entre ${f.min ?? 1} e ${f.max ?? 999}.`);
      }
      out[f.key as 'children' | 'daysPerWeek' | 'days'] = n;
    } else if (f.kind === 'date') {
      if (!isDate(v)) throw new Error(`${f.label}: escolha uma data.`);
      out.date = v;
    } else if (f.kind === 'direction') {
      if (!DIRECTIONS.includes(v as Direction)) throw new Error('Escolha as viagens.');
      out.direction = v as Direction;
    } else {
      const s = typeof v === 'string' ? v.trim().slice(0, 120) : '';
      if (!s && !f.optional) throw new Error(`${f.label}: preencha este campo.`);
      if (s) out.school = s;
    }
  }
  return out;
}

/** How many units a request is, in the service's unit (what a price rule multiplies). */
export function requestUnits(service: ServiceType, r: ServiceRequest): number {
  switch (service) {
    case 'transport':
      return r.children * (r.daysPerWeek ?? 0) * (r.direction === 'round_trip' ? 2 : 1) * WEEKS_PER_MONTH;
    case 'study_room':
      return r.children * (r.daysPerWeek ?? 0);
    case 'birthday_party':
      return r.children;
    case 'holiday_camp':
      return r.children * (r.days ?? 0);
  }
}

/** One line a person can read back: "2 crianças · 5 dias por semana · Ida e volta". */
export function describeRequest(service: ServiceType, r: ServiceRequest): string {
  const parts: string[] = [r.area];
  if (r.school) parts.push(r.school);
  if (r.date) parts.push(r.date.split('-').reverse().join('/'));
  parts.push(`${r.children} ${r.children === 1 ? 'criança' : 'crianças'}`);
  if (r.days) parts.push(`${r.days} ${r.days === 1 ? 'dia' : 'dias'}`);
  if (r.daysPerWeek) parts.push(`${r.daysPerWeek} ${r.daysPerWeek === 1 ? 'dia' : 'dias'} por semana`);
  if (service === 'transport' && r.direction) parts.push(DIRECTION_LABEL[r.direction]);
  return parts.join(' · ');
}

// ── Prices ──────────────────────────────────────────────────────────────────

export const VAT_CODES = [23, 13, 6, 0, 'isento', 'por_confirmar'] as const;
export type VatCode = (typeof VAT_CODES)[number];

export type PricingRule =
  | { kind: 'per_unit'; unitCents: number }
  | { kind: 'base_included'; baseCents: number; includedUnits: number; extraUnitCents: number }
  | { kind: 'fixed'; amountCents: number }
  | { kind: 'quote' };
export const PRICING_KINDS = ['per_unit', 'base_included', 'fixed', 'quote'] as const;
export type PricingKind = (typeof PRICING_KINDS)[number];
export const PRICING_KIND_LABEL: Record<PricingKind, string> = {
  per_unit: 'Preço por unidade',
  base_included: 'Preço base com unidades incluídas',
  fixed: 'Preço fixo',
  quote: 'Orçamento (sem preço imediato)',
};

/** The price of `units`, in cents, or null when the company quotes by hand. */
export function priceOf(rule: PricingRule, units: number): number | null {
  switch (rule.kind) {
    case 'per_unit':
      return rule.unitCents * units;
    case 'base_included':
      return rule.baseCents + Math.max(0, units - rule.includedUnits) * rule.extraUnitCents;
    case 'fixed':
      return rule.amountCents;
    case 'quote':
      return null;
  }
}

export function euros(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${whole},${String(abs % 100).padStart(2, '0')} €`;
}

/** How a price was reached, for the parent and for the booking's record. */
export function describePrice(service: ServiceType, rule: PricingRule, units: number): string {
  const unit = SERVICES[service].unitLabel;
  switch (rule.kind) {
    case 'per_unit':
      return `${units} × ${euros(rule.unitCents)} por ${unit}`;
    case 'base_included': {
      const extra = Math.max(0, units - rule.includedUnits);
      return extra
        ? `${euros(rule.baseCents)} (até ${rule.includedUnits}) + ${extra} × ${euros(rule.extraUnitCents)} por ${unit}`
        : `${euros(rule.baseCents)} (até ${rule.includedUnits})`;
    }
    case 'fixed':
      return 'Preço fixo';
    case 'quote':
      return 'A empresa responde com um orçamento';
  }
}

const cents = (v: unknown, label: string, max = 10_000_00): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`${label}: valor inválido.`);
  return n;
};

export function cleanPricing(raw: unknown): PricingRule {
  const r = (raw ?? {}) as Record<string, unknown>;
  switch (r.kind) {
    case 'per_unit':
      return { kind: 'per_unit', unitCents: cents(r.unitCents, 'Preço por unidade') };
    case 'base_included': {
      const includedUnits = Number(r.includedUnits);
      if (!Number.isInteger(includedUnits) || includedUnits < 0 || includedUnits > 10_000) {
        throw new Error('Unidades incluídas: valor inválido.');
      }
      return {
        kind: 'base_included',
        baseCents: cents(r.baseCents, 'Preço base'),
        includedUnits,
        extraUnitCents: cents(r.extraUnitCents, 'Preço por unidade extra'),
      };
    }
    case 'fixed':
      return { kind: 'fixed', amountCents: cents(r.amountCents, 'Preço') };
    case 'quote':
      return { kind: 'quote' };
    default:
      throw new Error('Escolha como é calculado o preço.');
  }
}

// ── Modules and plans (what a company can do, and what it pays) ─────────────

export const MODULE_IDS = [
  'transport', 'study_room', 'birthday_party', 'holiday_camp',
  'quotes', 'waiting_list', 'online_payments', 'invoicing', 'notifications', 'reports', 'branding', 'api',
] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

export interface ModuleDef {
  label: string;
  description: string;
  /** A service a parent can ask for, or something the back office can do. */
  kind: 'service' | 'capability';
  /** `planned` modules are on the price list and can be switched on, but do nothing yet. */
  status: 'live' | 'planned';
  /** Monthly price as an add-on to a plan that doesn't include it; null = only by changing plan. */
  addOnCents: number | null;
}

// The prices below are a first proposal to test with the first companies
// (Nov 2026), not a decision.
export const MODULES: Record<ModuleId, ModuleDef> = {
  transport: { label: 'Transporte escolar', description: 'Receber pedidos de transporte, com preço por viagem ou orçamento.', kind: 'service', status: 'live', addOnCents: 2500 },
  study_room: { label: 'Sala de estudo', description: 'Receber inscrições na sala de estudo.', kind: 'service', status: 'live', addOnCents: null },
  birthday_party: { label: 'Festas de aniversário', description: 'Receber reservas de festas.', kind: 'service', status: 'live', addOnCents: null },
  holiday_camp: { label: 'Campos de férias', description: 'Receber inscrições em campos de férias.', kind: 'service', status: 'live', addOnCents: null },
  quotes: { label: 'Pedidos de orçamento', description: 'Serviços sem preço imediato: a empresa responde a cada pedido.', kind: 'capability', status: 'live', addOnCents: null },
  waiting_list: { label: 'Lista de espera', description: 'Continuar a receber pedidos quando não há vagas.', kind: 'capability', status: 'live', addOnCents: null },
  online_payments: { label: 'Pagamentos online', description: 'MB WAY, Multibanco e cartão, na conta da própria empresa.', kind: 'capability', status: 'planned', addOnCents: null },
  invoicing: { label: 'Faturação', description: 'Ligação ao programa de faturação da empresa.', kind: 'capability', status: 'planned', addOnCents: null },
  notifications: { label: 'Notificações', description: 'Avisos aos pais por email e SMS.', kind: 'capability', status: 'planned', addOnCents: null },
  reports: { label: 'Relatórios', description: 'Resumo financeiro e exportação para a contabilidade.', kind: 'capability', status: 'planned', addOnCents: null },
  branding: { label: 'Marca e domínio próprios', description: 'Ligação direta com a imagem da empresa, no seu domínio.', kind: 'capability', status: 'planned', addOnCents: 1000 },
  api: { label: 'API', description: 'Acesso aos dados da empresa por API.', kind: 'capability', status: 'planned', addOnCents: 2000 },
};

export const PLAN_IDS = ['starter', 'growth', 'pro'] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export interface PlanDef {
  label: string;
  monthlyCents: number;
  includedChildren: number;
  modules: ModuleId[];
}
export const PLANS: Record<PlanId, PlanDef> = {
  starter: {
    label: 'Starter',
    monthlyCents: 2900,
    includedChildren: 30,
    modules: ['study_room', 'birthday_party', 'holiday_camp', 'quotes'],
  },
  growth: {
    label: 'Growth',
    monthlyCents: 6900,
    includedChildren: 100,
    modules: ['study_room', 'birthday_party', 'holiday_camp', 'quotes', 'transport', 'waiting_list', 'online_payments', 'invoicing', 'notifications', 'reports'],
  },
  pro: {
    label: 'Pro',
    monthlyCents: 12900,
    includedChildren: 250,
    modules: [...MODULE_IDS],
  },
};
/** Per active child above the plan's number, per month. */
export const EXTRA_CHILD_CENTS = 50;
/** Per booking a company confirms that came through the platform. */
export const BOOKING_FEE_CENTS = 100;

export const isModuleId = (v: unknown): v is ModuleId => MODULE_IDS.includes(v as ModuleId);
export const isPlanId = (v: unknown): v is PlanId => PLAN_IDS.includes(v as PlanId);

/** A company's account with the platform: private to the company and the platform. */
export interface Account {
  plan: PlanId;
  addOns: ModuleId[];
  /** plan modules + add-ons, stored so the Firestore rules can hold a company to it. */
  available: ModuleId[];
  activeChildren: number;
  contactEmail: string;
  /** Verified email addresses that can open this company's back office. */
  members: string[];
}

/** A company as parents see it. */
export interface Company {
  id: string;
  name: string;
  description: string;
  area: string;
  color: string;
  /** The modules the company switched on (always within its account's `available`). */
  modules: ModuleId[];
  status: 'active' | 'paused';
  /** A mock company, created to demonstrate and test. */
  demo: boolean;
}

/** The modules an account can switch on: its plan's, plus the add-ons that exist as add-ons. */
export function availableModules(plan: PlanId, addOns: readonly ModuleId[]): ModuleId[] {
  const set = new Set<ModuleId>(PLANS[plan].modules);
  for (const m of addOns) if (MODULES[m]?.addOnCents != null) set.add(m);
  return MODULE_IDS.filter((m) => set.has(m));
}

export function cleanAccount(raw: unknown): Account {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!isPlanId(r.plan)) throw new Error('Escolha um plano.');
  const addOns = (Array.isArray(r.addOns) ? r.addOns : [])
    .filter(isModuleId)
    .filter((m, i, a) => a.indexOf(m) === i && MODULES[m].addOnCents != null && !PLANS[r.plan as PlanId].modules.includes(m));
  const activeChildren = Number(r.activeChildren ?? 0);
  if (!Number.isInteger(activeChildren) || activeChildren < 0 || activeChildren > 100_000) {
    throw new Error('Crianças ativas: valor inválido.');
  }
  const members = (Array.isArray(r.members) ? r.members : [])
    .map((m) => (typeof m === 'string' ? m.trim().toLowerCase() : ''))
    .filter((m, i, a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m) && a.indexOf(m) === i)
    .slice(0, 20);
  const contactEmail = typeof r.contactEmail === 'string' ? r.contactEmail.trim().slice(0, 200) : '';
  return { plan: r.plan, addOns, available: availableModules(r.plan, addOns), activeChildren, contactEmail, members };
}

export interface FeeLine { label: string; cents: number }
/** What a company pays the platform for a month. */
export function monthlyFee(account: Pick<Account, 'plan' | 'addOns' | 'activeChildren'>, confirmedBookings: number): { lines: FeeLine[]; totalCents: number } {
  const plan = PLANS[account.plan];
  const lines: FeeLine[] = [{ label: `Plano ${plan.label} (até ${plan.includedChildren} crianças)`, cents: plan.monthlyCents }];
  const extra = Math.max(0, account.activeChildren - plan.includedChildren);
  if (extra) lines.push({ label: `${extra} ${extra === 1 ? 'criança' : 'crianças'} acima do plano × ${euros(EXTRA_CHILD_CENTS)}`, cents: extra * EXTRA_CHILD_CENTS });
  for (const m of account.addOns) {
    const price = MODULES[m].addOnCents;
    if (price != null && !plan.modules.includes(m)) lines.push({ label: `Extra: ${MODULES[m].label}`, cents: price });
  }
  if (confirmedBookings) {
    lines.push({ label: `${confirmedBookings} ${confirmedBookings === 1 ? 'reserva confirmada' : 'reservas confirmadas'} × ${euros(BOOKING_FEE_CENTS)}`, cents: confirmedBookings * BOOKING_FEE_CENTS });
  }
  return { lines, totalCents: lines.reduce((s, l) => s + l.cents, 0) };
}

const COLOR = /^#[0-9a-fA-F]{6}$/;
export function cleanCompanyProfile(raw: unknown): Pick<Company, 'name' | 'description' | 'area' | 'color'> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 80) : '';
  if (!name) throw new Error('Nome da empresa: preencha este campo.');
  if (!AREAS.includes(r.area as (typeof AREAS)[number])) throw new Error('Escolha a zona da empresa.');
  return {
    name,
    description: typeof r.description === 'string' ? r.description.trim().slice(0, 400) : '',
    area: r.area as string,
    color: typeof r.color === 'string' && COLOR.test(r.color) ? r.color : '#6366f1',
  };
}

// ── Offers (what a company sells) ───────────────────────────────────────────

export interface Offer {
  id: string;
  companyId: string;
  service: ServiceType;
  title: string;
  description: string;
  active: boolean;
  pricing: PricingRule;
  vat: VatCode;
  /** Zones served; empty = every zone. */
  areas: string[];
  /** Limits on the number of children in one request; null = none. */
  minChildren: number | null;
  maxChildren: number | null;
  /** Places left; null = not counted. */
  spotsLeft: number | null;
}

const optInt = (v: unknown, label: string, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`${label}: valor inválido.`);
  return n;
};

export function cleanOffer(raw: unknown): Omit<Offer, 'id' | 'companyId'> {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!isServiceType(r.service)) throw new Error('Escolha o serviço.');
  const title = typeof r.title === 'string' ? r.title.trim().slice(0, 80) : '';
  if (!title) throw new Error('Título: preencha este campo.');
  const minChildren = optInt(r.minChildren, 'Mínimo de crianças', 500);
  const maxChildren = optInt(r.maxChildren, 'Máximo de crianças', 500);
  if (minChildren != null && maxChildren != null && minChildren > maxChildren) {
    throw new Error('O mínimo de crianças é maior do que o máximo.');
  }
  return {
    service: r.service,
    title,
    description: typeof r.description === 'string' ? r.description.trim().slice(0, 400) : '',
    active: r.active !== false,
    pricing: cleanPricing(r.pricing),
    vat: VAT_CODES.includes(r.vat as VatCode) ? (r.vat as VatCode) : 'por_confirmar',
    areas: (Array.isArray(r.areas) ? r.areas : []).filter(
      (a, i, all): a is string => AREAS.includes(a as (typeof AREAS)[number]) && all.indexOf(a) === i,
    ),
    minChildren,
    maxChildren,
    spotsLeft: optInt(r.spotsLeft, 'Vagas', 10_000),
  };
}

// ── Matching: which companies can provide what was asked, at what price ─────

export interface Option {
  offerId: string;
  companyId: string;
  companyName: string;
  companyColor: string;
  title: string;
  description: string;
  /** null = the company answers with a quote. */
  priceCents: number | null;
  priceNote: string;
  period: Period;
  vat: VatCode;
  /** No places left, and the company keeps a waiting list. */
  waitingList: boolean;
}

/**
 * One offer against one request: the option a parent would see, or why there
 * is none. The callable uses the same function, so the price a parent saw is
 * the price the booking gets.
 */
export function quoteOffer(offer: Offer, company: Company, r: ServiceRequest): { option: Option } | { reason: string } {
  if (company.status !== 'active') return { reason: 'A empresa não está ativa.' };
  if (!offer.active) return { reason: 'O serviço não está disponível.' };
  if (!company.modules.includes(offer.service)) return { reason: 'A empresa não tem este serviço ligado.' };
  if (offer.pricing.kind === 'quote' && !company.modules.includes('quotes')) {
    return { reason: 'A empresa não aceita pedidos de orçamento.' };
  }
  if (offer.areas.length && !offer.areas.includes(r.area)) return { reason: 'A empresa não serve esta zona.' };
  if (offer.minChildren != null && r.children < offer.minChildren) return { reason: `Mínimo de ${offer.minChildren} crianças.` };
  if (offer.maxChildren != null && r.children > offer.maxChildren) return { reason: `Máximo de ${offer.maxChildren} crianças.` };
  const full = offer.spotsLeft != null && offer.spotsLeft < r.children;
  if (full && !company.modules.includes('waiting_list')) return { reason: 'Sem vagas.' };
  const units = requestUnits(offer.service, r);
  return {
    option: {
      offerId: offer.id,
      companyId: company.id,
      companyName: company.name,
      companyColor: company.color,
      title: offer.title,
      description: offer.description,
      priceCents: priceOf(offer.pricing, units),
      priceNote: describePrice(offer.service, offer.pricing, units),
      period: SERVICES[offer.service].period,
      vat: offer.vat,
      waitingList: full,
    },
  };
}

/**
 * Every company that can provide the request. The order is the same for every
 * company, the platform owner's included: with places before waiting lists,
 * priced before quotes, cheapest first, then by name.
 */
export function matchOffers(service: ServiceType, r: ServiceRequest, offers: readonly Offer[], companies: readonly Company[]): Option[] {
  const byId = new Map(companies.map((c) => [c.id, c]));
  const options: Option[] = [];
  for (const offer of offers) {
    if (offer.service !== service) continue;
    const company = byId.get(offer.companyId);
    if (!company) continue;
    const q = quoteOffer(offer, company, r);
    if ('option' in q) options.push(q.option);
  }
  return options.sort(
    (a, b) =>
      Number(a.waitingList) - Number(b.waitingList) ||
      Number(a.priceCents == null) - Number(b.priceCents == null) ||
      (a.priceCents ?? 0) - (b.priceCents ?? 0) ||
      a.companyName.localeCompare(b.companyName, 'pt') ||
      a.title.localeCompare(b.title, 'pt'),
  );
}

// ── Bookings ────────────────────────────────────────────────────────────────

export const BOOKING_STATUSES = ['requested', 'waiting', 'confirmed', 'declined', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  requested: 'Pedido enviado',
  waiting: 'Em lista de espera',
  confirmed: 'Confirmado',
  declined: 'Recusado',
  cancelled: 'Cancelado',
};

export interface Booking {
  id: string;
  companyId: string;
  companyName: string;
  offerId: string;
  offerTitle: string;
  service: ServiceType;
  request: ServiceRequest;
  priceCents: number | null;
  priceNote: string;
  period: Period;
  vat: VatCode;
  status: BookingStatus;
  parentUid: string;
  parentEmail: string;
  parentName: string;
  parentPhone: string;
  companyNote: string;
  createdAt: number;
  updatedAt: number;
}

/** What a company may set a booking to, and what a parent may. */
export const COMPANY_STATUSES: readonly BookingStatus[] = ['confirmed', 'declined', 'waiting'];
export const PARENT_STATUSES: readonly BookingStatus[] = ['cancelled'];
export const isOpen = (s: BookingStatus) => s === 'requested' || s === 'waiting' || s === 'confirmed';

export function cleanContact(raw: unknown): { name: string; phone: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 80) : '';
  if (!name) throw new Error('Nome: preencha este campo.');
  const phone = typeof r.phone === 'string' ? r.phone.replace(/[^\d+ ]/g, '').trim().slice(0, 20) : '';
  if (phone.replace(/\D/g, '').length < 9) throw new Error('Telemóvel: preencha um número válido.');
  return { name, phone };
}

/** The booking a request for an option becomes (everything but who asked and when). */
export function bookingFrom(option: Option, service: ServiceType, request: ServiceRequest): Pick<
  Booking,
  'companyId' | 'companyName' | 'offerId' | 'offerTitle' | 'service' | 'request' | 'priceCents' | 'priceNote' | 'period' | 'vat' | 'status' | 'companyNote'
> {
  return {
    companyId: option.companyId,
    companyName: option.companyName,
    offerId: option.offerId,
    offerTitle: option.title,
    service,
    request,
    priceCents: option.priceCents,
    priceNote: option.priceNote,
    period: option.period,
    vat: option.vat,
    status: option.waitingList ? 'waiting' : 'requested',
    companyNote: '',
  };
}

// ── Mock companies, to demonstrate and to test ──────────────────────────────

export interface DemoCompany {
  company: Company;
  account: Account;
  offers: Omit<Offer, 'companyId'>[];
}

const offer = (id: string, service: ServiceType, title: string, description: string, pricing: PricingRule, rest: Partial<Offer> = {}): Omit<Offer, 'companyId'> => ({
  id, service, title, description, active: true, pricing, vat: 'por_confirmar', areas: [], minChildren: null, maxChildren: null, spotsLeft: null, ...rest,
});

const demoAccount = (plan: PlanId, addOns: ModuleId[], activeChildren: number, slug: string): Account => ({
  plan, addOns, available: availableModules(plan, addOns), activeChildren, contactEmail: `geral@${slug}.example`, members: [],
});

/** Five invented companies that between them cover every service, price rule and edge (full, quote, zone). */
export function demoCompanies(): DemoCompany[] {
  return [
    {
      company: { id: 'demo-girassol', name: 'Girassol Kids', description: 'Sala de estudo, transporte e campos de férias em Coimbra.', area: 'Coimbra', color: '#f59e0b', modules: ['transport', 'study_room', 'holiday_camp', 'quotes', 'waiting_list'], status: 'active', demo: true },
      account: demoAccount('growth', [], 64, 'girassol-kids'),
      offers: [
        offer('demo-girassol-transport', 'transport', 'Carrinha escolar', 'Carrinha de 9 lugares com motorista certificado.', { kind: 'per_unit', unitCents: 700 }, { areas: ['Coimbra'], spotsLeft: 0, vat: 6 }),
        offer('demo-girassol-study', 'study_room', 'Sala de estudo', 'Das 15h às 19h, com lanche.', { kind: 'per_unit', unitCents: 2200 }, { areas: ['Coimbra'], spotsLeft: 8, vat: 23 }),
        offer('demo-girassol-camp', 'holiday_camp', 'Campo de férias de Natal', 'Oficinas, jogos e um passeio por semana.', { kind: 'per_unit', unitCents: 2800 }, { areas: ['Coimbra'], spotsLeft: 20, vat: 23 }),
      ],
    },
    {
      company: { id: 'demo-rota-junior', name: 'Rota Júnior', description: 'Transporte escolar na região de Coimbra.', area: 'Coimbra', color: '#0ea5e9', modules: ['transport'], status: 'active', demo: true },
      account: demoAccount('starter', ['transport'], 22, 'rota-junior'),
      offers: [
        offer('demo-rota-transport', 'transport', 'Transporte porta a porta', 'Recolha em casa e entrega na escola.', { kind: 'per_unit', unitCents: 850 }, { areas: ['Coimbra', 'Condeixa-a-Nova', 'Mealhada'], spotsLeft: 5, vat: 6 }),
      ],
    },
    {
      company: { id: 'demo-trilho', name: 'Trilho Seguro', description: 'Transporte de crianças, com orçamento à medida de cada percurso.', area: 'Figueira da Foz', color: '#10b981', modules: ['transport', 'quotes', 'waiting_list'], status: 'active', demo: true },
      account: demoAccount('growth', [], 41, 'trilho-seguro'),
      offers: [
        offer('demo-trilho-transport', 'transport', 'Percurso à medida', 'Dizemos o preço depois de ver o percurso.', { kind: 'quote' }, { vat: 6 }),
      ],
    },
    {
      company: { id: 'demo-festa-na-lua', name: 'Festa na Lua', description: 'Festas de aniversário com animação e lanche.', area: 'Coimbra', color: '#ec4899', modules: ['birthday_party', 'quotes'], status: 'active', demo: true },
      account: demoAccount('starter', [], 0, 'festa-na-lua'),
      offers: [
        offer('demo-lua-party', 'birthday_party', 'Festa completa', 'Sala, animador e lanche. Até 12 crianças incluídas.', { kind: 'base_included', baseCents: 18000, includedUnits: 12, extraUnitCents: 1200 }, { areas: ['Coimbra', 'Condeixa-a-Nova'], minChildren: 6, maxChildren: 30, vat: 23 }),
        offer('demo-lua-party-home', 'birthday_party', 'Animação em casa', 'Levamos a festa a sua casa.', { kind: 'fixed', amountCents: 15000 }, { maxChildren: 15, vat: 23 }),
      ],
    },
    {
      company: { id: 'demo-colmeia', name: 'Colmeia dos Miúdos', description: 'Centro de estudo, festas e férias ativas.', area: 'Condeixa-a-Nova', color: '#8b5cf6', modules: ['study_room', 'birthday_party', 'holiday_camp', 'quotes', 'waiting_list', 'transport'], status: 'active', demo: true },
      account: demoAccount('pro', [], 180, 'colmeia-dos-miudos'),
      offers: [
        offer('demo-colmeia-study', 'study_room', 'Centro de estudo', 'Grupos pequenos, por ano de escolaridade.', { kind: 'per_unit', unitCents: 2500 }, { areas: ['Condeixa-a-Nova', 'Coimbra'], vat: 23 }),
        offer('demo-colmeia-party', 'birthday_party', 'Festa na Colmeia', 'Insufláveis, pinturas e bolo.', { kind: 'per_unit', unitCents: 1400 }, { areas: ['Condeixa-a-Nova', 'Coimbra'], minChildren: 8, maxChildren: 40, vat: 23 }),
        offer('demo-colmeia-camp', 'holiday_camp', 'Férias ativas', 'Desporto, piscina e ateliers.', { kind: 'per_unit', unitCents: 2500 }, { areas: ['Condeixa-a-Nova', 'Coimbra'], spotsLeft: 30, vat: 23 }),
        offer('demo-colmeia-transport', 'transport', 'Transporte para o centro', 'Da escola para o centro de estudo.', { kind: 'per_unit', unitCents: 600 }, { areas: ['Condeixa-a-Nova'], spotsLeft: 6, vat: 6 }),
      ],
    },
  ];
}
