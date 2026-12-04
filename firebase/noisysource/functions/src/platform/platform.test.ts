import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  AREAS, MODULES, MODULE_IDS, PLANS, PLAN_IDS, SERVICES, SERVICE_TYPES,
  availableModules, bookingFrom, cleanAccount, cleanContact, cleanOffer, cleanPricing, cleanRequest,
  demoCompanies, describeRequest, euros, matchOffers, monthlyFee, priceOf, quoteOffer, requestUnits,
  type Company, type Offer, type ServiceRequest,
} from "./platform";

const MARKER = "// ---- mirrored below:";
const mirroredPart = (path: string) => {
  const src = readFileSync(path, "utf8");
  const at = src.indexOf(MARKER);
  if (at < 0) throw new Error(`${path} has no "${MARKER}" line`);
  return src.slice(at);
};

describe("platform.ts mirror", () => {
  it("is identical to packages/shared/lib/platform.ts below the marker", () => {
    const shared = mirroredPart(join(__dirname, "../../../../../packages/shared/lib/platform.ts"));
    expect(mirroredPart(join(__dirname, "platform.ts"))).toBe(shared);
  });
});

const err = (fn: () => unknown) => {
  try { fn(); return ""; } catch (e) { return (e as Error).message; }
};

const demo = demoCompanies();
const companies: Company[] = demo.map((d) => d.company);
const offers: Offer[] = demo.flatMap((d) => d.offers.map((o) => ({ ...o, companyId: d.company.id })));

describe("cleanRequest and requestUnits", () => {
  it("counts transport as trips in a month of 4 weeks", () => {
    const r = cleanRequest("transport", { area: "Coimbra", school: " Colégio X ", children: "2", daysPerWeek: 5, direction: "round_trip" });
    expect(r).toEqual({ area: "Coimbra", school: "Colégio X", children: 2, daysPerWeek: 5, direction: "round_trip" });
    expect(requestUnits("transport", r)).toBe(80);
    expect(requestUnits("transport", { ...r, direction: "morning" })).toBe(40);
  });
  it("counts the other services", () => {
    expect(requestUnits("study_room", { area: "Coimbra", children: 2, daysPerWeek: 3 })).toBe(6);
    expect(requestUnits("birthday_party", { area: "Coimbra", children: 14, date: "2027-01-10" })).toBe(14);
    expect(requestUnits("holiday_camp", { area: "Coimbra", children: 2, days: 5, date: "2026-12-21" })).toBe(10);
  });
  it("refuses what a form shouldn't send", () => {
    expect(err(() => cleanRequest("transport", { area: "Lisboa" }))).toMatch(/zona/);
    expect(err(() => cleanRequest("transport", { area: "Coimbra", school: "" }))).toMatch(/Escola/);
    expect(err(() => cleanRequest("study_room", { area: "Coimbra", children: 0, daysPerWeek: 3 }))).toMatch(/crianças/);
    expect(err(() => cleanRequest("study_room", { area: "Coimbra", children: 1, daysPerWeek: 6 }))).toMatch(/Dias por semana/);
    expect(err(() => cleanRequest("birthday_party", { area: "Coimbra", children: 10, date: "10/01/2027" }))).toMatch(/data/);
    expect(err(() => cleanRequest("holiday_camp", { area: "Coimbra", children: 1.5, days: 5, date: "2026-12-21" }))).toMatch(/crianças/);
  });
  it("keeps only the service's own fields", () => {
    const r = cleanRequest("study_room", { area: "Coimbra", children: 1, daysPerWeek: 2, school: "x", days: 9, extra: true });
    expect(r).toEqual({ area: "Coimbra", children: 1, daysPerWeek: 2 });
  });
  it("describes a request in one line", () => {
    expect(describeRequest("transport", { area: "Coimbra", school: "Colégio X", children: 1, daysPerWeek: 5, direction: "round_trip" }))
      .toBe("Coimbra · Colégio X · 1 criança · 5 dias por semana · Ida e volta");
    expect(describeRequest("birthday_party", { area: "Coimbra", children: 14, date: "2027-01-10" })).toBe("Coimbra · 10/01/2027 · 14 crianças");
  });
});

