import { FEATURES_WITHOUT_OWN_ACCOUNTS, type FeatureId } from '@shared/lib/features';

// Invented companies to test the platform with (/plataforma, "Criar empresas
// de exemplo"): between them every service is offered by several, some offer
// everything and some one thing, prices differ, one hasn't published a price
// and one has a service allowed but switched off. None is a real business;
// each is created as a test company (`demo: true`) and can be deleted there.
//
// A company's settings start as a copy of Arco-Íris's (so its pages have what
// they need: schedules, calendar) with the prices below on top.

export interface SampleCompany {
  id: string;
  name: string;
  city: string;
  email: string;
  description: string;
  /** What the platform allows it. */
  allowed: FeatureId[];
  /** What it switched on (defaults to everything allowed). */
  enabled?: FeatureId[];
  /** Price per trip, com IVA. 0 = not published yet. */
  transportPerTrip?: number;
  /** Study room: price per day and week, com IVA, and what is paid once. */
  study?: { pricePerDayPerWeek: number; registrationFee: number; insuranceFee: number };
  /** Party types, prices before IVA. */
  parties?: { name: string; description: string; basePrice: number; includedKids: number; pricePerExtraChild: number }[];
}

const BACK_OFFICE: FeatureId[] = FEATURES_WITHOUT_OWN_ACCOUNTS.filter((f) => !['transport', 'study_room', 'parties', 'camps', 'events'].includes(f));
const withBackOffice = (...services: FeatureId[]): FeatureId[] => [...services, ...BACK_OFFICE];

export const SAMPLE_COMPANIES: SampleCompany[] = [
  {
    id: 'girassol-kids', name: 'Girassol Kids', city: 'Coimbra', email: 'geral@girassol-kids.example',
    description: 'Sala de estudo, transporte, festas, campos de férias e eventos, tudo no mesmo espaço.',
    allowed: withBackOffice('transport', 'study_room', 'parties', 'camps', 'events'),
    transportPerTrip: 6.5,
    study: { pricePerDayPerWeek: 5.5, registrationFee: 25, insuranceFee: 10 },
    parties: [
      { name: 'Festa Girassol', description: 'Sala decorada, animador e lanche.', basePrice: 165, includedKids: 12, pricePerExtraChild: 11 },
      { name: 'Festa Mini', description: 'Duas horas de jogos, sem lanche.', basePrice: 95, includedKids: 8, pricePerExtraChild: 9 },
    ],
  },
  {
    id: 'colmeia-dos-miudos', name: 'Colmeia dos Miúdos', city: 'Condeixa-a-Nova', email: 'ola@colmeia-dos-miudos.example',
    description: 'Centro de estudo com grupos pequenos, festas e férias ativas.',
    allowed: withBackOffice('transport', 'study_room', 'parties', 'camps'),
    // Transport is in its plan but it hasn't switched it on.
    enabled: withBackOffice('study_room', 'parties', 'camps'),
    transportPerTrip: 6,
    study: { pricePerDayPerWeek: 7, registrationFee: 0, insuranceFee: 15 },
    parties: [{ name: 'Festa na Colmeia', description: 'Insufláveis, pinturas e bolo.', basePrice: 140, includedKids: 10, pricePerExtraChild: 12 }],
  },
  {
    id: 'rota-junior', name: 'Rota Júnior', city: 'Coimbra', email: 'reservas@rota-junior.example',
    description: 'Só transporte escolar, porta a porta.',
    allowed: withBackOffice('transport'),
    transportPerTrip: 8.5,
  },
  {
    id: 'trilho-seguro', name: 'Trilho Seguro', city: 'Figueira da Foz', email: 'info@trilho-seguro.example',
    description: 'Transporte de crianças com percursos à medida.',
    allowed: withBackOffice('transport'),
    // Hasn't published a price: shows as "preço na empresa".
    transportPerTrip: 0,
  },
  {
    id: 'pequenos-sabios', name: 'Pequenos Sábios', city: 'Coimbra', email: 'geral@pequenos-sabios.example',
    description: 'Só sala de estudo, com explicações por ano de escolaridade.',
    allowed: withBackOffice('study_room'),
    study: { pricePerDayPerWeek: 4.75, registrationFee: 40, insuranceFee: 0 },
  },
  {
    id: 'festa-na-lua', name: 'Festa na Lua', city: 'Coimbra', email: 'festas@festa-na-lua.example',
    description: 'Festas de aniversário e eventos temáticos.',
    allowed: withBackOffice('parties', 'events'),
    parties: [
      { name: 'Festa Completa', description: 'Sala, dois animadores e lanche.', basePrice: 190, includedKids: 15, pricePerExtraChild: 12 },
      { name: 'Animação em Casa', description: 'Levamos a festa a sua casa.', basePrice: 110, includedKids: 10, pricePerExtraChild: 8 },
    ],
  },
  {
    id: 'aventura-verde', name: 'Aventura Verde', city: 'Lousã', email: 'ola@aventura-verde.example',
    description: 'Campos de férias na natureza e eventos de um dia.',
    allowed: withBackOffice('camps', 'events'),
  },
  {
    id: 'mundo-dos-pequenos', name: 'Mundo dos Pequenos', city: 'Mealhada', email: 'geral@mundo-dos-pequenos.example',
    description: 'Sala de estudo e transporte para as escolas da Mealhada.',
    allowed: withBackOffice('transport', 'study_room'),
    transportPerTrip: 7.25,
    study: { pricePerDayPerWeek: 6.25, registrationFee: 20, insuranceFee: 12 },
  },
];

/** The settings documents a sample company gets, and which service each belongs to (null = always). */
export const SAMPLE_CONFIG: { id: string; feature: FeatureId | null }[] = [
  { id: 'featureFlags', feature: null },
  { id: 'schoolCalendar', feature: null },
  { id: 'discounts', feature: 'discounts' },
  { id: 'transportation', feature: 'transport' },
  { id: 'studyCenter', feature: 'study_room' },
  { id: 'party', feature: 'parties' },
];

/** A sample company's own version of one settings document: Arco-Íris's, with its prices on top. */
export function sampleConfig(company: SampleCompany, configId: string, base: Record<string, unknown> | undefined): Record<string, unknown> | null {
  if (configId === 'transportation') {
    if (company.transportPerTrip === undefined) return null;
    return { ...(base ?? {}), flatRatePerTrip: company.transportPerTrip };
  }
  if (configId === 'studyCenter') {
    if (!company.study) return null;
    const perWeekday = company.study.pricePerDayPerWeek * 4;
    return { ...(base ?? {}), ...company.study, weeksPerMonth: 4, monthlyPricePerWeekday: perWeekday };
  }
  if (configId === 'party') {
    if (!company.parties) return null;
    return {
      ...(base ?? {}),
      partyTypes: company.parties.map((p, i) => ({ id: `${company.id}-party-${i + 1}`, ...p })),
      extras: Array.isArray(base?.extras) ? base?.extras : [],
    };
  }
  return base ?? null;
}
