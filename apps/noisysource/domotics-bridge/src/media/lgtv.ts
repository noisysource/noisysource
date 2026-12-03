import { join } from 'node:path';
import type LGTVType from 'lgtv2';
import { probe, withTimeout } from './net';
import {
  withShortcut,
  parseTvCommands, readApps, readInputs, readPower, readVolume, type TvAction,
} from './lgtv-logic';
import type { MediaStore } from './store';
import type { MediaCommand, TvConfig, TvShortcut, TvState } from './types';

/**
 * LG webOS TV over its local SSAP WebSocket (wss://tv:3001, ws://tv:3000 on
 * older sets), through lgtv2. Wake-on-LAN for switching it on, since a TV in
 * standby doesn't answer on the socket at all.
 *
 * Pairing happens once: the TV shows a prompt, someone accepts it with the
 * remote, and the TV issues a client key that the bridge keeps (store.ts).
 * Until then the bridge never opens the socket by itself, or every poll would
 * put the prompt back on the screen.
 *
 * One connection at a time, opened on demand and closed when nobody has used
 * it for a while: lgtv2's reconnect loop is off, so a TV switched off at the
 * wall costs a failed connect per poll and nothing more.
 */

/**
 * Loaded on first use, not at startup: a house without a TV shouldn't pay for
 * it in the bridge's 140 MB. ESM-only, but since Node 22.12 `require` loads it
 * and returns the constructor (lgtv2's own note).
 */
let lgtv: typeof LGTVType | undefined;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const loadLgtv = () => (lgtv ??= require('lgtv2') as typeof LGTVType);

const CONNECT_TIMEOUT_MS = 8_000;
const REQUEST_TIMEOUT_MS = 6_000;
/** How long the prompt stays answerable before we give up waiting. */
const PAIR_WINDOW_MS = 60_000;
const IDLE_CLOSE_MS = 90_000;
/** Inputs and installed apps barely change; re-read them now and then, not every poll. */
const CATALOGUE_EVERY_MS = 10 * 60_000;
/** After Wake-on-LAN: how long the TV may take to answer, and how long to let it settle before opening an app. */
const WAKE_MAX_MS = 45_000;
const WAKE_SETTLE_MS = 4_000;
/** Between two key presses of a shortcut: an app drops keys sent faster than it redraws. */
const KEY_GAP_MS = 700;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const POINTER_SOCKET = 'ssap://com.webos.service.networkinput/getPointerInputSocket';

const MEDIA_URI: Record<string, string> = {
  play: 'ssap://media.controls/play', pause: 'ssap://media.controls/pause',
  stop: 'ssap://media.controls/stop', rewind: 'ssap://media.controls/rewind',
  fastForward: 'ssap://media.controls/fastForward',
};

