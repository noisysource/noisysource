import type { DeviceState } from '../tuya';
import type { InverterReading } from '../inverter';
import type { MediaState } from '../media/types';
import { readHeating } from '../readings';
import { streamName } from '../media/tapo';

/**
 * What the television's dashboard shows (GET /tv/data, drawn by page.ts).
 *
 * The page is served by the bridge over plain http on the house network, with
 * no sign-in, like /state: so it carries only what is fine for anyone on the
 * house Wi-Fi to see, and nothing that changes anything. The heating and the
 * energy come from the bridge's own readings; the cameras from go2rtc. Two
 * things the bridge doesn't have, it fetches while the page is open, and only
 * then:
 *   - lights and blinds, from the Netatmo cloud through the read-only
 *     callables (legrandGetHome, legrandGetStatus), as the bridge's own user;
 *   - the cars, from `domotics_tesla/_tv`, a summary the Tesla function writes
 *     without positions. The bridge never talks to Tesla.
 */

export interface TvClimate {
  zones: Array<{ name: string; current?: number; target?: number; heating: boolean; online: boolean }>;
  pump?: { on: boolean; online: boolean; fault: boolean; hz?: number; waterOut?: number };
  outdoor?: number;
}

export interface TvEnergy {
  online: boolean;
  solarW?: number;
  houseW?: number;
  /** Positive: buying from the grid. Negative: sending to it. */
  gridW?: number;
  /** Positive: charging. Negative: discharging. */
  batteryW?: number;
  soc?: number;
}

export interface TvLights {
  rooms: Array<{ name: string; on: string[]; lights: number }>;
  on: number;
  lights: number;
  blindsOpen: number;
  blinds: number;
  /** When Netatmo was last read (ms). */
  at: number;
}

export interface TvCar {
  name: string;
  state: string;
  soc?: number;
  rangeKm?: number;
  chargeLimit?: number;
  chargingState?: string;
  chargerPowerKw?: number;
  minutesToFull?: number;
  readAt?: number;
}

