// The television's dashboard (src/tv/): what it shows, built from the bridge's
// readings, Netatmo's answers and the Tesla summary, and how sparingly it asks
// the cloud. No television, no Netatmo, no Firestore. Run: pnpm --filter domotics-bridge test.
const assert = require('node:assert/strict');
const { climateOf, energyOf, lightsOf, carsOf, createTvDashboard } = require('../lib/tv/data.js');
const { TV_PAGE } = require('../lib/tv/page.js');
const { parseTvCommands, parseShortcut, withShortcut, MAX_SHORTCUTS } = require('../lib/media/lgtv-logic.js');
const { createMediaStore } = require('../lib/media/store.js');
const { hasMotion, subscriptionAddress, envelope, EVENT_ACTIONS } = require('../lib/media/onvif.js');
const { watchMotion, MIN_GAP_MS } = require('../lib/media/motion.js');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { startHttp } = require('../lib/http.js');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const thermostat = (name, cur, set, valve, online = true) => ({
  id: name, name, category: 'wk', online,
  status: [{ code: 'temp_current', value: cur }, { code: 'temp_set', value: set }, { code: 'valve_state', value: valve }],
});
const pump = { id: 'p', name: 'Bomba', category: 'znrb', online: true,
  status: [{ code: 'switch', value: true }, { code: 'temp_current', value: 45 }, { code: 'temp_top', value: 87 }, { code: 'venting_temp', value: 381 }] };

const HOME = { body: { homes: [{
  rooms: [{ id: '1', name: 'Sala de Estar' }, { id: '2', name: 'Cozinha' }],
  modules: [
    { id: 'a', name: 'Luz Sala 1', room_id: '1' }, { id: 'b', name: 'Luz Sala 2', room_id: '1' },
    { id: 'c', name: 'Luz Cozinha', room_id: '2' }, { id: 'd', name: 'Persiana Sala', room_id: '1' },
    { id: 'e', name: 'Persiana Cozinha', room_id: '2' }, { id: 'gw', name: 'Gateway' },
  ],
}] } };
const STATUS = { body: { home: { modules: [
  { id: 'a', on: true }, { id: 'b', on: false }, { id: 'c', on: true },
  { id: 'd', current_position: 100 }, { id: 'e', current_position: 0 }, { id: 'gw' }, { id: 'zz', on: true },
] } } };

test('climate: rooms, the pump and the outdoor temperature', () => {
  const c = climateOf([thermostat('Sala', 215, 240, 'open'), thermostat('Hall', 198, 240, 'close', false), pump]);
  assert.deepEqual(c.zones, [
    { name: 'Sala', current: 21.5, target: 24, heating: true, online: true },
    { name: 'Hall', current: 19.8, target: 24, heating: false, online: false },
  ]);
  assert.deepEqual(c.pump, { on: true, online: true, fault: false, hz: 45, waterOut: 38.1 });
  assert.equal(c.outdoor, 8.7);
  assert.deepEqual(climateOf([]), { zones: [], pump: undefined, outdoor: undefined });
});

test('energy: buying from the grid is positive, as a person reads it', () => {
  const e = energyOf({ online: true, pvPowerW: 2100, consumptionW: 900, gridPowerW: 300, batteryPowerW: 900, soc: 64, readAt: 1 });
  assert.deepEqual(e, { online: true, solarW: 2100, houseW: 900, gridW: -300, batteryW: 900, soc: 64 });
  assert.equal(energyOf({ online: true, gridPowerW: -1200, readAt: 1 }).gridW, 1200);
  assert.equal(energyOf(undefined), undefined);
});

test('lights: per room, the lit ones named, blinds counted, strangers kept', () => {
  const l = lightsOf(HOME, STATUS, 5);
  assert.equal(l.on, 3); assert.equal(l.lights, 4);
  assert.equal(l.blinds, 2); assert.equal(l.blindsOpen, 1);
  assert.deepEqual(l.rooms.map(r => [r.name, r.on, r.lights]), [
    ['Cozinha', ['Luz Cozinha'], 1], ['Outras', ['zz'], 1], ['Sala de Estar', ['Luz Sala 1'], 2],
  ]);
  // The gateway unreachable: Netatmo answers without modules. An empty house, not a crash.
  assert.deepEqual(lightsOf(HOME, { status: 'ok', errors: [{ code: 6 }] }, 5).rooms, []);
  assert.deepEqual(lightsOf(null, null, 5), { rooms: [], on: 0, lights: 0, blindsOpen: 0, blinds: 0, at: 5 });
});

