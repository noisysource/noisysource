import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const docs: Record<string, Record<string, unknown> | undefined> = {};
let failReads = false;
vi.mock("firebase-admin", () => ({
  apps: [{}],
  initializeApp: () => undefined,
  firestore: () => ({
    collection: (c: string) => ({
      doc: (id: string) => ({
        get: async () => {
          if (failReads) throw new Error("unavailable");
          const data = docs[`${c}/${id}`];
          return { exists: !!data, data: () => data, get: (k: string) => data?.[k] };
        },
      }),
    }),
  }),
}));

import {
  FEATURES, FEATURE_IDS, FEATURES_WITHOUT_OWN_ACCOUNTS, PLANS, PLAN_IDS, SERVICE_FEATURES,
  cleanFeatures, featureState, hasFeature, planFeatures, withAllowed, withToggled,
} from "./features";
import { assertFeature, clearTenantFeaturesCache, tenantFeatures } from "./tenantFeatures";
import { runAsTenant } from "./tenant";

const MARKER = "// ---- mirrored below:";
const mirroredPart = (path: string) => {
  const src = readFileSync(path, "utf8");
  const at = src.indexOf(MARKER);
  if (at < 0) throw new Error(`${path} has no "${MARKER}" line`);
  return src.slice(at);
};

describe("features.ts mirror", () => {
  it("is identical to packages/shared/lib/features.ts below the marker", () => {
    expect(mirroredPart(join(__dirname, "features.ts"))).toBe(mirroredPart(join(__dirname, "../../../packages/shared/lib/features.ts")));
  });
});

describe("a company's features", () => {
  it("Arco-Íris has everything when its document doesn't say", () => {
    for (const data of [undefined, null, {}, { name: "x" }]) {
      expect(featureState(data, true).on).toEqual([...FEATURE_IDS]);
    }
  });
  it("another company has nothing when its document doesn't say", () => {
    expect(featureState(undefined, false)).toEqual({ allowed: [], enabled: [], on: [] });
    expect(featureState({ name: "Girassol" }, false).on).toEqual([]);
  });
  it("a feature is on when it is allowed and switched on", () => {
    const s = featureState({ allowed: ["transport", "study_room"], enabled: ["transport", "parties"] }, false);
    expect(s.on).toEqual(["transport"]);
    expect(hasFeature(s, "transport")).toBe(true);
    expect(hasFeature(s, "study_room")).toBe(false); // allowed, not switched on
    expect(hasFeature(s, "parties")).toBe(false); // switched on, not allowed
  });
  it("Arco-Íris can have a feature taken away, and an empty list means none", () => {
    expect(featureState({ enabled: ["transport"] }, true).on).toEqual(["transport"]);
    expect(featureState({ allowed: [] }, true).on).toEqual([]);
  });
  it("ignores what isn't a feature, and keeps the catalogue's order", () => {
    expect(cleanFeatures(["staff", "nope", "transport", "transport", 7])).toEqual(["transport", "staff"]);
    expect(cleanFeatures("transport")).toEqual([]);
  });
});

describe("changing them", () => {
  const state = featureState({ allowed: ["transport", "study_room", "parties"], enabled: ["transport", "parties"] }, false);
  it("the platform takes a feature away: it is switched off too", () => {
    expect(withAllowed(state, ["study_room", "parties", "camps"])).toEqual({ allowed: ["study_room", "parties", "camps"], enabled: ["parties"] });
  });
  it("the company switches on and off within what it is allowed", () => {
    expect(withToggled(state, "study_room", true)).toEqual(["transport", "study_room", "parties"]);
    expect(withToggled(state, "transport", false)).toEqual(["parties"]);
    expect(withToggled(state, "invoicing", true)).toEqual(["transport", "parties"]); // not allowed: nothing changes
  });
});

describe("the catalogue and the plans", () => {
  it("every service is a feature a company can have without accounts of its own", () => {
    for (const f of SERVICE_FEATURES) expect(FEATURES_WITHOUT_OWN_ACCOUNTS).toContain(f);
    expect(SERVICE_FEATURES).toEqual(["transport", "study_room", "parties", "camps", "events"]);
  });
  it("payments, invoices and email need the company's own accounts", () => {
    expect(FEATURE_IDS.filter((f) => FEATURES[f].ownAccounts)).toEqual(["online_payments", "invoicing", "email"]);
  });
  it("a plan gives only what the company can have today", () => {
    for (const p of PLAN_IDS) for (const f of PLANS[p].features) expect(FEATURE_IDS).toContain(f);
    expect(planFeatures("pro", false)).toEqual(FEATURES_WITHOUT_OWN_ACCOUNTS);
    expect(planFeatures("pro", true)).toEqual([...FEATURE_IDS]);
    expect(planFeatures("starter", false)).toEqual(["study_room", "parties", "camps", "events"]);
  });
});

describe("assertFeature (functions refuse what a company hasn't got)", () => {
  beforeEach(() => {
    for (const k of Object.keys(docs)) delete docs[k];
    failReads = false;
    clearTenantFeaturesCache();
  });
  it("Arco-Íris: everything, with no document", async () => {
    await expect(assertFeature("camps")).resolves.toBeUndefined();
    await expect(assertFeature("online_payments")).resolves.toBeUndefined();
  });
  it("Arco-Íris: a failed read never takes a feature away", async () => {
    failReads = true;
    await expect(assertFeature("camps")).resolves.toBeUndefined();
  });
  it("Arco-Íris: what its document switched off is refused", async () => {
    docs["tenants/arcoiris"] = { enabled: ["transport", "study_room"] };
    await expect(assertFeature("transport")).resolves.toBeUndefined();
    await expect(assertFeature("camps")).rejects.toMatchObject({ code: "failed-precondition" });
  });
  it("another company: only what is allowed and on", async () => {
    docs["tenants/girassol"] = { allowed: ["camps", "parties"], enabled: ["camps"] };
    await runAsTenant("girassol", async () => {
      await expect(assertFeature("camps")).resolves.toBeUndefined();
      await expect(assertFeature("parties")).rejects.toMatchObject({ code: "failed-precondition" });
      await expect(assertFeature("transport")).rejects.toMatchObject({ code: "failed-precondition" });
      expect((await tenantFeatures()).on).toEqual(["camps"]);
    });
  });
  it("another company: a failed read refuses (it has nothing by default)", async () => {
    failReads = true;
    await runAsTenant("girassol", async () => {
      await expect(assertFeature("camps")).rejects.toThrow("unavailable");
    });
  });
  it("one company's answer is never another's", async () => {
    docs["tenants/girassol"] = { allowed: ["camps"], enabled: ["camps"] };
    docs["tenants/rota-junior"] = { allowed: ["transport"], enabled: ["transport"] };
    await runAsTenant("girassol", () => assertFeature("camps"));
    await runAsTenant("rota-junior", async () => {
      await expect(assertFeature("camps")).rejects.toMatchObject({ code: "failed-precondition" });
    });
  });
});