/** `dashboardUrl`: the house dashboard as the TV reaches it (the bridge's /tv), or null when the bridge doesn't know its own address. */
export function createTv(config: TvConfig, store: MediaStore, macDir: string, dashboardUrl: string | null = null) {
  let tv: LGTVType | null = null;
  let pointer: LGTVType.SpecializedSocket | null = null;
  let idleTimer: NodeJS.Timeout | null = null;
  let prompting = false;
  let lastError: string | undefined;
  /** The shortcut under way, by name; one at a time. */
  let doing: string | undefined;
  let catalogue: { inputs: TvState['inputs']; apps: TvState['apps']; at: number } = { inputs: [], apps: [], at: 0 };
  let last: TvState = {
    id: `tv:${config.id}`, name: config.name, online: false, paired: !!store.tvKey(config.id),
    prompting: false, canWake: !!config.mac, power: 'unknown', inputs: [], apps: [], dashboard: !!dashboardUrl,
    shortcuts: store.shortcuts(config.id),
  };

  function close() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
    try { pointer?.close(); } catch { /* gone */ }
    pointer = null;
    const t = tv;
    tv = null;
    if (t) void t.disconnect().catch(() => {});
  }

  function touch() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(close, IDLE_CLOSE_MS);
  }

  /** A connection being made, shared: a second caller must not tear down the first one's socket. */
  let opening: Promise<LGTVType> | null = null;

  function open(allowPrompt: boolean): Promise<LGTVType> {
    if (tv?.connected) { touch(); return Promise.resolve(tv); }
    if (opening) return opening;
    const p = connect(allowPrompt).finally(() => { if (opening === p) opening = null; });
    opening = p;
    return p;
  }

  function connect(allowPrompt: boolean): Promise<LGTVType> {
    close();
    const key = store.tvKey(config.id);
    if (!key && !allowPrompt) return Promise.reject(new Error('not paired'));

    const LGTV = loadLgtv();
    const t = new LGTV({
      host: config.ip,
      reconnect: false,
      timeout: REQUEST_TIMEOUT_MS,
      handshakeTimeout: CONNECT_TIMEOUT_MS,
      clientKey: key,
      saveKey: (k: string, cb: (err?: Error | null) => void) => { store.setTvKey(config.id, k); cb(null); },
      ...(config.mac ? { mac: config.mac } : {}),
      macFile: join(macDir, `tv-${config.id}.mac.json`),
    });
    tv = t;

    return new Promise<LGTVType>((resolve, reject) => {
      // With a key the TV answers in a second; without one, a person has to walk to the remote.
      const timer = setTimeout(() => {
        const wasPrompting = prompting;
        cleanup();
        prompting = false;
        if (tv === t) close();
        reject(new Error(wasPrompting ? 'pairing not accepted on the TV in time' : 'TV did not answer'));
      }, key ? CONNECT_TIMEOUT_MS : PAIR_WINDOW_MS);
      const onConnect = () => { cleanup(); prompting = false; touch(); resolve(t); };
      const onPrompt = () => { prompting = true; };
      const onError = (err: Error) => {
        // A rejected key: the TV was reset or the pairing revoked. Forget it, so "Emparelhar" starts over.
        if (/denied|cancel|401|unauthor/i.test(err.message) && key) store.setTvKey(config.id, undefined);
        cleanup(); prompting = false; if (tv === t) close(); reject(err);
      };
      const cleanup = () => {
        clearTimeout(timer);
        t.removeListener('connect', onConnect);
        t.removeListener('prompt', onPrompt);
        t.removeListener('error', onError);
      };
      t.on('connect', onConnect);
      t.on('prompt', onPrompt);
      t.on('error', onError);
      // Errors after connecting (the TV switched off mid-session) must never be fatal.
      t.on('error', () => {});
      t.on('close', () => { if (tv === t) { tv = null; pointer = null; } });
    });
  }

  const ask = <T = unknown>(t: LGTVType, uri: string, payload?: Record<string, unknown>) =>
    withTimeout(t.request<T>(uri, payload ?? {}), REQUEST_TIMEOUT_MS + 1000, uri);

  async function read(): Promise<TvState> {
    const paired = !!store.tvKey(config.id);
    const canWake = !!(config.mac || tv?.mac || last.canWake);
    const base = { ...last, paired, prompting, canWake };
    if (!paired) {
      // Not paired: only say whether it's there. Opening the socket would show the prompt.
      const online = await probe(config.ip, 3001) || await probe(config.ip, 3000);
      last = { ...base, online, power: online ? 'on' : 'off', error: lastError };
      return last;
    }
    try {
      const t = await open(false);
      const power = await t.getPowerState().then(r => r.state as string, () => undefined);
      const vol = readVolume(await ask(t, 'ssap://audio/getVolume').catch(() => undefined));
      const fg = await ask<{ appId?: string }>(t, 'ssap://com.webos.applicationManager/getForegroundAppInfo')
        .catch(() => undefined);
      if (Date.now() - catalogue.at > CATALOGUE_EVERY_MS) {
        const inputs = readInputs(await ask(t, 'ssap://tv/getExternalInputList').catch(() => undefined));
        const apps = readApps(await ask(t, 'ssap://com.webos.applicationManager/listLaunchPoints').catch(() => undefined), 40);
        if (inputs.length || apps.length) catalogue = { inputs, apps, at: Date.now() };
      }
      lastError = undefined;
      last = {
        ...base, online: true, canWake: !!(config.mac || t.mac), power: readPower(power, true),
        volume: vol.volume, muted: vol.muted, appId: fg?.appId || undefined,
        inputs: catalogue.inputs, apps: catalogue.apps, error: undefined, lastSeen: Date.now(),
      };
    } catch (err) {
      // Switched off (or at the wall): the normal case most of the day, not an error worth showing.
      last = { ...base, online: false, power: 'off', prompting, error: lastError };
      if (!/did not answer|ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT|timed out|not paired/i.test((err as Error).message)) {
        console.warn(`[tv] ${config.name}:`, (err as Error).message);
      }
    }
    return last;
  }

  async function wake() {
    const macs = config.mac ? [config.mac] : [tv?.mac, ...Object.values(tv?.macs ?? {})].filter(Boolean) as string[];
    if (macs.length === 0) {
      throw new Error('no MAC address for Wake-on-LAN: add "mac" to the TV in media-devices.json');
    }
    // To the subnet's broadcast too: some routers drop 255.255.255.255.
    const subnet = config.ip.replace(/\.\d+$/, '.255');
    const LGTV = loadLgtv();
    await LGTV.wake(macs);
    await LGTV.wake(macs, { address: subnet });
  }

  async function press(t: LGTVType, name: string) {
    if (!pointer) pointer = await withTimeout(t.getSocket(POINTER_SOCKET), REQUEST_TIMEOUT_MS, 'pointer socket');
    pointer.send('button', { name });
  }

  /**
   * One tap in the app: the TV on if it isn't, the app open, then the keys.
   * Runs on its own (a cold TV takes most of a minute) so the command that
   * started it is answered at once; `doing` tells the app it's under way and
   * a failure lands in the card's error line.
   */
  async function runShortcut(sc: TvShortcut) {
    if (doing) throw new Error(`"${doing}" is still running`);
    doing = sc.name;
    lastError = undefined;
    try {
      let t: LGTVType;
      try {
        // Off is the usual case: find out in a second rather than waiting out a connection.
        if (!tv?.connected && !(await probe(config.ip, 3001) || await probe(config.ip, 3000))) throw new Error('off');
        t = await open(false);
      } catch {
        await wake();
        const until = Date.now() + WAKE_MAX_MS;
        for (;;) {
          await sleep(3000);
          try { t = await open(false); break; } catch (err) {
            if (Date.now() > until) throw new Error(`o televisor não ligou (${(err as Error).message})`);
          }
        }
        await sleep(WAKE_SETTLE_MS);
      }
      await ask(t, 'ssap://system.launcher/launch', { id: sc.appId });
      if (sc.keys.length) {
        await sleep(sc.wait * 1000);
        for (const key of sc.keys) {
          // The socket can have closed while the app was opening (idle timer, a hiccup): reopen rather than fail.
          await press(tv?.connected ? tv : await open(false), key);
          await sleep(KEY_GAP_MS);
        }
      }
      console.log(`[tv] ${config.name}: shortcut "${sc.name}" done`);
    } catch (err) {
      lastError = `Atalho "${sc.name}": ${(err as Error).message}`;
      console.warn(`[tv] ${config.name}: shortcut "${sc.name}" failed:`, (err as Error).message);
    } finally {
      doing = undefined;
    }
  }

  /**
   * A short notice over whatever is on the screen (a camera saw movement).
   * Only when the TV is already on and paired: it never wakes the TV, and a TV
   * that is off is the normal case, not an error. True when it was shown.
   */
  async function notify(message: string): Promise<boolean> {
    if (!store.tvKey(config.id)) return false;
    if (!tv?.connected && !(await probe(config.ip, 3001) || await probe(config.ip, 3000))) return false;
    try {
      await ask(await open(false), 'ssap://system.notifications/createToast', { message: message.slice(0, 60) });
      return true;
    } catch (err) {
      console.warn(`[tv] ${config.name}: notice not shown:`, (err as Error).message);
      return false;
    }
  }

  async function run(action: TvAction) {
    switch (action.kind) {
      case 'pair':
        lastError = undefined;
        // Answered straight away; the prompt waits on the TV for up to a minute.
        void open(true).catch(err => { lastError = `Emparelhamento: ${(err as Error).message}`; });
        return;
      case 'unpair':
        store.setTvKey(config.id, undefined);
        close();
        return;
      case 'shortcutSave':
        store.setShortcuts(config.id, withShortcut(store.shortcuts(config.id), action.shortcut));
        return;
      case 'shortcutDelete':
        store.setShortcuts(config.id, store.shortcuts(config.id).filter(x => x.id !== action.id));
        return;
      case 'shortcut': {
        const sc = store.shortcuts(config.id).find(x => x.id === action.id);
        if (!sc) throw new Error('unknown shortcut');
        if (doing) throw new Error(`"${doing}" is still running`);
        void runShortcut(sc);
        return;
      }
      case 'power':
        if (action.on) {
          if (tv?.connected) return;
          await wake();
          return;
        }
        await ask(await open(false), 'ssap://system/turnOff');
        close();
        return;
      default:
        break;
    }
    const t = await open(false);
    switch (action.kind) {
      case 'volume': await ask(t, 'ssap://audio/setVolume', { volume: action.level }); break;
      case 'volumeStep': await ask(t, action.up ? 'ssap://audio/volumeUp' : 'ssap://audio/volumeDown'); break;
      case 'mute': await ask(t, 'ssap://audio/setMute', { mute: action.mute }); break;
      case 'input': await ask(t, 'ssap://tv/switchInput', { inputId: action.inputId }); break;
      case 'app': await ask(t, 'ssap://system.launcher/launch', { id: action.appId }); break;
      case 'channelStep': await ask(t, action.up ? 'ssap://tv/channelUp' : 'ssap://tv/channelDown'); break;
      case 'media': await ask(t, MEDIA_URI[action.action]); break;
      case 'dashboard':
        if (!dashboardUrl) throw new Error('the dashboard address is not set (BRIDGE_LAN_URL in bridge.env)');
        // Opens the TV's own browser on the page; the TV must be on.
        await ask(t, 'ssap://system.launcher/open', { target: dashboardUrl });
        break;
      case 'button': await press(t, action.name); break;
    }
  }

  async function command(commands: MediaCommand[]) {
    const actions = parseTvCommands(commands);
    if (actions.length === 0) throw new Error('no TV command understood');
    for (const a of actions) await run(a);
  }

  const current = (): TvState => ({
    ...last, prompting, shortcuts: store.shortcuts(config.id), doing, error: lastError ?? last.error,
  });

  return { id: `tv:${config.id}`, name: config.name, read, command, notify, close, current };
}

export type Tv = ReturnType<typeof createTv>;
