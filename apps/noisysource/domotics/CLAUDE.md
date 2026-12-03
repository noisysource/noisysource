# App: Domotics

> **Context**: See root `../../../CLAUDE.md` for group architecture. Backend logic (the callables) lives in `../../../firebase/noisysource/functions/src/domotics/`; the Pi bridge in `../domotics-bridge/`. Everything runs in the NoisySource projects (`noisysource-prod` is the live house, `noisysource-dev` the preview) since 2026-11-16.

## Purpose
Home automation for Renato's house: lights, blinds, and climate control, plus a live dashboard. Two separate device ecosystems, both behind cloud APIs with a local bridge in front for speed:
- **Legrand** (lights, blinds) — via the **Netatmo API** (`firebase/noisysource/functions/src/domotics/legrand.ts`)
- **Tuya/SmartLife** (thermostats, heat pump) — via the **Tuya Cloud API**, EU data centre (`firebase/noisysource/functions/src/domotics/tuya.ts`)
  - The heat pump (Zantia Vancouver 13) is **dedicated to underfloor heating**. Domestic hot water (AQS) comes from a separate heat pump that is not integrated, so this pump's DHW tank reading and DHW setpoint mean nothing — mode "Heating" is correct, and a cold DHW tank is not a fault (Renato, 2026-10-19).