test('cars: only what the summary carries', () => {
  assert.deepEqual(carsOf({ at: 9, cars: [{ name: 'Batman', state: 'asleep', soc: 71, rangeKm: 310, lat: 40.2, vin: '5YJ' }] }),
    [{ name: 'Batman', state: 'asleep', soc: 71, rangeKm: 310, chargeLimit: undefined, chargingState: undefined,
      chargerPowerKw: undefined, minutesToFull: undefined, readAt: undefined }]);
  assert.equal(carsOf(null), undefined);
  assert.equal(carsOf({ cars: 'x' }), undefined);
});

test('the dashboard answers at once and asks the cloud sparingly', async () => {
  let t = Date.parse('2026-12-02T20:00:00Z');
  const calls = [];
  let fail = false;
  let polls = 0;
  let watched = 0;
  const state = { devices: [thermostat('Sala', 215, 240, 'open'), pump], inverter: { online: true, pvPowerW: 0, readAt: t }, updatedAt: t };
  const tv = createTvDashboard({
    now: () => t,
    peekState: () => state,
    refreshState: async () => { polls++; state.updatedAt = t; },
    media: { watch: () => { watched++; }, state: () => ({ tvs: [], roombas: [], liveBase: null, rtc: false, updatedAt: t,
      cameras: [{ id: 'cam:entrada', name: 'Entrada', online: true, ptz: true, live: true }] }) },
    callFunction: async name => { calls.push(name); if (fail) throw new Error('legrandGetStatus: Netatmo error: 503'); return name === 'legrandGetHome' ? HOME : STATUS; },
    getDoc: async path => { calls.push(path); return { at: t, cars: [{ name: 'Batman', state: 'online', soc: 80 }] }; },
    liveBase: 'http://192.168.1.125:1984',
  });
  const settle = () => new Promise(r => setImmediate(r));

  const first = tv.data();
  assert.equal(first.lights, undefined, 'never waits on the cloud');
  assert.equal(first.climate.zones[0].current, 21.5);
  assert.deepEqual(first.cameras, [{ id: 'cam:entrada', name: 'Entrada', online: true, live: true, stream: 'cam_entrada_sd' }]);
  assert.equal(first.liveBase, 'http://192.168.1.125:1984');
  assert.equal(watched, 1, 'the cameras are read while the page is open');
  await settle(); await settle();
  assert.deepEqual(calls, ['legrandGetHome', 'domotics_tesla/_tv', 'legrandGetStatus']);
  assert.equal(polls, 0, 'fresh readings are not asked for again');

  // Fifteen seconds later, the next request: everything from memory.
  t += 15_000;
  const second = tv.data();
  await settle();
  assert.equal(second.lights.on, 3);
  assert.equal(second.cars[0].name, 'Batman');
  assert.equal(calls.length, 3);

  // A minute on: the lights again (not the layout, not the cars).
  t += 60_000;
  tv.data(); await settle(); await settle();
  assert.deepEqual(calls.slice(3), ['legrandGetStatus']);

  // Netatmo down: the last reading stays on screen, and the next try waits five minutes.
  fail = true;
  t += 61_000; tv.data(); await settle();
  t += 61_000; const down = tv.data(); await settle();
  assert.equal(calls.filter(c => c === 'legrandGetStatus').length, 3);
  assert.equal(down.lights.on, 3);
  assert.equal(down.lightsError, undefined, 'an old reading beats an error message');
  t += 5 * 60_000; tv.data(); await settle();
  assert.equal(calls.filter(c => c === 'legrandGetStatus').length, 4);
  assert.equal(calls.filter(c => c === 'domotics_tesla/_tv').length, 2, 'the cars every five minutes');

  // Readings older than two minutes were refreshed (twice over these seven minutes), by a
  // normal poll: the page never counts as a client of /state.
  assert.equal(polls, 2);
  assert.ok(tv.lightCallsToday() >= 5);
});

