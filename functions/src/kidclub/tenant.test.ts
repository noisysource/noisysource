import { describe, it, expect, vi, beforeEach } from "vitest";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";

// What makes one deployment serve several companies: the company travels with
// the work, and everything that names a path, checks staff or calls a real
// external system reads it from there.

const docs: Record<string, Record<string, unknown> | undefined> = {};
const gets: string[] = [];
vi.mock("firebase-admin", () => {
  const firestore = () => ({
    collection: (c: string) => ({
      doc: (id: string) => ({
        get: async () => {
          gets.push(`${c}/${id}`);
          const data = docs[`${c}/${id}`];
          return { exists: !!data, data: () => data, get: (k: string) => data?.[k] };
        },
        collection: (sub: string) => ({ path: `${c}/${id}/${sub}` }),
      }),
      get: async () => ({
        docs: Object.keys(docs).filter((k) => k.startsWith(`${c}/`)).map((k) => ({ id: k.slice(c.length + 1), get: (f: string) => docs[k]?.[f] })),
      }),
    }),
    doc: (path: string) => ({ path, collection: (sub: string) => ({ path: `${path}/${sub}` }) }),
  });
  return { apps: [{}], initializeApp: () => undefined, firestore };
});

import {
  DEFAULT_TENANT, currentTenant, isStaff, isTenantId, listTenants, onTenantCall, onTenantDocumentWritten,
  onTenantSchedule, resolveTenant, runAsTenant, tenantPath,
} from "./tenant";
import { appCol } from "./db";
import { assertExternalCallsAllowed } from "../externalGuard";

beforeEach(() => {
  for (const k of Object.keys(docs)) delete docs[k];
  gets.length = 0;
});

describe("the current company", () => {
  it("is Arco-Íris when nothing set it", () => {
    expect(currentTenant()).toBe("arcoiris");
    expect((appCol("billing") as unknown as { path: string }).path).toBe("_apps/arcoiris/billing");
  });
  it("follows the work through awaits, and two pieces of work don't mix", async () => {
    const seen: string[] = [];
    const work = (tenant: string, ms: number) => runAsTenant(tenant, async () => {
      await new Promise((r) => setTimeout(r, ms));
      seen.push(`${tenant}:${(appCol("families") as unknown as { path: string }).path}`);
    });
    await Promise.all([work("girassol", 15), work("rota-junior", 5), work(DEFAULT_TENANT, 10)]);
    expect(seen.sort()).toEqual([
      "arcoiris:_apps/arcoiris/families",
      "girassol:_apps/girassol/families",
      "rota-junior:_apps/rota-junior/families",
    ]);
    expect(currentTenant()).toBe("arcoiris");
  });
  it("accepts only slugs as company ids", () => {
    for (const ok of ["arcoiris", "rota-junior", "a1"]) expect(isTenantId(ok)).toBe(true);
    for (const bad of ["", "a", "Rota", "a/b", "../x", "-x", "a b", 7, null, "x".repeat(41)]) expect(isTenantId(bad)).toBe(false);
  });
  it("builds a trigger path for every company", () => {
    expect(tenantPath("billing/{billingId}")).toBe("_apps/{tenantId}/billing/{billingId}");
  });
});

describe("resolveTenant (a callable's company)", () => {
  it("is Arco-Íris when the app sent none, without reading anything", async () => {
    for (const v of [undefined, null, "", "arcoiris"]) expect(await resolveTenant(v)).toBe("arcoiris");
    expect(gets).toEqual([]);
  });
  it("accepts a company the owner created", async () => {
    docs["tenants/girassol"] = { name: "Girassol Kids" };
    expect(await resolveTenant("girassol")).toBe("girassol");
  });
  it("refuses a company that doesn't exist, is switched off, or isn't an id", async () => {
    docs["tenants/paused"] = { active: false };
    await expect(resolveTenant("nobody")).rejects.toMatchObject({ code: "not-found" });
    await expect(resolveTenant("paused")).rejects.toMatchObject({ code: "not-found" });
    await expect(resolveTenant("../arcoiris")).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(resolveTenant({ id: "arcoiris" })).rejects.toMatchObject({ code: "invalid-argument" });
  });
  it("lists the active companies, Arco-Íris first", async () => {
    docs["tenants/rota-junior"] = {};
    docs["tenants/girassol"] = {};
    docs["tenants/paused"] = { active: false };
    docs["tenants/Not An Id"] = {};
    expect(await listTenants()).toEqual(["arcoiris", "girassol", "rota-junior"]);
  });
});

