/**
 * The television's dashboard: one page, served by the bridge at GET /tv and
 * opened in the TV's own browser (the app's "Painel" button, media/lgtv.ts).
 *
 * Written for a television, not for a phone:
 *   - no build step and no framework, and the script is plain ES5 (var,
 *     function, XMLHttpRequest): a webOS browser can be many years behind;
 *   - flexbox and viewport units only, sized for a 16:9 screen read from the
 *     sofa;
 *   - read-only. Nothing on it can be pressed, so the remote isn't needed and
 *     nothing in the house can be changed from here;
 *   - it asks the bridge every 15 seconds (GET /tv/data, data.ts) and keeps
 *     showing the last answer, marked as old, when the bridge doesn't reply.
 *
 * The cameras are go2rtc's own player in a frame, straight from the Pi (the
 * video never goes through the bridge). Without go2rtc's address they are
 * stills from the bridge, refreshed every 15 seconds.
 *
 * Mind the template literal: no backticks and no dollar-brace in the page.
 */
export const TV_PAGE = `<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Casa</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; background: #0b0d10; color: #e6e9ee; overflow: hidden;
    font-family: -apple-system, "Segoe UI", Roboto, "LG Smart UI", Arial, sans-serif; }
  body { padding: 2.2vh 2vw; display: flex; flex-direction: column; }
  .top { display: flex; align-items: baseline; margin-bottom: 1.6vh; }
  .clock { font-size: 6.4vh; font-weight: 700; letter-spacing: -0.02em; }
  .date { font-size: 2.6vh; color: #9aa3af; margin-left: 1.4vw; }
  .spacer { flex: 1; }
  .out { font-size: 3vh; color: #cbd2db; }
  .stale { font-size: 2.2vh; color: #fbbf24; margin-left: 1.6vw; }
  .main { flex: 1; display: flex; min-height: 0; }
  .left { flex: 58 1 0; display: flex; flex-direction: column; min-width: 0; margin-right: 1.4vw; }
  .right { flex: 42 1 0; display: flex; flex-direction: column; min-width: 0; }
  .card { background: #14181d; border: 1px solid #232a33; border-radius: 1.6vh; padding: 1.6vh 1.2vw; margin-bottom: 1.4vh; }
  .card:last-child { margin-bottom: 0; }
  .grow { flex: 1; min-height: 0; overflow: hidden; }
  h2 { font-size: 2vh; font-weight: 600; color: #8b95a3; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 1vh; }
  h2 span { color: #cbd2db; text-transform: none; letter-spacing: 0; margin-left: 0.8vw; font-weight: 400; }
  .row { display: flex; flex-wrap: wrap; margin: -0.5vh -0.4vw; }
  .tile { margin: 0.5vh 0.4vw; padding: 1vh 0.9vw; background: #1b2128; border-radius: 1.2vh; min-width: 8.4vw; }
  .tile .n { font-size: 1.9vh; color: #9aa3af; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* The rooms share one row, however many there are. */
  .zones { flex-wrap: nowrap; }
  .zones .tile { flex: 1 1 0; min-width: 0; }
  .zones .v { font-size: 3.8vh; white-space: nowrap; }
  .zones .s { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tile .v { font-size: 4.2vh; font-weight: 700; line-height: 1.15; }
  .tile .s { font-size: 1.8vh; color: #8b95a3; }
  .heat .v { color: #fdba74; }
  .off { opacity: 0.45; }
  .big { font-size: 3.4vh; font-weight: 700; }
  .unit { font-size: 1.8vh; color: #8b95a3; }
  .flow { flex: 1; margin: 0.5vh 0.4vw; }
  .line { font-size: 2.3vh; color: #cbd2db; margin-top: 0.8vh; }
  .line b { color: #fde68a; font-weight: 600; }
  .muted { color: #8b95a3; }
  .bad { color: #fca5a5; }
  .good { color: #86efac; }
  .bar { height: 1.1vh; background: #232a33; border-radius: 1vh; overflow: hidden; margin: 0.6vh 0; }
  .bar i { display: block; height: 100%; background: #4ade80; }
  .bar i.low { background: #f87171; }
  .car { flex: 1; margin: 0.5vh 0.4vw; padding: 1vh 0.9vw; background: #1b2128; border-radius: 1.2vh; min-width: 14vw; }
  .cam { flex: 1; min-height: 0; position: relative; background: #000; border: 1px solid #232a33; border-radius: 1.6vh;
    overflow: hidden; margin-bottom: 1.4vh; }
  .cam:last-child { margin-bottom: 0; }
  .cam iframe, .cam img { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0; object-fit: cover; }
  .cam .tag { position: absolute; left: 0.8vw; top: 1vh; font-size: 2vh; background: rgba(0,0,0,0.55); padding: 0.4vh 0.7vw;
    border-radius: 0.8vh; z-index: 2; }
  .cam .msg { position: absolute; top: 50%; left: 0; right: 0; text-align: center; font-size: 2.4vh; color: #8b95a3; margin-top: -1.2vh; }
</style>
</head>
<body>
  <div class="top">
    <div class="clock" id="clock">--:--</div>
    <div class="date" id="date"></div>
    <div class="spacer"></div>
    <div class="out" id="out"></div>
    <div class="stale" id="stale"></div>
  </div>
  <div class="main">
    <div class="left">
      <div class="card"><h2>Clima<span id="pump"></span></h2><div class="row zones" id="zones"></div></div>
      <div class="card"><h2>Energia</h2><div class="row" id="energy"></div></div>
      <div class="card grow"><h2>Luzes<span id="lightsum"></span></h2><div id="lights"></div></div>
      <div class="card" id="carscard" style="display:none"><h2>Carros<span id="carsum"></span></h2><div class="row" id="cars"></div></div>
    </div>
    <div class="right" id="cams"></div>
  </div>
<script>
(function () {
  var REFRESH_MS = 15000;
  var lastOk = 0;
  var camEls = {};

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function has(v) { return typeof v === 'number' && isFinite(v); }
  function deg(v) { return has(v) ? v.toFixed(1).replace('.', ',') + '°' : '—'; }
  function watts(v) {
    if (!has(v)) return '—';
    var a = Math.abs(v);
    return a >= 1000 ? (a / 1000).toFixed(1).replace('.', ',') + '<span class="unit"> kW</span>' : Math.round(a) + '<span class="unit"> W</span>';
  }
  function two(n) { return n < 10 ? '0' + n : '' + n; }
  function ago(ms) {
    if (!has(ms)) return '';
    var m = Math.round((new Date().getTime() - ms) / 60000);
    if (m < 2) return 'agora';
    if (m < 60) return 'há ' + m + ' min';
    var h = Math.round(m / 60);
    return h < 48 ? 'há ' + h + ' h' : 'há ' + Math.round(h / 24) + ' dias';
  }
  function duration(min) {
    if (!has(min) || min <= 0) return '';
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    return h > 0 ? h + ' h ' + two(m) : m + ' min';
  }

  var DAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  var MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function tick() {
    var d = new Date();
    $('clock').innerHTML = two(d.getHours()) + ':' + two(d.getMinutes());
    var day = DAYS[d.getDay()];
    $('date').innerHTML = day.charAt(0).toUpperCase() + day.slice(1) + ', ' + d.getDate() + ' de ' + MONTHS[d.getMonth()];
    var old = lastOk && d.getTime() - lastOk > 60000;
    $('stale').innerHTML = !lastOk ? 'A ligar à ponte…' : old ? 'Sem resposta da ponte ' + ago(lastOk) : '';
  }

  function climate(c) {
    var html = '', i, z;
    for (i = 0; i < c.zones.length; i++) {
      z = c.zones[i];
      html += '<div class="tile' + (z.heating ? ' heat' : '') + (z.online ? '' : ' off') + '">' +
        '<div class="n">' + esc(z.name) + '</div><div class="v">' + deg(z.current) + '</div>' +
        '<div class="s">' + (z.online ? 'pedido ' + deg(z.target) : 'sem ligação') + '</div></div>';
    }
    $('zones').innerHTML = html || '<div class="line muted">Sem leituras dos termóstatos.</div>';
    var p = c.pump, t = '';
    if (p) {
      if (!p.online) t = '<span class="bad">Bomba de calor sem ligação</span>';
      else if (p.fault) t = '<span class="bad">Bomba de calor com avaria</span>';
      else if (p.on) t = 'Bomba ligada' + (has(p.hz) && p.hz > 0 ? ' · ' + Math.round(p.hz) + ' Hz' : ' · em repouso') +
        (has(p.waterOut) ? ' · água ' + deg(p.waterOut) : '');
      else t = 'Bomba desligada';
    }
    $('pump').innerHTML = t;
    $('out').innerHTML = has(c.outdoor) ? 'Lá fora ' + deg(c.outdoor) : '';
  }

  function flow(label, value, sub) {
    return '<div class="tile flow"><div class="n">' + label + '</div><div class="big">' + value + '</div><div class="s">' + (sub || '&nbsp;') + '</div></div>';
  }
  function energy(e) {
    if (!e || !e.online) { $('energy').innerHTML = '<div class="line muted">Inversor sem ligação.</div>'; return; }
    var grid = !has(e.gridW) || Math.abs(e.gridW) < 25 ? 'sem trocas' : e.gridW > 0 ? 'a comprar' : 'a enviar';
    var batt = !has(e.batteryW) || Math.abs(e.batteryW) < 25 ? 'parada' : e.batteryW > 0 ? 'a carregar' : 'a dar';
    $('energy').innerHTML =
      flow('Sol', watts(e.solarW)) +
      flow('Casa', watts(e.houseW)) +
      flow('Rede', watts(e.gridW), grid) +
      flow('Bateria', has(e.soc) ? Math.round(e.soc) + '<span class="unit"> %</span>' : '—', batt + (has(e.batteryW) && Math.abs(e.batteryW) >= 25 ? ' · ' + watts(e.batteryW) : ''));
  }

  function lights(d) {
    var l = d.lights;
    if (!l) {
      $('lightsum').innerHTML = '';
      $('lights').innerHTML = '<div class="line muted">' + (d.lightsError ? 'Sem leitura das luzes (' + esc(d.lightsError) + ').' : 'A ler as luzes…') + '</div>';
      return;
    }
    $('lightsum').innerHTML = (l.on === 0 ? 'todas apagadas' : l.on + ' de ' + l.lights + ' acesas') +
      (l.blinds ? ' · persianas: ' + (l.blindsOpen === 0 ? 'todas fechadas' : l.blindsOpen + ' de ' + l.blinds + ' abertas') : '') +
      (new Date().getTime() - l.at > 300000 ? ' · lido ' + ago(l.at) : '');
    var html = '', i, r;
    for (i = 0; i < l.rooms.length; i++) {
      r = l.rooms[i];
      if (!r.on.length) continue;
      html += '<div class="line"><b>' + esc(r.name) + '</b> <span class="muted">' + esc(r.on.join(', ')) + '</span></div>';
    }
    $('lights').innerHTML = html || '<div class="line muted">Nenhuma luz acesa.</div>';
  }

  var CHARGE = { Charging: 'A carregar', Complete: 'Carga completa', Stopped: 'Carga parada', Disconnected: 'Fora da tomada', NoPower: 'Sem corrente na tomada', Starting: 'A começar a carregar' };
  function cars(d) {
    var list = d.cars;
    if (!list || !list.length) { $('carscard').style.display = 'none'; return; }
    $('carscard').style.display = '';
    var html = '', i, c, line;
    for (i = 0; i < list.length; i++) {
      c = list[i];
      line = CHARGE[c.chargingState] || '';
      if (c.chargingState === 'Charging') {
        line += (has(c.chargerPowerKw) && c.chargerPowerKw > 0 ? ' · ' + String(c.chargerPowerKw).replace('.', ',') + ' kW' : '') +
          (duration(c.minutesToFull) ? ' · faltam ' + duration(c.minutesToFull) : '');
      }
      html += '<div class="car"><div class="n" style="font-size:2.1vh;color:#cbd2db">' + esc(c.name) +
        ' <span class="muted">' + (c.state === 'asleep' ? 'a dormir' : c.state === 'offline' ? 'sem rede' : '') + '</span></div>' +
        '<div class="big">' + (has(c.soc) ? Math.round(c.soc) + '<span class="unit"> %</span>' : '—') +
        (has(c.rangeKm) ? ' <span class="unit">· ' + Math.round(c.rangeKm) + ' km</span>' : '') + '</div>' +
        '<div class="bar"><i class="' + (has(c.soc) && c.soc < 20 ? 'low' : '') + '" style="width:' + (has(c.soc) ? Math.max(0, Math.min(100, c.soc)) : 0) + '%"></i></div>' +
        '<div class="s">' + (line ? esc(line) + ' · ' : '') + 'lido ' + ago(c.readAt) + '</div></div>';
    }
    $('cars').innerHTML = html;
    $('carsum').innerHTML = '';
  }

  // A camera's frame is made once and left alone: redrawing it would restart the video every 15 seconds.
  function cameras(d) {
    var box = $('cams'), i, c, el, src, kind;
    if (!d.cameras.length && !box.firstChild) {
      box.innerHTML = '<div class="cam"><div class="msg">Sem câmaras configuradas.</div></div>';
      return;
    }
    for (i = 0; i < d.cameras.length; i++) {
      c = d.cameras[i];
      kind = !c.online ? 'off' : d.liveBase && c.live ? 'live' : 'still';
      el = camEls[c.id];
      if (!el) {
        if (!i) box.innerHTML = '';
        el = camEls[c.id] = { box: document.createElement('div'), kind: '' };
        el.box.className = 'cam';
        box.appendChild(el.box);
      }
      if (el.kind !== kind) {
        el.kind = kind;
        if (kind === 'live') {
          src = d.liveBase + '/stream.html?src=' + encodeURIComponent(c.stream) + '&mode=mse,webrtc';
          el.box.innerHTML = '<div class="tag">' + esc(c.name) + '</div><iframe src="' + esc(src) + '" allow="autoplay" scrolling="no"></iframe>';
        } else if (kind === 'still') {
          el.box.innerHTML = '<div class="tag">' + esc(c.name) + '</div><img alt="">';
        } else {
          el.box.innerHTML = '<div class="tag">' + esc(c.name) + '</div><div class="msg">A câmara não responde.</div>';
        }
      }
      if (kind === 'still') {
        el.box.getElementsByTagName('img')[0].src = '/media/snapshot?id=' + encodeURIComponent(c.id) + '&t=' + new Date().getTime();
      }
    }
  }

  function render(d) {
    climate(d.climate);
    energy(d.energy);
    lights(d);
    cars(d);
    cameras(d);
  }

  function load() {
    var x = new XMLHttpRequest();
    x.open('GET', '/tv/data', true);
    x.timeout = 10000;
    x.onload = function () {
      if (x.status !== 200) return;
      try { render(JSON.parse(x.responseText)); lastOk = new Date().getTime(); } catch (e) { /* keep what is on screen */ }
      tick();
    };
    x.send();
  }

  tick();
  load();
  setInterval(tick, 10000);
  setInterval(load, REFRESH_MS);
})();
</script>
</body>
</html>
`;