test('without Firestore credentials the page still shows the house', () => {
  const tv = createTvDashboard({ peekState: () => ({ devices: [], updatedAt: Date.now() }), refreshState: async () => {}, liveBase: null });
  const d = tv.data();
  assert.deepEqual(d.cameras, []);
  assert.equal(d.lights, undefined); assert.equal(d.cars, undefined); assert.equal(d.energy, undefined);
});

test('the page: plain script, nothing to press, and only the bridge and go2rtc are asked', () => {
  assert.ok(TV_PAGE.startsWith('<!DOCTYPE html>'));
  const script = TV_PAGE.slice(TV_PAGE.indexOf('<script>') + 8, TV_PAGE.indexOf('</script>'));
  // A television's browser can be years old: no ES2015+ syntax.
  assert.ok(!/\b(const|let)\s|=>|`|\bclass\s|\.\.\.|\basync\b|\bfetch\(/.test(script), 'ES5 only');
  new Function(script.replace(/document|setInterval|XMLHttpRequest/g, 'undefined'));  // parses
  assert.ok(!/<button|<a |<input|onclick/i.test(TV_PAGE), 'read-only');
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(TV_PAGE), 'no outside address is built into the page');
  assert.ok(script.includes("'/tv/data'") && script.includes('/media/snapshot?id='));
});

test('the TV opens the dashboard and nothing else', () => {
  assert.deepEqual(parseTvCommands([{ code: 'open', value: 'dashboard' }]), [{ kind: 'dashboard' }]);
  assert.deepEqual(parseTvCommands([{ code: 'open', value: 'http://evil.example/' }, { code: 'open', value: true }]), []);
});

// ── Shortcuts ───────────────────────────────────────────────────────────────
test('a shortcut is an app and a few remote keys, nothing freer', () => {
  assert.deepEqual(parseShortcut({ name: ' SIC Notícias ', appId: 'com.meo.tv', keys: ['5', 'ENTER'], wait: 6 }, 'newid123'),
    { id: 'newid123', name: 'SIC Notícias', appId: 'com.meo.tv', keys: ['5', 'ENTER'], wait: 6 });
  assert.deepEqual(parseShortcut({ id: 'abcd1234', name: 'Netflix', appId: 'netflix' }, 'x'),
    { id: 'abcd1234', name: 'Netflix', appId: 'netflix', keys: [], wait: 8 });
  assert.equal(parseShortcut({ name: 'x', appId: 'netflix', wait: 999 }, 'newid123').wait, 30);
  assert.equal(parseShortcut({ name: '<b>x</b>', appId: 'netflix' }, 'newid123').name, 'bx/b');
  assert.equal(parseShortcut({ name: '', appId: 'netflix' }, 'n'), null);
  assert.equal(parseShortcut({ name: 'x', appId: 'http://evil/' }, 'n'), null);
  assert.equal(parseShortcut({ name: 'x', appId: 'netflix', keys: ['POWER'] }, 'n'), null, 'only known keys');
  assert.equal(parseShortcut({ name: 'x', appId: 'netflix', keys: Array(13).fill('1') }, 'n'), null);
  assert.equal(parseShortcut('netflix', 'n'), null);
});

test('shortcut commands: run, save, delete', () => {
  assert.deepEqual(parseTvCommands([{ code: 'shortcut', value: 'abcd1234' }]), [{ kind: 'shortcut', id: 'abcd1234' }]);
  assert.deepEqual(parseTvCommands([{ code: 'shortcut_delete', value: 'abcd1234' }]), [{ kind: 'shortcutDelete', id: 'abcd1234' }]);
  const [save] = parseTvCommands([{ code: 'shortcut_save', value: { name: 'Disney+', appId: 'com.disney.disneyplus-prod' } }]);
  assert.equal(save.kind, 'shortcutSave');
  assert.match(save.shortcut.id, /^[a-z0-9]{8}/);
  assert.deepEqual(parseTvCommands([{ code: 'shortcut', value: '../x' }, { code: 'shortcut_save', value: { name: 'x' } }]), []);
  const a = { id: 'aaaa1111', name: 'A', appId: 'a', keys: [], wait: 8 };
  assert.deepEqual(withShortcut([a], { ...a, name: 'A2' }), [{ ...a, name: 'A2' }], 'a known id is replaced');
  assert.equal(withShortcut([a], { ...a, id: 'bbbb2222' }).length, 2);
  const full = Array.from({ length: MAX_SHORTCUTS }, (_, i) => ({ ...a, id: `id${String(i).padStart(6, '0')}` }));
  assert.throws(() => withShortcut(full, { ...a, id: 'zzzz9999' }), /at most/);
});

test('the store keeps shortcuts and the notices switch, and still reads an old file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'store-'));
  const path = join(dir, 'media-state.json');
  writeFileSync(path, JSON.stringify({ tvKeys: { sala: 'KEY' } }));   // as written before shortcuts existed
  const store = createMediaStore(path);
  assert.equal(store.tvKey('sala'), 'KEY');
  assert.deepEqual(store.shortcuts('sala'), []);
  assert.equal(store.alertsOn('entrada'), true, 'notices are on unless switched off');
  store.setShortcuts('sala', [{ id: 'aaaa1111', name: 'Netflix', appId: 'netflix', keys: [], wait: 8 }]);
  store.setAlerts('cozinha', false);
  const again = createMediaStore(path);
  assert.equal(again.tvKey('sala'), 'KEY');
  assert.equal(again.shortcuts('sala')[0].name, 'Netflix');
  assert.equal(again.alertsOn('cozinha'), false);
  assert.equal(again.alertsOn('entrada'), true);
  again.setAlerts('cozinha', true);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).alertsOff, {});
});

// ── Movement ────────────────────────────────────────────────────────────────
const note = (topic, name, value) =>
  '<wsnt:NotificationMessage><wsnt:Topic Dialect="x">' + topic + '</wsnt:Topic><wsnt:Message><tt:Message UtcTime="2026-12-03T19:00:00Z">' +
  '<tt:Source><tt:SimpleItem Name="VideoSourceConfigurationToken" Value="vsconf"/><tt:SimpleItem Name="Rule" Value="MyMotionDetectorRule"/></tt:Source>' +
  '<tt:Data><tt:SimpleItem Name="' + name + '" Value="' + value + '"/></tt:Data></tt:Message></wsnt:Message></wsnt:NotificationMessage>';
const pulled = (...notes) => '<s:Envelope><s:Body><tev:PullMessagesResponse><tev:CurrentTime>x</tev:CurrentTime>' + notes.join('') + '</tev:PullMessagesResponse></s:Body></s:Envelope>';

test('movement is a motion or person topic turning true, and nothing else', () => {
  assert.equal(hasMotion(pulled(note('tns1:RuleEngine/CellMotionDetector/Motion', 'IsMotion', 'true'))), true);
  assert.equal(hasMotion(pulled(note('tns1:RuleEngine/PeopleDetector/People', 'IsPeople', 'true'))), true);
  assert.equal(hasMotion(pulled(note('tns1:RuleEngine/CellMotionDetector/Motion', 'IsMotion', 'false'))), false, 'the end of movement');
  assert.equal(hasMotion(pulled(note('tns1:RuleEngine/TamperDetector/Tamper', 'IsTamper', 'true'))), false);
  assert.equal(hasMotion(pulled()), false, 'nothing happened');
  assert.equal(hasMotion(pulled(note('tns1:Device/x', 'a', 'true'), note('tns1:VideoSource/MotionAlarm', 'State', 'true'))), true);
});

test('the subscription address must be the camera itself', () => {
  const answer = a => '<tev:CreatePullPointSubscriptionResponse><tev:SubscriptionReference><wsa5:Address>' + a + '</wsa5:Address></tev:SubscriptionReference></tev:CreatePullPointSubscriptionResponse>';
  assert.equal(subscriptionAddress(answer('http://192.168.1.155:2020/event-0_2020'), '192.168.1.155'), 'http://192.168.1.155:2020/event-0_2020');
  assert.equal(subscriptionAddress(answer('http://203.0.113.9/steal'), '192.168.1.155'), undefined);
  assert.equal(subscriptionAddress(answer('file:///etc/passwd'), '192.168.1.155'), undefined);
  assert.equal(subscriptionAddress('<x/>', '192.168.1.155'), undefined);
  const env = envelope('<a/>', 'u', 'p', undefined, undefined, { action: EVENT_ACTIONS.pull, to: 'http://192.168.1.155:2020/event-0_2020' });
  assert.ok(env.includes('<wsa:To xmlns:wsa="http://www.w3.org/2005/08/addressing">http://192.168.1.155:2020/event-0_2020</wsa:To>'));
  assert.ok(!envelope('<a/>', 'u', 'p').includes('wsa:'), 'pan/tilt calls are unchanged');
});

test('watching a camera: one notice per burst, off when switched off, patient when the camera is away', async () => {
  let t = 1_000_000;
  const asked = [];
  const sleeps = [];
  let script = [];
  let on = true;
  let notices = 0;
  let watcher;
  const cfg = { id: 'entrada', name: 'Entrada', ip: '192.168.1.155', username: 'cam', password: 'pw' };
  const sub = '<r><tev:SubscriptionReference><a:Address>http://192.168.1.155:2020/event-1</a:Address></tev:SubscriptionReference></r>';
  const fetchStub = async (url, init) => {
    const kind = init.body.includes('CreatePullPointSubscription') ? 'create' : init.body.includes('PullMessages') ? 'pull' : 'unsubscribe';
    asked.push(`${kind} ${url}`);
    assert.ok(!init.body.includes('>pw<'), 'the password is never sent in the clear');
    if (kind === 'unsubscribe') return { ok: true, text: async () => '<ok/>' };
    const step = script.shift();
    if (!step) { watcher.stop(); throw new Error('script over'); }
    t += step.takes ?? 20_000;
    if (step.fail) throw new Error(step.fail);
    return { ok: true, text: async () => (kind === 'create' ? sub : step.xml) };
  };
  const motion = pulled(note('tns1:RuleEngine/CellMotionDetector/Motion', 'IsMotion', 'true'));
  script = [
    { takes: 100 },                       // create
    { xml: pulled() },                    // quiet
    { xml: motion },                      // movement: a notice
    { xml: motion },                      // 20 s later, still moving: no second notice
    { xml: pulled(), takes: MIN_GAP_MS }, // two minutes pass
    { xml: motion },                      // a new notice
    { fail: 'fetch failed' },             // the camera goes away
    { fail: 'fetch failed' },             // create fails: wait, doubled
  ];
  watcher = watchMotion(cfg, () => { notices++; }, () => on,
    { fetch: fetchStub, now: () => t, sleep: async ms => { sleeps.push(ms); t += ms; } });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(notices, 2);
  assert.equal(asked[0], 'create http://192.168.1.155:2020/onvif/service');
  assert.equal(asked[1], 'pull http://192.168.1.155:2020/event-1');
  assert.ok(asked.includes('unsubscribe http://192.168.1.155:2020/event-1'), 'a dropped subscription is given back');
  assert.deepEqual(sleeps.filter(ms => ms >= 15_000).slice(0, 2), [15_000, 30_000], 'the wait doubles');
  assert.match(watcher.error(), /fetch failed|script over/);
  assert.ok(watcher.lastMotion() > 1_000_000);

  // Switched off in the app: nothing is asked of the camera at all.
  asked.length = 0; on = false; let idle = 0;
  const off = watchMotion(cfg, () => { notices++; }, () => on,
    { fetch: fetchStub, now: () => t, sleep: async () => { if (++idle >= 3) off.stop(); } });
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(asked, []);
  assert.equal(notices, 2);
});

test('HTTP: /tv and /tv/data', async () => {
  const server = startHttp(0, {
    getState: () => { throw new Error('the dashboard must not count as a /state client'); },
    sendCommand: async () => {}, refresh: async () => {},
    tv: { data: () => ({ now: 1, updatedAt: 1, climate: { zones: [] }, cameras: [], liveBase: null }) },
  });
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(`${base}/tv`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.ok((await page.text()).includes('id="zones"'));
  const data = await fetch(`${base}/tv/data`);
  assert.equal((await data.json()).now, 1);
  server.close();
  const bare = startHttp(0, { getState: () => ({ devices: [], updatedAt: 0 }), sendCommand: async () => {}, refresh: async () => {} });
  await new Promise(r => bare.once('listening', r));
  assert.equal((await fetch(`http://127.0.0.1:${bare.address().port}/tv`)).status, 404);
  bare.close();
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`  ok  ${name}`); }
    catch (err) { failed++; console.error(`  FAIL ${name}\n${err.stack}`); }
  }
  if (failed) { console.error(`${failed} tv test(s) failed`); process.exit(1); }
  console.log(`tv: ${tests.length} tests passed`);
  process.exit(0);
})();