describe("isStaff", () => {
  const rainbow = { roles: { rainbowAdmin: true } };
  const girassolAdmin = { roles: {}, tenants: { girassol: "admin" } };
  it("for Arco-Íris is what it always was: owner or rainbowAdmin", () => {
    expect(isStaff(rainbow)).toBe(true);
    expect(isStaff({ roles: { owner: true } })).toBe(true);
    expect(isStaff(girassolAdmin)).toBe(false);
    expect(isStaff({ roles: { finhubAdmin: true } })).toBe(false);
    expect(isStaff(undefined)).toBe(false);
  });
  it("for another company is its own admins and the owner, never Arco-Íris's staff", () => {
    runAsTenant("girassol", () => {
      expect(isStaff(girassolAdmin)).toBe(true);
      expect(isStaff({ roles: { owner: true } })).toBe(true);
      expect(isStaff(rainbow)).toBe(false);
      expect(isStaff({ tenants: { "rota-junior": "admin" } })).toBe(false);
      expect(isStaff({ tenants: { girassol: "parent" } })).toBe(false);
    });
  });
});

describe("entry points", () => {
  it("a callable runs for the company in its data, Arco-Íris when none", async () => {
    docs["tenants/girassol"] = {};
    const fn = onTenantCall({ region: "europe-west3" }, async () => currentTenant());
    const call = (data: unknown) => (fn as unknown as { run: (r: unknown) => Promise<string> }).run({ data });
    expect(await call({ tenantId: "girassol" })).toBe("girassol");
    expect(await call({})).toBe("arcoiris");
    expect(await call(null)).toBe("arcoiris");
    await expect(call({ tenantId: "nobody" })).rejects.toMatchObject({ code: "not-found" });
  });
  it("a trigger runs for the company in the document's path", async () => {
    const fn = onTenantDocumentWritten({ document: tenantPath("billing/{id}"), region: "europe-west3" }, async () => currentTenant() as never);
    const fire = (params: Record<string, string>) => (fn as unknown as { run: (e: unknown) => Promise<string> }).run({ params });
    expect(await fire({ tenantId: "girassol", id: "b1" })).toBe("girassol");
    expect(await fire({ tenantId: "arcoiris", id: "b1" })).toBe("arcoiris");
    expect(await fire({ id: "b1" })).toBe("arcoiris");
    expect(() => fire({ tenantId: "Not An Id", id: "b1" })).toThrow(/refusing/);
  });
  it("a scheduled job runs for every company; another company's failure doesn't stop the rest", async () => {
    docs["tenants/girassol"] = {};
    docs["tenants/rota-junior"] = {};
    const ran: string[] = [];
    const fn = onTenantSchedule({ schedule: "every 24 hours" }, async () => {
      ran.push(currentTenant());
      if (currentTenant() === "girassol") throw new Error("boom");
    });
    await (fn as unknown as { run: (e: unknown) => Promise<void> }).run({});
    expect(ran).toEqual(["arcoiris", "girassol", "rota-junior"]);
  });
  it("a scheduled job that fails for Arco-Íris fails, as before", async () => {
    const fn = onTenantSchedule({ schedule: "every 24 hours" }, async () => { throw new Error("arcoiris broke"); });
    await expect((fn as unknown as { run: (e: unknown) => Promise<void> }).run({})).rejects.toThrow("arcoiris broke");
  });
});

describe("the external guard", () => {
  it("never lets another company reach Arco-Íris's Vendus, EasyPay or Gmail accounts", () => {
    for (const system of ["Vendus", "EasyPay", "Gmail send"]) {
      expect(() => runAsTenant("girassol", () => assertExternalCallsAllowed(system))).toThrow(/no .* account of its own/);
    }
  });
  it("for Arco-Íris still decides by project, as before (this test project isn't prod)", () => {
    expect(() => assertExternalCallsAllowed("Vendus")).toThrow(/only rainbow-prod-2454b/);
  });
});

// New KidClub work lands on `staging` written for one company (it happened the
// day this was built: closures.ts). This reads the sources and fails on
// anything that would quietly work on Arco-Íris only.
describe("no KidClub function assumes one company", () => {
  const dir = __dirname;
  const sources = readdirSync(dir)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "tenant.ts")
    .map((f) => ({ file: f, lines: readFileSync(join(dir, f), "utf8").split("\n") }));
  const code = (line: string) => line.replace(/\/\/.*$/, "").replace(/^\s*\*.*$/, "");
  const offenders = (pattern: RegExp, allowed: Record<string, RegExp> = {}) =>
    sources.flatMap(({ file, lines }) => lines
      .map((line, i) => ({ at: `${file}:${i + 1}`, line: code(line) }))
      .filter(({ line }) => pattern.test(line) && !allowed[file]?.test(line))
      .map(({ at, line }) => `${at}  ${line.trim()}`));

  it("declares callables, triggers and schedules with the onTenant* wrappers", () => {
    expect(offenders(/(?<![A-Za-z])(onCall|onSchedule|onDocumentCreated|onDocumentUpdated|onDocumentWritten)\s*[(<]/)).toEqual([]);
  });
  it("never writes Arco-Íris's path", () => {
    expect(offenders(/_apps\/arcoiris/)).toEqual([]);
  });
  it("checks staff with isStaff, never roles.rainbowAdmin", () => {
    // invoicePdfLogic keeps the old check for callers that pass roles and no `staff`.
    expect(offenders(/rainbowAdmin/, { "invoicePdfLogic.ts": /roles\?\.rainbowAdmin/ })).toEqual([]);
  });
});
