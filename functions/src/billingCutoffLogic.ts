/**
 * What the billing cutoff does with one budget notification. Pure: no Google
 * calls. billingCutoff.ts carries it out.
 *
 * Two kinds of budget publish to the same topic (infra/gcp/terraform/budget.tf):
 *   - the combined one, across the whole billing account (€50): at 100% every
 *     project below is cut off from billing;
 *   - one per project, named "cap:<project id>" (€20): at 100% only that
 *     project is cut off.
 * Renato, 29/11/2026: "I'd rather lose a service than have to pay €500."
 *
 * Budgets publish on every recalculation, several times a day, well under
 * the line too, so only cost >= budget acts. Cutting off a project stops
 * everything in it (sites, functions, Firestore) until billing is linked
 * again by hand in the console.
 */

/** Every project on NoisySource Central Billing. kidclub-dev last: this function runs there. */
export const CUTOFF_PROJECTS = ["noisysource-dev", "noisysource-prod", "rainbow-prod-2454b", "kidclub-dev"] as const;

export const PROJECT_BUDGET_PREFIX = "cap:";

export interface BudgetNotification {
  budgetDisplayName?: string;
  costAmount?: number;
  budgetAmount?: number;
  currencyCode?: string;
}

export type CutoffPlan =
  | { kind: "none" }
  /** One project over its own cap. */
  | { kind: "project"; projects: string[] }
  /** The whole billing account over the combined cap. */
  | { kind: "all"; projects: string[] };

export function planCutoff(n: BudgetNotification): CutoffPlan {
  const cost = n.costAmount ?? 0;
  const budget = n.budgetAmount ?? 0;
  if (budget <= 0 || cost < budget) return { kind: "none" };
  const name = n.budgetDisplayName ?? "";
  if (name.startsWith(PROJECT_BUDGET_PREFIX)) {
    const id = name.slice(PROJECT_BUDGET_PREFIX.length).trim();
    // Only a project on the list: a budget named after anything else does nothing.
    return (CUTOFF_PROJECTS as readonly string[]).includes(id) ? { kind: "project", projects: [id] } : { kind: "none" };
  }
  return { kind: "all", projects: [...CUTOFF_PROJECTS] };
}
