/// <reference types="vite/client" />
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirestore } from 'firebase/firestore';
import { isFirebaseHosting, isInstalledApp } from './origin';

/**
 * Where Google sign-in completes.
 *
 * Normally `<project>.firebaseapp.com`. Inside an app installed on an iPhone's
 * home screen that fails: Safari partitions storage by site, so a sign-in that
 * finishes on firebaseapp.com is invisible to the app on its own .web.app
 * domain and it comes back signed out. Every Hosting site of the project serves
 * the same /__/auth/handler, so the installed app uses its own host instead and
 * the whole flow stays first-party.
 *
 * Only for the installed app, deliberately: that host must also be listed as a
 * redirect URI on the project's Google OAuth client
 * (https://<host>/__/auth/handler), and until it is Google answers
 * redirect_uri_mismatch. Browser tabs keep the configured domain and so keep
 * working either way.
 */
function authDomain(): string {
  return isInstalledApp() && isFirebaseHosting()
    ? window.location.hostname
    : import.meta.env.VITE_FIREBASE_AUTH_DOMAIN!;
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY!,
  authDomain: authDomain(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID!,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET!,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID!,
  appId: import.meta.env.VITE_FIREBASE_APP_ID!,
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const fns = getFunctions(app, 'europe-west3');

export const db = getFirestore(app);

export const getStatusFn = httpsCallable(fns, 'legrandGetStatus');
export const setStateFn = httpsCallable<{
  // `bridge` is required by Netatmo's /setstate — omitting it returns 400.
  modules: Array<{
    id: string; bridge?: string; on?: boolean; target_position?: number;
    /** Dimmers (NLFN) only, 0–100. */
    brightness?: number;
  }>;
}>(fns, 'legrandSetState');

/** The heating automation's one-off "warm by HH:MM" (functions/src/domotics/warmBy.ts). Owner only. */
export const warmByFn = httpsCallable<
  { time?: string; target?: number | null; clear?: boolean; source?: 'app' | 'chat' },
  { cleared: boolean; at?: string; target?: number | null; local?: string; day?: string }
>(fns, 'domoticsWarmBy');

/** Tesla (functions/src/domotics/tesla.ts). Owner only. */
export interface TeslaCar {
  vin: string; id: string; name: string; model?: string; state: string;
  soc?: number; rangeKm?: number; chargeLimit?: number; chargingState?: string;
  chargeAmps?: number; chargeAmpsMax?: number; chargerPowerKw?: number; energyAddedKwh?: number; minutesToFull?: number;
  locked?: boolean; sentry?: boolean; insideC?: number; outsideC?: number; climateOn?: boolean;
  odometerKm?: number; lat?: number; lon?: number; shiftState?: string | null; speedKmh?: number; software?: string;
  readAt?: number;
}
export const teslaAuthStartFn = httpsCallable<{ redirectUri: string }, { url: string }>(fns, 'teslaAuthStart');
export const teslaAuthFinishFn = httpsCallable<{ code: string; state: string }, { ok: boolean }>(fns, 'teslaAuthFinish');
export const teslaRegisterPartnerFn = httpsCallable<void, { ok: boolean }>(fns, 'teslaRegisterPartner');
export const teslaVehiclesFn = httpsCallable<
  { refresh?: boolean },
  { connected: boolean; cars: TeslaCar[]; callsToday?: number; callCap?: number }
>(fns, 'teslaVehicles');

/** Charging sessions, month totals, consumption and battery estimate (functions/src/domotics/teslaCharging.ts). */
export interface TeslaChargingSession {
  id: string; vin: string; site: string; start: number; end?: number;
  kwh: number; cost: number; energyCost: number; otherFees: number; currency: string; invoiceIds: string[];
}
export interface TeslaChargingCar {
  vin: string;
  months: Array<{ month: string; sessions: number; kwh: number; cost: number; perKwh?: number }>;
  consumption: { from: number; to: number; km: number; kwh: number; whPerKm: number; cost: number; per100Km: number } | null;
  fullRangeKm: number | null;
  fullRangeByMonth: Array<{ month: string; km: number }>;
  capacityKwh: number | null;
  /** Real driving from our own readings: km per % used, so the real range. */
  driving: TeslaRealDriving | null;
  drivingByMonth: Array<{ month: string } & TeslaRealDriving>;
  readings: number;
}
export interface TeslaRealDriving {
  from: number; to: number; km: number; socUsed: number; kmPerPct: number; fullKm: number; whPerKm?: number;
}
export interface TeslaChargingResult {
  connected: boolean;
  sessions: TeslaChargingSession[];
  cars: TeslaChargingCar[];
  fetchedAt?: number | null;
  error?: string | null;
}
export const teslaChargingFn = httpsCallable<{ refresh?: boolean }, TeslaChargingResult>(fns, 'teslaCharging');

/** One command to one car (functions/src/domotics/teslaCommands.ts has the list and the limits). */
export type TeslaAction =
  | 'lock' | 'unlock' | 'climate_on' | 'climate_off' | 'set_temp'
  | 'charge_start' | 'charge_stop' | 'charge_limit' | 'charging_amps'
  | 'port_open' | 'port_close' | 'flash' | 'honk' | 'wake';
export const teslaCommandFn = httpsCallable<
  { vin: string; action: TeslaAction; value?: number },
  { ok: boolean; message?: string; state?: string }
>(fns, 'teslaCommand');
