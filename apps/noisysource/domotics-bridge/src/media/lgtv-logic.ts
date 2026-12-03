import type { MediaCommand, TvPower, TvShortcut } from './types';

/**
 * The pure half of the TV driver: what the app may ask for, and how the TV's
 * answers are read. Kept apart so the tests don't need a TV.
 */

export const TV_BUTTONS = [
  'HOME', 'BACK', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'MENU', 'INFO', 'EXIT',
] as const;
/** What a shortcut may press: the buttons above and the number keys. */
export const SHORTCUT_KEYS = [...TV_BUTTONS, '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
export const MAX_SHORTCUTS = 12;
const MAX_SHORTCUT_KEYS = 12;

export const TV_MEDIA = ['play', 'pause', 'stop', 'rewind', 'fastForward'] as const;

export type TvAction =
  | { kind: 'power'; on: boolean }
  | { kind: 'volume'; level: number }
  | { kind: 'volumeStep'; up: boolean }
  | { kind: 'mute'; mute: boolean }
  | { kind: 'input'; inputId: string }
  | { kind: 'app'; appId: string }
  | { kind: 'channelStep'; up: boolean }
  | { kind: 'media'; action: typeof TV_MEDIA[number] }
  | { kind: 'button'; name: typeof TV_BUTTONS[number] }
  | { kind: 'dashboard' }
  | { kind: 'shortcut'; id: string }
  | { kind: 'shortcutSave'; shortcut: TvShortcut }
  | { kind: 'shortcutDelete'; id: string }
  | { kind: 'pair' }
  | { kind: 'unpair' };

/** webOS ids are dotted names (`com.webos.app.hdmi1`, `netflix`, `HDMI_1`). Nothing else is passed on. */
const WEBOS_ID = /^[A-Za-z0-9._-]{1,80}$/;

const SHORTCUT_ID = /^[a-z0-9]{4,24}$/;

/**
 * A shortcut as the app sends it, or null when it isn't one. Without an id it
 * is a new one and gets `newId`. The name is plain text for a button; the app
 * id and the keys are held to what the TV driver would accept anyway.
 */
export function parseShortcut(value: unknown, newId: string): TvShortcut | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const name = typeof v.name === 'string' ? v.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 30) : '';
  if (!name || typeof v.appId !== 'string' || !WEBOS_ID.test(v.appId)) return null;
  const keys = Array.isArray(v.keys) ? v.keys : [];
  if (keys.length > MAX_SHORTCUT_KEYS || keys.some(k => !(SHORTCUT_KEYS as readonly unknown[]).includes(k))) return null;
  const id = typeof v.id === 'string' && SHORTCUT_ID.test(v.id) ? v.id : newId;
  const wait = typeof v.wait === 'number' && Number.isFinite(v.wait) ? Math.max(2, Math.min(30, Math.round(v.wait))) : 8;
  return { id, name, appId: v.appId, keys: keys as string[], wait };
}

/** The list after saving one: replaced in place when its id is known, added at the end otherwise. */
export function withShortcut(list: TvShortcut[], sc: TvShortcut): TvShortcut[] {
  if (list.some(x => x.id === sc.id)) return list.map(x => (x.id === sc.id ? sc : x));
  if (list.length >= MAX_SHORTCUTS) throw new Error(`at most ${MAX_SHORTCUTS} shortcuts per TV`);
  return [...list, sc];
}

