// A copy of packages/shared/lib/features.ts (what a company on KidClub can do).
// functions/ can't import @shared at runtime (see the note at the top of
// billing.ts); features.test.ts fails when the part below the marker differs.
// Edit packages/shared/lib/features.ts, then copy it here.
// ---- mirrored below: packages/shared/lib/features.ts = functions/src/kidclub/features.ts ----
// What a company on KidClub can do: its features. Two levels:
//   - `allowed`: what the platform gives the company (the owner sets it on
//     /plataforma; later it follows the plan the company pays for);
//   - `enabled`: what the company switched on, within `allowed` (its admin
//     sets it on /admin/funcionalidades).
// A feature is ON when it is in both. Both lists live on the company's public
// document, `tenants/{tenantId}`, because the app needs them before anyone
// signs in (which services to show a visitor).
//
// Arco-Íris da Pequenada predates all this: with no document, or a document
// that doesn't say, it has every feature, so nothing changes for it. Any other
// company has only what its document says.
//
// Pure logic, shared by the app and the functions (which can't import this
// package at runtime, so functions/src/kidclub/features.ts is a copy: a test
// fails when the two differ). The Firestore rules hold the same two lists
// (tenantFeatureOn in firestore.rules). Labels are Portuguese; code is English.

export const FEATURE_IDS = [
  'transport', 'study_room', 'parties', 'camps', 'events',
  'online_payments', 'invoicing', 'email', 'discounts', 'financial_summary', 'staff',
] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

export interface FeatureDef {
  label: string;
  description: string;
  /** Something a family signs up for, or something the back office does. */
  kind: 'service' | 'backoffice';
  /**
   * Needs accounts of the company's own with an outside provider (EasyPay,
   * Vendus, a sender address). Until a company has them, the platform can't
   * give it this feature: the only accounts today are Arco-Íris's.
   */
  ownAccounts: boolean;
}

export const FEATURES: Record<FeatureId, FeatureDef> = {
  transport: { label: 'Transporte escolar', description: 'Inscrições de transporte, quadro de transportes e preços por viagem.', kind: 'service', ownAccounts: false },
  study_room: { label: 'Sala de estudo', description: 'Inscrições na sala de estudo e o seu planeador.', kind: 'service', ownAccounts: false },
  parties: { label: 'Festas de aniversário', description: 'Pedidos e reservas de festas, com tipos, extras e preços.', kind: 'service', ownAccounts: false },
  camps: { label: 'Campos de férias', description: 'Campos por dias ou semanas, com vagas, sinal e lista de espera.', kind: 'service', ownAccounts: false },
  events: { label: 'Eventos pontuais', description: 'Eventos de um dia, abertos também a quem não tem conta.', kind: 'service', ownAccounts: false },
  online_payments: { label: 'Pagamentos online', description: 'MB WAY, Multibanco e cartão. Sem isto, as famílias pagam por transferência e a empresa regista o pagamento.', kind: 'backoffice', ownAccounts: true },
  invoicing: { label: 'Faturação automática', description: 'Faturas emitidas automaticamente quando um pagamento é registado.', kind: 'backoffice', ownAccounts: true },
  email: { label: 'Emails', description: 'Emails automáticos às famílias e o centro de emails.', kind: 'backoffice', ownAccounts: true },
  discounts: { label: 'Descontos', description: 'Regras de desconto: irmãos, várias viagens, escola.', kind: 'backoffice', ownAccounts: false },
  financial_summary: { label: 'Resumo financeiro', description: 'Receitas e custos por serviço.', kind: 'backoffice', ownAccounts: false },
  staff: { label: 'Colaboradores', description: 'Equipa, funções e contratos.', kind: 'backoffice', ownAccounts: false },
};

export const SERVICE_FEATURES: FeatureId[] = FEATURE_IDS.filter((f) => FEATURES[f].kind === 'service');
export const isFeatureId = (v: unknown): v is FeatureId => FEATURE_IDS.includes(v as FeatureId);

/** A list of features as stored: only real ones, once each, in the catalogue's order. */
export function cleanFeatures(raw: unknown): FeatureId[] {
  const list = Array.isArray(raw) ? raw : [];
  return FEATURE_IDS.filter((f) => list.includes(f));
}

/** What a company with no provider accounts of its own can be given. */
export const FEATURES_WITHOUT_OWN_ACCOUNTS: FeatureId[] = FEATURE_IDS.filter((f) => !FEATURES[f].ownAccounts);

export interface FeatureState {
  allowed: FeatureId[];
  /** Switched on by the company, and allowed: the features that are ON. */
  on: FeatureId[];
  /** Switched on by the company, whether or not it is still allowed. */
  enabled: FeatureId[];
}

/**
 * A company's features, from its `tenants/{id}` document (or nothing).
 * `everythingByDefault` is Arco-Íris's case: a list the document doesn't have
 * counts as "every feature". For any other company it counts as "none".
 */
export function featureState(data: Record<string, unknown> | undefined | null, everythingByDefault: boolean): FeatureState {
  const read = (key: 'allowed' | 'enabled'): FeatureId[] =>
    Array.isArray(data?.[key]) ? cleanFeatures(data?.[key]) : everythingByDefault ? [...FEATURE_IDS] : [];
  const allowed = read('allowed');
  const enabled = read('enabled');
  return { allowed, enabled, on: enabled.filter((f) => allowed.includes(f)) };
}

export const hasFeature = (state: Pick<FeatureState, 'on'>, feature: FeatureId): boolean => state.on.includes(feature);

/** The two lists to store when the platform changes what a company is allowed: what it had on and lost is switched off. */
export function withAllowed(state: FeatureState, allowed: readonly FeatureId[]): { allowed: FeatureId[]; enabled: FeatureId[] } {
  const next = cleanFeatures(allowed);
  return { allowed: next, enabled: state.enabled.filter((f) => next.includes(f)) };
}

/** The list to store when a company switches a feature on or off. Switching on something it isn't allowed changes nothing. */
export function withToggled(state: FeatureState, feature: FeatureId, on: boolean): FeatureId[] {
  if (on && !state.allowed.includes(feature)) return state.enabled.filter((f) => state.allowed.includes(f));
  const set = new Set(state.enabled.filter((f) => state.allowed.includes(f)));
  if (on) set.add(feature); else set.delete(feature);
  return FEATURE_IDS.filter((f) => set.has(f));
}

// ── Plans: ready-made sets of allowed features ──────────────────────────────
// A first proposal (Nov 2026), the same shape as the demonstration's
// (packages/shared/lib/platform.ts). A plan is only a shortcut for ticking
// boxes on /plataforma: what a company has is its `allowed` list.
export const PLAN_IDS = ['starter', 'growth', 'pro'] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export const PLANS: Record<PlanId, { label: string; features: FeatureId[] }> = {
  starter: { label: 'Starter', features: ['study_room', 'parties', 'camps', 'events'] },
  growth: { label: 'Growth', features: ['study_room', 'parties', 'camps', 'events', 'transport', 'discounts', 'financial_summary'] },
  pro: { label: 'Pro', features: [...FEATURE_IDS] },
};

/** A plan's features that a company can actually be given today. */
export const planFeatures = (plan: PlanId, hasOwnAccounts: boolean): FeatureId[] =>
  PLANS[plan].features.filter((f) => hasOwnAccounts || !FEATURES[f].ownAccounts);
