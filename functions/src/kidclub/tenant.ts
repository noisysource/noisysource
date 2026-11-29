import { AsyncLocalStorage } from "node:async_hooks";
import * as admin from "firebase-admin";
import * as logger from "firebase-functions/logger";
import { onCall, HttpsError, type CallableOptions, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule, type ScheduleOptions, type ScheduledEvent } from "firebase-functions/v2/scheduler";
import {
  onDocumentCreated, onDocumentUpdated, onDocumentWritten, type DocumentOptions,
} from "firebase-functions/v2/firestore";

/**
 * KidClub serves several companies ("tenants"). Each one's data lives under
 * `_apps/{tenantId}/...`; Arco-Íris da Pequenada, the first and until
 * 2026-11 the only one, is `_apps/arcoiris`.
 *
 * The company a piece of work is for travels with the work itself (an
 * AsyncLocalStorage), set once where the work enters:
 *   - a callable: `tenantId` in the request's data (the app sends it on every
 *     call, src/lib/callable.ts); absent means Arco-Íris, so an old page still
 *     open in someone's browser keeps working;
 *   - a Firestore trigger: the `{tenantId}` segment of the document's path;
 *   - a scheduled job: run once per company.
 * Everything below that (`appCol` in db.ts, the staff check, the guard on
 * Vendus / EasyPay / Gmail) reads it from here, so the business code is the
 * same code for every company and never names one.
 *
 * Use the `onTenant*` wrappers below instead of firebase-functions' own for
 * anything that touches a company's data. Work that never enters through one
 * (the EasyPay webhook, the billing cutoff) runs as Arco-Íris.
 */
export const DEFAULT_TENANT = "arcoiris";

/** The root collection that lists the companies: `tenants/{tenantId}`. */
export const TENANTS = "tenants";

const store = new AsyncLocalStorage<string>();

export const currentTenant = (): string => store.getStore() ?? DEFAULT_TENANT;
export const isDefaultTenant = (): boolean => currentTenant() === DEFAULT_TENANT;
export const runAsTenant = <T>(tenantId: string, fn: () => T): T => store.run(tenantId, fn);

/** A company id is a slug: it becomes a Firestore path segment and a Storage folder. */
export const isTenantId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9][a-z0-9-]{1,39}$/.test(v);

/** A Firestore trigger path for every company: tenantPath("billing/{id}") → "_apps/{tenantId}/billing/{id}". */
export const tenantPath = <P extends string>(rest: P) => `_apps/{tenantId}/${rest}` as const;

// ── Which companies exist ───────────────────────────────────────────────────
// Arco-Íris needs no document (its data predates the list). Any other company
// exists once the owner created `tenants/{id}`; `active: false` switches it off.

const KNOWN_TTL_MS = 60_000;
const known = new Map<string, { ok: boolean; at: number }>();

async function tenantIsActive(tenantId: string): Promise<boolean> {
  if (tenantId === DEFAULT_TENANT) return true;
  const hit = known.get(tenantId);
  if (hit && Date.now() - hit.at < KNOWN_TTL_MS) return hit.ok;
  const snap = await admin.firestore().collection(TENANTS).doc(tenantId).get();
  const ok = snap.exists && snap.get("active") !== false;
  known.set(tenantId, { ok, at: Date.now() });
  return ok;
}

/** The company a callable is for. Absent → Arco-Íris; unknown or switched off → refused. */
export async function resolveTenant(raw: unknown): Promise<string> {
  if (raw === undefined || raw === null || raw === "" || raw === DEFAULT_TENANT) return DEFAULT_TENANT;
  if (!isTenantId(raw)) throw new HttpsError("invalid-argument", "Unknown company.");
  if (!(await tenantIsActive(raw))) throw new HttpsError("not-found", "Unknown company.");
  return raw;
}

/** Every active company, Arco-Íris first. */
export async function listTenants(): Promise<string[]> {
  const snap = await admin.firestore().collection(TENANTS).get();
  const others = snap.docs
    .filter((d) => d.id !== DEFAULT_TENANT && isTenantId(d.id) && d.get("active") !== false)
    .map((d) => d.id)
    .sort();
  return [DEFAULT_TENANT, ...others];
}

