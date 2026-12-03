import { readFileSync, writeFileSync } from 'node:fs';
import type { TvShortcut } from './types';

/**
 * What the bridge learns from the media devices and must keep across restarts:
 *   - the TV's client key (issued once, when someone accepts the prompt on the TV);
 *   - the TV shortcuts made in the app ("SIC Notícias", "Netflix");
 *   - which cameras have their motion alerts switched off.
 * Gitignored and 0600, next to `lib/` like the other state files: the key lets
 * anything on the LAN drive the TV.
 */
export interface MediaMemory {
  tvKeys: Record<string, string>;
  /** Per TV id. */
  shortcuts: Record<string, TvShortcut[]>;
  /** Camera ids (without `cam:`) whose motion alerts are off. Absent means on. */
  alertsOff: Record<string, true>;
}

export function createMediaStore(path: string) {
  let memory: MediaMemory = { tvKeys: {}, shortcuts: {}, alertsOff: {} };
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<MediaMemory>;
    const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as object) } : {});
    memory = {
      tvKeys: obj(raw?.tvKeys) as MediaMemory['tvKeys'],
      shortcuts: obj(raw?.shortcuts) as MediaMemory['shortcuts'],
      alertsOff: obj(raw?.alertsOff) as MediaMemory['alertsOff'],
    };
  } catch { /* first run */ }

  function save() {
    try {
      writeFileSync(path, JSON.stringify(memory, null, 2), { mode: 0o600 });
    } catch (err) {
      console.warn(`[media] could not save ${path}:`, (err as Error).message);
    }
  }

  return {
    tvKey: (id: string): string | undefined => memory.tvKeys[id],
    setTvKey(id: string, key: string | undefined) {
      if (key) memory.tvKeys[id] = key; else delete memory.tvKeys[id];
      save();
    },
    shortcuts: (tvId: string): TvShortcut[] => memory.shortcuts[tvId] ?? [],
    setShortcuts(tvId: string, list: TvShortcut[]) {
      if (list.length) memory.shortcuts[tvId] = list; else delete memory.shortcuts[tvId];
      save();
    },
    alertsOn: (camId: string): boolean => memory.alertsOff[camId] !== true,
    setAlerts(camId: string, on: boolean) {
      if (on) delete memory.alertsOff[camId]; else memory.alertsOff[camId] = true;
      save();
    },
  };
}

export type MediaStore = ReturnType<typeof createMediaStore>;
