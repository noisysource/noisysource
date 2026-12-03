import { describe, it, expect } from "vitest";
import { buildAuthUrl, firestoreSafe, listDue, lisbonDay, shouldReadCar, summarize, tvCars, DATA_MIN_INTERVAL_MS, REDIRECT_URIS } from "./teslaLogic";

describe("buildAuthUrl", () => {
  it("asks for offline access and the car scopes, with our redirect and state", () => {
    const u = new URL(buildAuthUrl(REDIRECT_URIS[0], "abc"));
    expect(u.origin + u.pathname).toBe("https://auth.tesla.com/oauth2/v3/authorize");
    expect(u.searchParams.get("redirect_uri")).toBe("https://noisysource-prod-domotics.web.app/tesla/callback");
    expect(u.searchParams.get("state")).toBe("abc");
    expect(u.searchParams.get("scope")).toContain("offline_access");
    expect(u.searchParams.get("scope")).toContain("vehicle_location");
    expect(u.searchParams.get("prompt_missing_scopes")).toBe("true");
  });
});

describe("lisbonDay", () => {
  it("uses Lisbon's date, also on summer time", () => {
    expect(lisbonDay(Date.parse("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
    expect(lisbonDay(Date.parse("2026-12-31T23:30:00Z"))).toBe("2026-12-31");
  });
});

describe("shouldReadCar", () => {
  const now = 1_800_000_000_000;
  it("never asks an asleep or offline car (that would wake it)", () => {
    expect(shouldReadCar("asleep", undefined, now)).toBe(false);
    expect(shouldReadCar("offline", undefined, now)).toBe(false);
    expect(shouldReadCar(undefined, undefined, now)).toBe(false);
  });
  it("asks an online car at most every few minutes", () => {
    expect(shouldReadCar("online", undefined, now)).toBe(true);
    expect(shouldReadCar("online", now - 60_000, now)).toBe(false);
    expect(shouldReadCar("online", now - DATA_MIN_INTERVAL_MS, now)).toBe(true);
  });
});

describe("summarize", () => {
  it("lists a car without data", () => {
    const s = summarize({ id_s: "123", vin: "5YJX", display_name: "", state: "asleep" });
    expect(s).toMatchObject({ id: "123", vin: "5YJX", name: "Tesla", state: "asleep" });
    expect(s.soc).toBeUndefined();
  });
  it("converts miles to km and reads charging, lock and position", () => {
    const s = summarize(
      { id_s: "9", vin: "LRW3", display_name: "Branco", state: "online" },
      {
        charge_state: { battery_level: 68, battery_range: 192.6, charge_limit_soc: 80, charging_state: "Charging", charge_amps: 9, charge_current_request_max: 13, charger_power: 2, charge_energy_added: 6.83, time_to_full_charge: 1.5 },
        climate_state: { inside_temp: 17.04, outside_temp: 12, is_climate_on: false },
        drive_state: { latitude: 40.24, longitude: -8.42, shift_state: null, speed: null },
        vehicle_state: { locked: true, sentry_mode: false, odometer: 30000, car_version: "2026.44.1 abc" },
        vehicle_config: { car_type: "model3" },
      },
      1000,
    );
    expect(s).toMatchObject({
      name: "Branco", model: "Model 3", soc: 68, rangeKm: 310, chargingState: "Charging", chargeAmps: 9, chargeAmpsMax: 13,
      energyAddedKwh: 6.8, minutesToFull: 90, locked: true, insideC: 17, odometerKm: 48280, lat: 40.24, lon: -8.42,
      software: "2026.44.1", readAt: 1000,
    });
    expect(s.speedKmh).toBeUndefined();
  });
});

describe("firestoreSafe", () => {
  const hasUndefined = (v: unknown): boolean =>
    v === undefined || (typeof v === "object" && v !== null && Object.values(v).some(hasUndefined));

  it("leaves nothing Firestore would refuse in a car Tesla reported without data", () => {
    const bare = summarize({ vin: "5YJ", id_s: "1", display_name: "X", state: "asleep" });
    expect(hasUndefined(bare)).toBe(true); // what used to reach ref.set
    const safe = firestoreSafe({ ...bare, errorAt: 1, error: "403" });
    expect(hasUndefined(safe)).toBe(false);
    expect(safe).toMatchObject({ vin: "5YJ", name: "X", state: "asleep", errorAt: 1, error: "403" });
  });

  it("keeps null, zero, false and empty strings, and works inside arrays and nested maps", () => {
    expect(firestoreSafe({ a: null, b: 0, c: false, d: "", e: undefined, f: { g: undefined, h: 1 }, i: [1, undefined, { j: undefined }] }))
      .toEqual({ a: null, b: 0, c: false, d: "", f: { h: 1 }, i: [1, {}] });
  });
});

describe("listDue", () => {
  it("re-reads the car list every 2 min, or after 20 s on Atualizar", () => {
    expect(listDue(30_000, false)).toBe(false);
    expect(listDue(30_000, true)).toBe(true);
    expect(listDue(10_000, true)).toBe(false);
    expect(listDue(120_000, false)).toBe(true);
  });
});

describe("tvCars", () => {
  it("keeps battery and charging, and drops where the car is", () => {
    const [c] = tvCars([{
      vin: "5YJXXXXXXXXXXXXXX", id: "1", name: "Batman", model: "Model X", state: "online", soc: 71, rangeKm: 310,
      chargeLimit: 80, chargingState: "Charging", chargerPowerKw: 2.3, minutesToFull: 240, locked: true,
      lat: 40.2, lon: -8.4, speedKmh: 0, odometerKm: 123456, readAt: 5,
    }]);
    expect(c).toEqual({
      name: "Batman", model: "Model X", state: "online", soc: 71, rangeKm: 310, chargeLimit: 80,
      chargingState: "Charging", chargerPowerKw: 2.3, minutesToFull: 240, locked: true, readAt: 5,
    });
    expect(JSON.stringify(c)).not.toMatch(/5YJ|40\.2|-8\.4|123456/);
  });
});