// ── Who is staff ────────────────────────────────────────────────────────────

/**
 * Staff of the current company, from a `users/{uid}.roles` map and the same
 * document's `tenants` map. The platform's owner is staff everywhere. For
 * Arco-Íris it is `roles.rainbowAdmin`, as it always was; for any other
 * company, `tenants[<id>] == "admin"`. Only the owner can write either (rules).
 */
export function isStaff(user: { roles?: Record<string, unknown> | null; tenants?: Record<string, unknown> | null } | undefined | null): boolean {
  const roles = user?.roles ?? {};
  if (roles.owner) return true;
  const tenant = currentTenant();
  return tenant === DEFAULT_TENANT ? !!roles.rainbowAdmin : user?.tenants?.[tenant] === "admin";
}

/** `isStaff` for a uid (one read of `users/{uid}`). */
export async function isStaffUid(uid: string | undefined | null): Promise<boolean> {
  if (!uid) return false;
  return isStaff((await admin.firestore().collection("users").doc(uid).get()).data());
}

// ── Entry points ────────────────────────────────────────────────────────────

/** `onCall`, run for the company named by the request's `tenantId`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function onTenantCall<T = any, R = any>(opts: CallableOptions, handler: (request: CallableRequest<T>) => R | Promise<R>) {
  return onCall<T, Promise<R>>(opts, async (request): Promise<R> => {
    const tenantId = await resolveTenant((request.data as { tenantId?: unknown } | null | undefined)?.tenantId);
    return runAsTenant(tenantId, () => handler(request));
  });
}

const paramTenant = (event: { params: Record<string, string> }): string => {
  const id = event.params?.tenantId;
  // No {tenantId} in the path: the trigger names one company's path outright,
  // and the only such paths are Arco-Íris's.
  if (id === undefined) return DEFAULT_TENANT;
  // A trigger fires for any path that matches, whoever wrote it; never run
  // for a segment that isn't a company id.
  if (!isTenantId(id)) throw new Error(`[tenant] refusing a trigger for "_apps/${id}"`);
  return id;
};

/** `onDocumentCreated` on a `tenantPath(...)`, run for the company in the path. */
export function onTenantDocumentCreated<D extends string>(opts: DocumentOptions<D>, handler: Parameters<typeof onDocumentCreated<D>>[1]) {
  return onDocumentCreated(opts, (event) => runAsTenant(paramTenant(event), () => handler(event)));
}
/** `onDocumentUpdated` on a `tenantPath(...)`, run for the company in the path. */
export function onTenantDocumentUpdated<D extends string>(opts: DocumentOptions<D>, handler: Parameters<typeof onDocumentUpdated<D>>[1]) {
  return onDocumentUpdated(opts, (event) => runAsTenant(paramTenant(event), () => handler(event)));
}
/** `onDocumentWritten` on a `tenantPath(...)`, run for the company in the path. */
export function onTenantDocumentWritten<D extends string>(opts: DocumentOptions<D>, handler: Parameters<typeof onDocumentWritten<D>>[1]) {
  return onDocumentWritten(opts, (event) => runAsTenant(paramTenant(event), () => handler(event)));
}

/**
 * `onSchedule`, run once per active company. Arco-Íris runs first and its
 * failure is the job's failure, as before; another company's failure is
 * logged and never stops the rest.
 */
export function onTenantSchedule(opts: ScheduleOptions, handler: (event: ScheduledEvent) => void | Promise<void>) {
  return onSchedule(opts, async (event) => {
    await runAsTenant(DEFAULT_TENANT, () => handler(event));
    let others: string[] = [];
    try {
      others = (await listTenants()).filter((t) => t !== DEFAULT_TENANT);
    } catch (err) {
      logger.error("[tenant] could not list the companies; the job ran for Arco-Íris only", err);
    }
    for (const tenantId of others) {
      try {
        await runAsTenant(tenantId, () => handler(event));
      } catch (err) {
        logger.error(`[tenant] scheduled job failed for "${tenantId}"`, err);
      }
    }
  });
}