describe("prices", () => {
  it("applies each rule", () => {
    expect(priceOf({ kind: "per_unit", unitCents: 700 }, 40)).toBe(28000);
    expect(priceOf({ kind: "base_included", baseCents: 18000, includedUnits: 12, extraUnitCents: 1200 }, 10)).toBe(18000);
    expect(priceOf({ kind: "base_included", baseCents: 18000, includedUnits: 12, extraUnitCents: 1200 }, 15)).toBe(21600);
    expect(priceOf({ kind: "fixed", amountCents: 15000 }, 99)).toBe(15000);
    expect(priceOf({ kind: "quote" }, 5)).toBeNull();
  });
  it("formats euros the Portuguese way", () => {
    expect(euros(28000)).toBe("280,00 €");
    expect(euros(123456789)).toBe("1 234 567,89 €");
    expect(euros(5)).toBe("0,05 €");
  });
  it("cleans a rule and refuses a broken one", () => {
    expect(cleanPricing({ kind: "per_unit", unitCents: "700", junk: 1 })).toEqual({ kind: "per_unit", unitCents: 700 });
    expect(err(() => cleanPricing({ kind: "per_unit", unitCents: -1 }))).toMatch(/inválido/);
    expect(err(() => cleanPricing({ kind: "per_unit", unitCents: 7.5 }))).toMatch(/inválido/);
    expect(err(() => cleanPricing({ kind: "free" }))).toMatch(/preço/);
  });
});

describe("matchOffers", () => {
  const transport = (over: Partial<ServiceRequest> = {}): ServiceRequest =>
    ({ area: "Coimbra", school: "Colégio X", children: 1, daysPerWeek: 5, direction: "round_trip", ...over });

  it("shows who can provide it: places first, priced before quotes, cheapest first", () => {
    const got = matchOffers("transport", transport(), offers, companies);
    expect(got.map((o) => [o.companyName, o.priceCents, o.waitingList])).toEqual([
      ["Rota Júnior", 34000, false],
      ["Trilho Seguro", null, false],
      ["Girassol Kids", 28000, true], // cheaper, but full: on its waiting list
    ]);
  });
  it("leaves out a company that doesn't serve the zone", () => {
    const got = matchOffers("transport", transport({ area: "Condeixa-a-Nova" }), offers, companies);
    expect(got.map((o) => o.companyName)).toEqual(["Colmeia dos Miúdos", "Rota Júnior", "Trilho Seguro"]);
  });
  it("holds a party to the offer's number of children", () => {
    const party = (children: number) =>
      matchOffers("birthday_party", { area: "Coimbra", children, date: "2027-01-10" }, offers, companies).map((o) => o.title);
    expect(party(4)).toEqual(["Animação em casa"]);
    expect(party(10)).toEqual(["Festa na Colmeia", "Animação em casa", "Festa completa"]);
    expect(party(35)).toEqual(["Festa na Colmeia"]);
  });
  it("leaves out a full offer when the company has no waiting list", () => {
    const rota = offers.find((o) => o.id === "demo-rota-transport")!;
    const got = matchOffers("transport", transport({ children: 6 }), [rota], companies);
    expect(got).toEqual([]);
  });
  it("leaves out a paused company, a switched-off service and an inactive offer", () => {
    const rota = offers.find((o) => o.id === "demo-rota-transport")!;
    const company = companies.find((c) => c.id === rota.companyId)!;
    expect(quoteOffer(rota, { ...company, status: "paused" }, transport())).toHaveProperty("reason");
    expect(quoteOffer(rota, { ...company, modules: [] }, transport())).toHaveProperty("reason");
    expect(quoteOffer({ ...rota, active: false }, company, transport())).toHaveProperty("reason");
    expect(quoteOffer(rota, company, transport())).toHaveProperty("option");
  });
  it("needs the quotes module for an offer without a price", () => {
    const trilho = offers.find((o) => o.id === "demo-trilho-transport")!;
    const company = companies.find((c) => c.id === trilho.companyId)!;
    expect(quoteOffer(trilho, { ...company, modules: ["transport"] }, transport())).toHaveProperty("reason");
  });
  it("turns an option into a booking, on the waiting list when full", () => {
    const [first, , full] = matchOffers("transport", transport(), offers, companies);
    expect(bookingFrom(first, "transport", transport())).toMatchObject({ companyId: "demo-rota-junior", priceCents: 34000, status: "requested", period: "month", vat: 6 });
    expect(bookingFrom(full, "transport", transport()).status).toBe("waiting");
  });
});