/** Translates `{code, value}` into actions, dropping anything not understood. */
export function parseTvCommands(commands: MediaCommand[]): TvAction[] {
  const out: TvAction[] = [];
  for (const { code, value } of commands) {
    switch (code) {
      case 'power': if (typeof value === 'boolean') out.push({ kind: 'power', on: value }); break;
      case 'volume':
        if (typeof value === 'number' && Number.isFinite(value)) {
          out.push({ kind: 'volume', level: Math.max(0, Math.min(100, Math.round(value))) });
        }
        break;
      case 'volume_step': if (value === 'up' || value === 'down') out.push({ kind: 'volumeStep', up: value === 'up' }); break;
      case 'mute': if (typeof value === 'boolean') out.push({ kind: 'mute', mute: value }); break;
      case 'input': if (typeof value === 'string' && WEBOS_ID.test(value)) out.push({ kind: 'input', inputId: value }); break;
      case 'app': if (typeof value === 'string' && WEBOS_ID.test(value)) out.push({ kind: 'app', appId: value }); break;
      case 'channel_step': if (value === 'up' || value === 'down') out.push({ kind: 'channelStep', up: value === 'up' }); break;
      case 'media':
        if ((TV_MEDIA as readonly unknown[]).includes(value)) out.push({ kind: 'media', action: value as TvAction & never });
        break;
      case 'button':
        if ((TV_BUTTONS as readonly unknown[]).includes(value)) out.push({ kind: 'button', name: value as TvAction & never });
        break;
      // The house dashboard in the TV's browser. Only that page: the address is the bridge's to choose, never the caller's.
      case 'open': if (value === 'dashboard') out.push({ kind: 'dashboard' }); break;
      case 'shortcut': if (typeof value === 'string' && SHORTCUT_ID.test(value)) out.push({ kind: 'shortcut', id: value }); break;
      case 'shortcut_save': {
        const shortcut = parseShortcut(value, Math.random().toString(36).slice(2, 10).padEnd(8, '0'));
        if (shortcut) out.push({ kind: 'shortcutSave', shortcut });
        break;
      }
      case 'shortcut_delete': if (typeof value === 'string' && SHORTCUT_ID.test(value)) out.push({ kind: 'shortcutDelete', id: value }); break;
      case 'pair': if (value === true) out.push({ kind: 'pair' }); break;
      case 'unpair': if (value === true) out.push({ kind: 'unpair' }); break;
    }
  }
  return out;
}

/**
 * `ssap://audio/getVolume` changed shape over the years: older webOS answers
 * `{volume, muted}`, 2022+ `{volumeStatus: {volume, muteStatus}}`.
 */
export function readVolume(res: unknown): { volume?: number; muted?: boolean } {
  const r = (res ?? {}) as Record<string, unknown>;
  const vs = (r.volumeStatus ?? {}) as Record<string, unknown>;
  const volume = typeof vs.volume === 'number' ? vs.volume : typeof r.volume === 'number' ? r.volume : undefined;
  const muted = typeof vs.muteStatus === 'boolean' ? vs.muteStatus : typeof r.muted === 'boolean' ? r.muted
    : typeof r.mute === 'boolean' ? r.mute : undefined;
  return { volume, muted };
}

export function readInputs(res: unknown): Array<{ id: string; label: string }> {
  const devices = ((res ?? {}) as { devices?: unknown[] }).devices;
  if (!Array.isArray(devices)) return [];
  return devices.flatMap(d => {
    const e = (d ?? {}) as Record<string, unknown>;
    return typeof e.id === 'string' ? [{ id: e.id, label: typeof e.label === 'string' ? e.label : e.id }] : [];
  });
}

/**
 * The launcher lists everything installed, settings screens included. The
 * app gets the visible ones, ordered as on the TV's own launcher, capped so
 * the published state stays small.
 */
export function readApps(res: unknown, max = 24): Array<{ id: string; title: string }> {
  const points = ((res ?? {}) as { launchPoints?: unknown[] }).launchPoints;
  if (!Array.isArray(points)) return [];
  return points.flatMap(p => {
    const e = (p ?? {}) as Record<string, unknown>;
    if (typeof e.id !== 'string' || e.visible === false) return [];
    return [{ id: e.id, title: typeof e.title === 'string' ? e.title : e.id }];
  }).slice(0, max);
}

const POWER: Record<string, TvPower> = {
  Active: 'on', 'Active Standby': 'standby', Suspend: 'off', 'Screen Off': 'screen_off',
  'Screen Saver': 'screen_saver', 'Power Off': 'off',
};

export function readPower(state: unknown, connected: boolean): TvPower {
  if (typeof state === 'string' && POWER[state]) return POWER[state];
  // lgtv2 hands it over already mapped.
  if (typeof state === 'string' && ['on', 'standby', 'screen_off', 'screen_saver', 'off'].includes(state)) {
    return state as TvPower;
  }
  // Older webOS has no power service: answering at all means on.
  return connected ? 'on' : 'off';
}