Plus, since 2026-11-27, the **LG TV, the Roomba and the Tapo cameras** (Aparelhos tab; on a phone under Mais), all over the LAN through the bridge (`../domotics-bridge/src/media/`, setup in `../domotics-bridge/deploy/README.md`, "Televisor, Roomba e câmaras"): LG webOS's local socket (lgtv2) and Wake-on-LAN, the Roomba's local MQTT, ONVIF pan/tilt, and video/snapshots through go2rtc, a separate service on the Pi. App side: `src/components/screens/AparelhosScreen.tsx`, `src/components/media/`, `src/lib/media.ts`, `src/data/mediaData.ts` (types mirrored from the bridge's `src/media/types.ts`; keep them in step).

There is no Shelly integration and no per-circuit (amps/watts) monitoring — despite earlier planning docs, those were never built. Energy comes from the RENAC inverter alone: the bridge reads it over local Modbus (read-only) for the live figures, and records kWh history in 15-minute slots for the **Energia** page (`src/components/energy/`, cost maths in `packages/shared/lib/energyBill.ts`, mirrored in `functions/src/domotics/energyBill.ts`). That history only exists from when a bridge with `src/energy.ts` runs on the Pi. The page's "Custos" chart (`components/energy/CostChart.tsx`, logic in `costTimeline.ts`) shows what varies with the energy bought as € bars, and adds up to the bill's total to the cent; the pump strip under it says when the pump ran, not what it used, since the inverter only measures the whole house.

## Visibility & Access
- **Not behind GCP IAP** — no IAP setup exists for this app (unlike Finances/Tasks).
- A copy of the app **served from the LAN** (a dev server on a computer in the house: `pnpm dev:domotics`, opened at `http://localhost:5173` or the computer's `192.168.x.x` address) talks straight to the local bridge (see below) and requires no sign-in.
- **That is the only way to control the heating during an internet outage, and nothing serves the app on the LAN permanently.** The hosted app (`*.web.app`, also when installed on a phone) can't call the bridge even from inside the house: it is an `https://` page and the bridge is `http://` on a private address, which browsers block. It always goes through Firestore, so with the internet down it shows the house as offline (seen 2026-11-19, when the fibre was cut: WiFi and LAN were fine, the app reached nothing). Lights and blinds need the internet in any case (Netatmo cloud). Without the app, the bridge still answers on the LAN: `curl http://192.168.1.125:8787/state`. Serving the built app from the Pi would close this gap; not built.
- Off the LAN (hosted build), the app requires **Firebase Auth (Google sign-in)** — `requiresSignIn()` in `src/lib/auth.ts` gates the UI, but the real enforcement is `firestore.rules`, since `domotics_commands`/`domotics_state` are reachable from the public internet once the relay is in play.

## Status
🔨 Working, in active use — not scaffolding. Known rough edges (2026-08-09, verify before trusting): blind open/closed state is inverted in the UI, device status has no polling so it drifts from physical switches, dimming is stubbed, blind "stop" sends a position instead of a real stop.

---

## Architecture: local bridge + cloud relay
A Raspberry Pi on the house LAN (`192.168.1.125`) runs a bridge service that talks to the devices directly and answers plain HTTP (`src/lib/bridge.ts`):
- **On the LAN**: the app calls the bridge directly (`VITE_BRIDGE_URL`) — a LAN round trip, no cloud involved, works even if the internet is down.
- **Off the LAN**: the bridge is behind NAT and unreachable, and a browser blocks `http://` calls to a private address from an `https://` page as mixed content anyway. The app falls back to a Firestore relay: the bridge publishes state to `domotics_state/tuya`, and commands are queued to `domotics_commands` for the bridge to pick up. Relayed state older than 15 minutes is treated as offline, not stale-but-valid.
- The Pi authenticates to Firestore as a **dedicated Firebase Auth user over REST** (`domotics-bridge@kidclub.pt`), never a service-account key — blocked at the org level (`constraints/iam.disableServiceAccountKeyCreation`) and deliberately not exempted, so this isn't a "TODO fix later." If the bridge needs a new Firestore path, widen that UID's grant in `firestore.rules`, don't reach for IAM.

## Stack
| Layer | Technology |
|---|---|
| Frontend | React + Vite, TypeScript, Tailwind |
| Backend | Firebase Cloud Functions (`firebase/noisysource/functions`), local bridge on the Pi |
| Database | Firestore (`(default)` database, `domotics_*` collections) |
| Realtime | Poll-based today; no WebSocket yet (root CLAUDE.md's Phase 2 WebSocket plan hasn't started) |
| Auth | Firebase Auth (Google), gated by `firestore.rules` — no IAP |
| Hosting | Firebase Hosting in the NoisySource projects: `noisysource-prod-domotics.web.app` (the house) and `noisysource-dev-domotics.web.app` |

## Firestore Collections
Prefixed `domotics_`:
- `domotics_config/netatmo`, `domotics_config/tuya` — OAuth credentials for each cloud API (sensitive — see Notes)
- `domotics_config/automation` — heating automation settings, incl. the app's "Pausar" (`pauseUntil`, ms) (owner read/write, bridge read). The plan: warm hours (`windows`; 17:00–23:00 and 06:00–08:00 at 24 °C as of 2026-11-22), by day only on spare sun; see `HANDOFF-heating-automation.md` and, for how the windows came about, `HANDOFF-comfort-experiment.md`. The live values are in this document and in `STATUS.md`, not here
- `domotics_config/guard` — **unused since 2026-11-22**: the E13 guard was removed from the bridge (Renato: the E13 problem is fixed). The document and its rule may still exist; nothing reads it
- `domotics_state/tuya` — last known device/inverter state, published by the bridge (incl. the automation's status; `guard` is `null` once the Pi runs a build without the guard)
- `domotics_config/media_devices` — the TV, Roomba and cameras with their passwords; **bridge read only**, written from the Mac by `domotics-bridge/deploy/sync-media-devices.js`
- `domotics_state/media` — their state, published by the bridge only while someone has Aparelhos open (owner and Atlas read)
- `domotics_state/snap_<camera>` — a camera's last snapshot (base64 JPEG), written when the owner asks from the hosted app; **owner only, not Atlas**
- `domotics_state/rtc_<camera>` — the bridge's answer (`{session, answer | error, at}`) to a live-video handshake from the hosted app (`src/lib/liveView.ts`; a `webrtc` command on the camera carries the offer); **owner only, not Atlas**
- `domotics_tesla/_tv` — each car's battery, range and charging, without position or VIN, written by the Tesla function on every read; the one Tesla document the **bridge** may read, for the television's dashboard (`domotics-bridge/src/tv/`, served at `http://192.168.1.125:8787/tv`, no sign-in, read-only). For the lights on that page the bridge's account may call `legrandGetHome` / `legrandGetStatus` (read-only, `requireHouseReader`)
- `domotics_commands` — command queue the bridge drains when off-LAN. Media commands use `tv:` / `roomba:` / `cam:` ids and `{watch: true, scope: 'media'}` keeps the media devices being read
- `domotics_incidents` — heat pump faults and on/off transitions (older records include switches made by the guard), written by the bridge, read by the Reports page and the heating timeline (owner read, bridge create/update, no deletes)
- `domotics_energy/{yyyy-mm-dd}` — kWh per 15-minute slot (`q00`…), written by the bridge, read by the Energia page (owner read, bridge create/update under date ids, no deletes)
- `domotics_config/tariff` — electricity prices for the Energia page (owner read/write; the bridge never reads it)
- `domotics_climate/{yyyy-mm-dd}` — room/pump temperatures per 15-minute slot (`q00`…, same slots as `domotics_energy`) and people's interventions (`x_…`), written by the bridge (`climate.ts`), for working out how the house cools and warms up, and read by the heating timeline in the automation card and the Energia page's pump strip and row (`src/data/heatingHistory.ts`, cached per day) (owner read, bridge create/update under date ids, no deletes). See `HANDOFF-comfort-experiment.md`

---

## Local Dev
```bash
pnpm dev:domotics        # runs against noisysource-dev (.env.nsdev), http://localhost:5173
pnpm dev:domotics:prod   # dev server against prod Firebase — see root CLAUDE.md, not a default debugging step
pnpm --filter domotics test   # the heating timeline and the Energia cost chart's logic, no browser or Firebase
```

## Deploy
CI does it (root `CLAUDE.md`, "Domotics deploys through the NoisySource unit only"): a PR into `staging` previews on `noisysource-dev`, and **merging it releases to `noisysource-prod`, the live house**. By hand, only if CI can't: `firebase/noisysource/README.md`, "Hosting".
The bridge on the Pi is always deployed by hand: `../domotics-bridge/deploy/README.md`.

---

## Cost notes
Both Netatmo and Tuya are metered cloud APIs — this is exactly the class of bug the root CLAUDE.md's "repeated/looping call to a metered API" warning is about. Tuya access tokens are cached in module scope (~2h TTL) specifically to avoid a token round-trip per call; don't remove that caching without replacing it with something equivalent.

---

## Notes
- `domotics_config/netatmo` (OAuth client id/secret/refresh token) was **world-readable from 2026-08-05 to 2026-08-09** — confirm it's been rotated in the Netatmo console before treating those credentials as trustworthy; check `firestore.rules` covers `domotics_config` correctly before touching it.
- The Pi is a 256MB Raspberry Pi 1 Model B Rev 2, MAC `b8:27:eb:bd:be:8c`, key-based SSH as `pi`. Five of the seven Tuya devices sit behind a WiFi repeater and share its MAC (`d6:35:38:f6:ea:21`) from the Pi's wired side; Sala and Master bedroom are on the main router's WiFi and answer with their own MACs. `deploy/pin-device-arp.sh` works around the repeater's proxy-ARP refusing some IPs, but its majority vote can elect a single device's own MAC (it did, 2026-10-16 — see STATUS.md). Since 2026-10-25 the seven Tuya devices have DHCP reservations on the MEO router (GR141IG, LAN → Leases estáticas): Sala .230, Master bedroom .231, Quarto .232, Kids Bathroom .233, Hall quartos .234, Quarto Diniz .235, heat pump .236; the inverter (static on the device, Modbus TCP) is reserved at .117. That router refuses to reserve an address that is currently leased, so a new reservation must use a free address and the device moves once. Run `deploy/sync-tuya-keys.js --write` after any change. Router 5 GHz is fixed on channel 36: on the default "Auto" it sat on DFS channel 100, and the Xiaomi repeater dropped off for ~30 min at a time. Remove the ARP workaround if devices ever move off the repeater.
- Previous energy monitoring work exists in a separate repo. The Energia page (2026-10-25) was built without it: that repo wasn't reachable from the session. Worth a look if the page needs more.

---

## Session start/end

Read `STATUS.md` (same folder) before starting work — it holds what's in progress, what's next, and anything open that needs Renato's decision. Update it before ending a session, even mid-task: current state, next concrete step, open questions, and anything risky left in flight. This is how Renato resumes cold after a context switch, so write it for someone with zero memory of this session, not as a changelog entry.

**Note (2026-09-21):** this file was substantially out of date until now — it described a from-scratch Shelly build that was never built, while the real Legrand/Tuya integration shipped without the doc being updated. If something here looks off again, check the code before planning from it, and fix the doc rather than let it drift a second time.