export interface TvData {
  now: number;
  updatedAt: number;
  climate: TvClimate;
  energy?: TvEnergy;
  lights?: TvLights;
  lightsError?: string;
  cars?: TvCar[];
  carsAt?: number;
  cameras: Array<{ id: string; name: string; online: boolean; live: boolean; stream: string }>;
  /** go2rtc as the television reaches it, or null: then the page shows stills from the bridge. */
  liveBase: string | null;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function climateOf(devices: DeviceState[]): TvClimate {
  const { zones, pump } = readHeating(devices);
  return {
    zones: zones.map(z => ({ name: z.name, current: z.current, target: z.target, heating: z.valveOpen, online: z.online })),
    pump: pump && { on: pump.on, online: pump.online, fault: pump.fault, hz: pump.hz, waterOut: pump.waterOut },
    outdoor: pump?.outdoor,
  };
}

export function energyOf(inv: InverterReading | undefined): TvEnergy | undefined {
  if (!inv) return undefined;
  return {
    online: inv.online,
    solarW: num(inv.pvPowerW),
    houseW: num(inv.consumptionW),
    // The inverter counts power sent to the grid as positive (app: data/energy.ts, gridFlow).
    gridW: inv.gridPowerW === undefined ? undefined : -inv.gridPowerW,
    batteryW: num(inv.batteryPowerW),
    soc: num(inv.soc),
  };
}

interface NetatmoModule { id?: string; name?: string; room_id?: string; on?: unknown; current_position?: unknown }

/**
 * Lights and blinds per room, from Netatmo's two answers (what the callables
 * return, as they are). A module is a light when its status carries `on`, a
 * blind when it carries `current_position` (% open). Names and rooms come from
 * the layout; a module the layout doesn't know keeps its id.
 */
export function lightsOf(home: unknown, status: unknown, at: number): TvLights {
  const h = ((home as { body?: { homes?: unknown[] } })?.body?.homes?.[0] ?? {}) as {
    rooms?: Array<{ id?: string; name?: string }>; modules?: NetatmoModule[];
  };
  const roomName = new Map((h.rooms ?? []).map(r => [String(r.id), String(r.name ?? '')]));
  const meta = new Map((h.modules ?? []).map(m => [String(m.id), m]));
  const modules = ((status as { body?: { home?: { modules?: NetatmoModule[] } } })?.body?.home?.modules ?? []);

  const rooms = new Map<string, { name: string; on: string[]; lights: number }>();
  let blinds = 0;
  let blindsOpen = 0;
  for (const m of modules) {
    const info = meta.get(String(m.id));
    if (typeof m.current_position === 'number') {
      blinds++;
      if (m.current_position > 0) blindsOpen++;
      continue;
    }
    if (typeof m.on !== 'boolean') continue;
    const room = roomName.get(String(info?.room_id)) || 'Outras';
    let r = rooms.get(room);
    if (!r) rooms.set(room, (r = { name: room, on: [], lights: 0 }));
    r.lights++;
    if (m.on) r.on.push(String(info?.name ?? m.id));
  }
  const list = [...rooms.values()].sort((a, b) => b.on.length - a.on.length || a.name.localeCompare(b.name));
  return {
    rooms: list,
    on: list.reduce((n, r) => n + r.on.length, 0),
    lights: list.reduce((n, r) => n + r.lights, 0),
    blindsOpen, blinds, at,
  };
}

export function carsOf(doc: Record<string, unknown> | null): TvCar[] | undefined {
  if (!doc || !Array.isArray(doc.cars)) return undefined;
  return (doc.cars as Array<Record<string, unknown>>).map(c => ({
    name: String(c.name ?? 'Carro'),
    state: String(c.state ?? ''),
    soc: num(c.soc), rangeKm: num(c.rangeKm), chargeLimit: num(c.chargeLimit),
    chargingState: typeof c.chargingState === 'string' ? c.chargingState : undefined,
    chargerPowerKw: num(c.chargerPowerKw), minutesToFull: num(c.minutesToFull), readAt: num(c.readAt),
  }));
}

/** The page asks every 15 s; without a request for this long, nothing is fetched any more. */
const WATCH_WINDOW_MS = 90_000;
/** Lights change when someone presses a switch; a minute is soon enough on a wall display. */
const LIGHTS_EVERY_MS = 60_000;
/** After a failed read (Netatmo down, no internet): wait before trying again. */
const LIGHTS_RETRY_MS = 5 * 60_000;
/** Names and rooms change when Renato renames something in the Legrand app. */
const HOME_EVERY_MS = 12 * 60 * 60_000;
/** The Tesla function refreshes its summary at most every few minutes, hourly when nobody has Carros open. */
const CARS_EVERY_MS = 5 * 60_000;
/** The bridge's own readings: asked to refresh when older than this while the page is open. */
const STATE_MAX_AGE_MS = 2 * 60_000;
/**
 * A hard daily ceiling on the bridge's calls to the lights callables: each is
 * a Cloud Function run and a Netatmo request. A television on all day is 1440.
 */
const LIGHT_CALLS_PER_DAY = Number(process.env.TV_LIGHT_CALLS_PER_DAY ?? 1600);

export interface TvSources {
  /** The bridge's state, without counting as a client watching the heating. */
  peekState: () => { devices: DeviceState[]; inverter?: InverterReading; updatedAt: number };
  /** A normal (backoff-respecting) poll of the Tuya devices and the inverter. */
  refreshState: () => Promise<void>;
  media?: { state: () => MediaState; watch: () => void };
  /** Calls a callable as the bridge's user. Absent without Firestore credentials. */
  callFunction?: (name: string, data?: Record<string, unknown>) => Promise<unknown>;
  getDoc?: (path: string) => Promise<Record<string, unknown> | null>;
  liveBase: string | null;
  now?: () => number;
}

export function createTvDashboard(src: TvSources) {
  const now = src.now ?? Date.now;
  let seenAt = 0;
  let home: unknown;
  let homeAt = 0;
  let lights: TvLights | undefined;
  let lightsError: string | undefined;
  let lightsTriedAt = 0;
  let lightsBusy = false;
  let lightsDay = '';
  let lightCalls = 0;
  let cars: TvCar[] | undefined;
  let carsAt: number | undefined;
  let carsTriedAt = 0;
  let carsBusy = false;
  let stateBusy = false;

  function spend(): boolean {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (day !== lightsDay) { lightsDay = day; lightCalls = 0; }
    if (lightCalls >= LIGHT_CALLS_PER_DAY) return false;
    lightCalls++;
    return true;
  }

  async function refreshLights() {
    if (!src.callFunction || lightsBusy) return;
    const wait = lightsError ? LIGHTS_RETRY_MS : LIGHTS_EVERY_MS;
    if (now() - lightsTriedAt < wait) return;
    lightsBusy = true;
    lightsTriedAt = now();
    try {
      if (!home || now() - homeAt > HOME_EVERY_MS) {
        if (!spend()) throw new Error('daily limit reached');
        home = await src.callFunction('legrandGetHome');
        homeAt = now();
      }
      if (!spend()) throw new Error('daily limit reached');
      lights = lightsOf(home, await src.callFunction('legrandGetStatus'), now());
      lightsError = undefined;
    } catch (err) {
      lightsError = (err as Error).message.slice(0, 160);
      console.warn('[tv] lights not read:', lightsError);
    } finally {
      lightsBusy = false;
    }
  }

  async function refreshCars() {
    if (!src.getDoc || carsBusy || now() - carsTriedAt < CARS_EVERY_MS) return;
    carsBusy = true;
    carsTriedAt = now();
    try {
      const doc = await src.getDoc('domotics_tesla/_tv');
      const read = carsOf(doc);
      if (read) { cars = read; carsAt = num(doc?.at); }
    } catch (err) {
      console.warn('[tv] cars not read:', (err as Error).message);
    } finally {
      carsBusy = false;
    }
  }

  async function refreshState() {
    if (stateBusy || now() - src.peekState().updatedAt < STATE_MAX_AGE_MS) return;
    stateBusy = true;
    try { await src.refreshState(); } catch { /* the poll logs its own failures */ } finally { stateBusy = false; }
  }

  /** Answers at once from what is known, and starts whatever is due. Never waits on the cloud. */
  function data(): TvData {
    seenAt = now();
    void refreshLights();
    void refreshCars();
    void refreshState();
    src.media?.watch();
    const s = src.peekState();
    const cams = src.media?.state().cameras ?? [];
    return {
      now: now(),
      updatedAt: s.updatedAt,
      climate: climateOf(s.devices),
      energy: energyOf(s.inverter),
      lights,
      // Only worth a line on the screen when there is nothing to show instead.
      lightsError: lights ? undefined : lightsError,
      cars, carsAt,
      cameras: cams.map(c => ({
        id: c.id, name: c.name, online: c.online, live: c.live, stream: streamName(c.id.replace(/^cam:/, ''), true),
      })),
      liveBase: src.liveBase,
    };
  }

  return { data, watched: () => now() - seenAt < WATCH_WINDOW_MS, lightCallsToday: () => lightCalls };
}

export type TvDashboard = ReturnType<typeof createTvDashboard>;
