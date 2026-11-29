import { onMessagePublished } from "firebase-functions/v2/pubsub";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";
import { google } from "googleapis";
import { planCutoff, type BudgetNotification } from "./billingCutoffLogic";

if (!admin.apps.length) admin.initializeApp();

// The metered APIs behind the ~€500 Routes incident, switched off first when
// the whole account crosses its cap. Since 29/11/2026 the cutoff then also
// unlinks billing (billingCutoffLogic.ts): Renato would rather lose a service
// than pay. The sites go down with it.
const MANAGED_PROJECTS = ["kidclub-dev", "rainbow-prod-2454b"];
const DISCRETIONARY_SERVICES = ["places.googleapis.com", "routes.googleapis.com"];

async function disableDiscretionaryServices(): Promise<string[]> {
  const auth = new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  const authClient = await auth.getClient();
  const serviceusage = google.serviceusage({ version: "v1", auth: authClient as any });

  const disabled: string[] = [];
  for (const project of MANAGED_PROJECTS) {
    for (const service of DISCRETIONARY_SERVICES) {
      try {
        await serviceusage.services.disable({ name: `projects/${project}/services/${service}` });
        disabled.push(`${project}/${service}`);
      } catch (err: any) {
        // Already disabled (common — Routes is normally off), or a transient
        // error. Log and keep going so one failure doesn't block the rest.
        logger.warn(`[billingCutoff] disable failed for ${project}/${service}: ${err.message ?? err}`);
      }
    }
  }
  return disabled;
}

/**
 * Unlinks each project from its billing account: everything in it stops.
 * Needs roles/billing.projectManager on each project (billing-cutoff.tf).
 */
async function cutOffBilling(projects: string[]): Promise<string[]> {
  const auth = new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
  const billing = google.cloudbilling({ version: "v1", auth: (await auth.getClient()) as any });
  const cut: string[] = [];
  for (const project of projects) {
    try {
      const info = await billing.projects.getBillingInfo({ name: `projects/${project}` });
      if (info.data.billingEnabled === false) continue;
      await billing.projects.updateBillingInfo({ name: `projects/${project}`, requestBody: { billingAccountName: "" } });
      cut.push(project);
      logger.warn(`[billingCutoff] billing cut off for ${project}`);
    } catch (err: any) {
      // Keep going: one refusal mustn't leave the other projects billing.
      logger.error(`[billingCutoff] could not cut off ${project}: ${err.message ?? err}`);
    }
  }
  return cut;
}

async function notifyCutOff(budget: string, costAmount: number, budgetAmount: number, currency: string, cut: string[]) {
  await admin.firestore().collection("_apps/arcoiris/emailOutbox").add({
    to: "admin@kidclub.pt",
    subject: `[Billing cutoff] ${budget} hit ${currency}${budgetAmount}: billing cut off`,
    html: `
      <p>The budget "${budget}" reached ${currency}${costAmount} (cap ${currency}${budgetAmount}).</p>
      <p>Cut off from billing just now (everything in them is stopped):</p>
      <ul>${cut.map((p) => `<li>${p}</li>`).join("") || "<li>(none: already off, or refused; see the function logs)</li>"}</ul>
      <p>To bring a project back: Cloud console, Billing, Account management, link the project to NoisySource Central Billing again, once the cause is found.
      Google warns resources might be deleted if a project stays without billing, so don't leave it unlinked for long.</p>
    `,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}

// Deployed to kidclub-dev only. This is the single cross-project agent
// (comment at the top of infra/gcp/terraform/billing-cutoff.tf) — its
// Pub/Sub trigger topic and the budget that publishes to it are themselves
// only ever created in dev's Terraform state (manage_combined_budget is
// true only in env/kidclub-dev.tfvars). A copy deployed to any other
// project would resolve `topic:` below to a same-named topic THERE, which
// nothing publishes to, and would need its own service account anyway
// since GCP's iam.disableCrossProjectServiceAccountUsage org policy blocks
// a prod deploy from acting as this dev-project SA (hit deploying this via
// CI on 2026-09-21). Rather than stand up a second, permanently-untriggered
// copy just to satisfy that policy, skip exporting it outside dev entirely.
const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;

export const billingCutoff = projectId !== "kidclub-dev" ? undefined : onMessagePublished(
  {
    topic: "billing-budget-cutoff-trigger",
    region: "europe-west3",
    // The email is given 20 s to leave before billing is cut.
    timeoutSeconds: 120,
    // Must be set here, not just in Terraform's service_config: firebase
    // deploy doesn't read the Terraform-managed service account, and will
    // silently fall back to the default compute SA (which lacks
    // serviceusage.serviceUsageAdmin) if this isn't pinned explicitly.
    serviceAccount: "billing-cutoff-agent@kidclub-dev.iam.gserviceaccount.com",
  },
  async (event) => {
    const data = (event.data.message.json ?? {}) as BudgetNotification;
    const costAmount = data.costAmount ?? 0;
    const budgetAmount = data.budgetAmount ?? 0;
    const currency = data.currencyCode === "EUR" ? "€" : `${data.currencyCode ?? ""} `;
    const plan = planCutoff(data);

    logger.info("[billingCutoff] budget notification received", { budget: data.budgetDisplayName, costAmount, budgetAmount, plan: plan.kind });
    if (plan.kind === "none") return;

    // The whole account over the line: first the metered APIs (as before), then billing itself.
    if (plan.kind === "all") {
      const disabled = await disableDiscretionaryServices();
      logger.warn("[billingCutoff] metered APIs disabled", { disabled });
    }
    // The email is queued before billing goes, since this project may be among them.
    // Google's own budget email (threshold at 100%) goes out regardless.
    const name = data.budgetDisplayName ?? "budget";
    await notifyCutOff(name, costAmount, budgetAmount, currency, plan.projects);
    await new Promise((r) => setTimeout(r, 20_000));
    await cutOffBilling(plan.projects);
  },
);
