import {
  EVENT_ACTIONS, createPullPointBody, envelope, faultReason, hasMotion, pullMessagesBody, subscriptionAddress,
  unsubscribeBody,
} from './onvif';
import type { CameraConfig } from './types';

/**
 * Watches one camera for movement, over ONVIF events on the LAN (no Tapo
 * cloud): a pull-point subscription, collected with long requests.
 *
 * Unlike the rest of media/, this runs all the time, since movement can't be
 * asked for after the fact. So it is built to be boring: one request in flight
 * per camera, the camera doing the waiting; a subscription replaced well
 * before it expires; and after any failure a wait that doubles up to ten
 * minutes, so a camera that is off, in privacy mode or without ONVIF events
 * costs one small request every ten minutes and nothing else.
 *
 * `onMotion` is called when movement starts, at most once per `MIN_GAP_MS`.
 */

const ONVIF_PORT = 2020;
/** The camera drops a subscription after this long without a renewal; a new one is made well before. */
const SUBSCRIPTION_S = 600;
const RESUBSCRIBE_MS = 8 * 60_000;
/** How long the camera holds a PullMessages open when nothing happens. */
const PULL_S = 20;
const PULL_TIMEOUT_MS = (PULL_S + 12) * 1000;
const CALL_TIMEOUT_MS = 8_000;
const BACKOFF_START_MS = 15_000;
const BACKOFF_MAX_MS = 10 * 60_000;
/** One notice per camera in this long: someone crossing a room is one event, not twenty. */
export const MIN_GAP_MS = 2 * 60_000;

export interface MotionWatcher {
  stop: () => void;
  /** Why it isn't watching right now, for the app; undefined while it is. */
  error: () => string | undefined;
  lastMotion: () => number | undefined;
}

export function watchMotion(
  config: CameraConfig,
  onMotion: () => void,
  enabled: () => boolean,
  deps: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number } = {},
): MotionWatcher {
  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  const service = `http://${config.ip}:${ONVIF_PORT}/onvif/service`;
  let stopped = false;
  let error: string | undefined;
  let lastMotion: number | undefined;
  let lastNotified = 0;

  async function soap(url: string, body: string, action: string, timeoutMs: number): Promise<string> {
    const resp = await doFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
      body: envelope(body, config.username, config.password, undefined, undefined, { action, to: url }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const xml = await resp.text();
    const fault = faultReason(xml);
    if (fault || !resp.ok) throw new Error(`ONVIF events: ${fault ?? `HTTP ${resp.status}`}`);
    return xml;
  }

  async function run() {
    let backoff = BACKOFF_START_MS;
    while (!stopped) {
      if (!enabled()) { error = undefined; await sleep(30_000); continue; }
      let address: string | undefined;
      try {
        address = subscriptionAddress(
          await soap(service, createPullPointBody(SUBSCRIPTION_S), EVENT_ACTIONS.create, CALL_TIMEOUT_MS), config.ip);
        if (!address) throw new Error('ONVIF events: the camera gave no subscription');
        const until = now() + RESUBSCRIBE_MS;
        error = undefined;
        while (!stopped && enabled() && now() < until) {
          const asked = now();
          const xml = await soap(address, pullMessagesBody(PULL_S), EVENT_ACTIONS.pull, PULL_TIMEOUT_MS);
          backoff = BACKOFF_START_MS;
          // A camera that answers at once instead of waiting must not be asked in a tight loop.
          if (now() - asked < 1000) await sleep(2000);
          if (!hasMotion(xml)) continue;
          lastMotion = now();
          if (lastMotion - lastNotified >= MIN_GAP_MS) {
            lastNotified = lastMotion;
            try { onMotion(); } catch { /* the notice is best effort */ }
          }
        }
      } catch (err) {
        const message = (err as Error).message;
        if (error !== message) console.warn(`[motion] ${config.name}: ${message} (retrying, up to every 10 min)`);
        error = message;
        await sleep(backoff);
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
      } finally {
        if (address) void soap(address, unsubscribeBody(), EVENT_ACTIONS.unsubscribe, CALL_TIMEOUT_MS).catch(() => {});
      }
    }
  }

  void run();
  return { stop: () => { stopped = true; }, error: () => error, lastMotion: () => lastMotion };
}