describe("modules, plans and the monthly fee", () => {
  it("every plan and module is well formed", () => {
    for (const p of PLAN_IDS) for (const m of PLANS[p].modules) expect(MODULE_IDS).toContain(m);
    for (const s of SERVICE_TYPES) {
      expect(MODULES[s].kind).toBe("service");
      expect(SERVICES[s].fields[0].key).toBe("area");
    }
    expect(PLANS.pro.modules).toHaveLength(MODULE_IDS.length);
  });
  it("adds an add-on only when it is sold as one", () => {
    expect(availableModules("starter", ["transport"])).toContain("transport");
    expect(availableModules("starter", ["reports"])).not.toContain("reports");
  });
  it("cleans an account", () => {
    const a = cleanAccount({ plan: "starter", addOns: ["transport", "transport", "reports", "study_room", "nope"], activeChildren: "12", members: [" Ana@Example.com ", "ana@example.com", "not-an-email"], contactEmail: " a@b.pt " });
    expect(a).toEqual({
      plan: "starter", addOns: ["transport"], available: ["transport", "study_room", "birthday_party", "holiday_camp", "quotes"],
      activeChildren: 12, contactEmail: "a@b.pt", members: ["ana@example.com"],
    });
    expect(err(() => cleanAccount({ plan: "free" }))).toMatch(/plano/);
  });
  it("adds up a month", () => {
    const fee = monthlyFee({ plan: "starter", addOns: ["transport"], activeChildren: 40 }, 3);
    expect(fee.lines.map((l) => l.cents)).toEqual([2900, 500, 2500, 300]);
    expect(fee.totalCents).toBe(6200);
    expect(monthlyFee({ plan: "pro", addOns: ["transport"], activeChildren: 10 }, 0).totalCents).toBe(12900);
  });
});

describe("offers and contacts", () => {
  it("cleans an offer", () => {
    const o = cleanOffer({ service: "birthday_party", title: " Festa ", pricing: { kind: "fixed", amountCents: 100 }, areas: ["Coimbra", "Lisboa", "Coimbra"], minChildren: "", maxChildren: "20", vat: 23 });
    expect(o).toMatchObject({ title: "Festa", areas: ["Coimbra"], minChildren: null, maxChildren: 20, spotsLeft: null, vat: 23, active: true });
    expect(cleanOffer({ ...o, vat: "x" }).vat).toBe("por_confirmar");
    expect(err(() => cleanOffer({ ...o, minChildren: 30 }))).toMatch(/mínimo/);
    expect(err(() => cleanOffer({ ...o, title: " " }))).toMatch(/Título/);
  });
  it("cleans a contact", () => {
    expect(cleanContact({ name: " Maria ", phone: "912 345 678" })).toEqual({ name: "Maria", phone: "912 345 678" });
    expect(err(() => cleanContact({ name: "Maria", phone: "123" }))).toMatch(/Telemóvel/);
    expect(err(() => cleanContact({ phone: "912345678" }))).toMatch(/Nome/);
  });
  it("the mock companies only use what exists, within their own accounts", () => {
    for (const d of demo) {
      expect(AREAS).toContain(d.company.area);
      for (const m of d.company.modules) expect(d.account.available).toContain(m);
      for (const o of d.offers) expect(cleanOffer(o)).toMatchObject({ title: o.title, pricing: o.pricing });
      expect(d.company.demo).toBe(true);
    }
  });
});
