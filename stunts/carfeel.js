// What the car feels, read from the game's memory: for a Logitech wheel (lgffb.js) and for a gamepad's rumble (here, below).
// The game is untouched: it is only read, once for each of its ticks (20 a second).
// Uses the page's globals: mem, view, StuntsCode (main.js), StuntsOff (hires-capture.js), stuntsFx (hires-view.js) and StuntsUI (ui.js).
'use strict';
window.StuntsFeel = (() => {
  const D = StuntsCode.DSEG << 4, S = StuntsCode.SYM;
  const PS = S.state + 0x152;                     // state.playerstate (struct CARSTATE, 208 bytes)
  const GAME_FRAME = S.state + 320;               // state.game_frame
  // CARSTATE offsets (restunts gamestate.h)
  // (issue 10: 1.1's numbers; StuntsOff, hires-capture.js, says where another version has the same fields)
  const VO = StuntsOff(StuntsCode), cs = VO.cs;
  const C_Y = cs(4), C_STEER = cs(0x20), C_SPEED = cs(0x2C), C_SLIDEYAW = cs(0x3E), C_DEMAND = cs(0x44), C_GRIPSUM = cs(0x46);
  const C_SUSP = cs(0x54), C_SURFALL = cs(0xC1), C_SURF = cs(0xC2), C_SLIDING = cs(0xC7), C_CRASH = cs(0xC9), C_SOUND = cs(0xCF);
  const SND_SKID = 2 | 4, SND_WALL = 16, SND_LANDING = 32;
  const SURF_DIRT = 2, SURF_ICE = 3, SURF_GRASS = 4;
  const OBJ_FROM = VO.gs(0x2FE), OBJ_TO = VO.gs(0x3F4);           // GAMESTATE: the knocked-down objects' lists and their count
  const IMPACT = VO.gs(332);                      // GAMESTATE: game_impactSpeed, the speed your car crashed at
  const STEER_MAX = 240;                          // the game's steering angle limit

  const r8 = o => mem[D + (o & 0xFFFF)], r16 = o => r8(o) | (r8(o + 1) << 8), s16 = v => (v << 16) >> 16, s8 = v => (v << 24) >> 24;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---- the car, read on each new game tick. on: what is told of as it happens: side(d) (a jolt to one side), wall(), land(), crash(), hit()
  function reader(on = {}) {
    const car = { frame: -1, steer: 0, center: 0, speed: 0, load: 0, sliding: false, air: false, ice: 0, rough: 0, grass: 0, wheels: 4, y: 0, skid: false, crashed: false, how: 0, susp: [0, 0, 0, 0] };
    const tell = (what, d) => { if (on[what]) on[what](d); };
    car.read = () => {   // (true: a new tick)
      const f = s16(r16(GAME_FRAME));
      if (f === car.frame) return false;
      car.frame = f;
      const sound = r8(PS + C_SOUND), crash = s8(r8(PS + C_CRASH));
      car.steer = s16(r16(PS + C_STEER)) / STEER_MAX;
      car.speed = r16(PS + C_SPEED) / 256;                 // about mph
      const demand = s16(r16(PS + C_DEMAND)), grip = s16(r16(PS + C_GRIPSUM));
      car.load = grip > 0 ? clamp(demand / grip, 0, 1.5) : 0;
      car.sliding = r8(PS + C_SLIDING) !== 0 || s16(r16(PS + C_SLIDEYAW)) !== 0;
      car.air = r8(PS + C_SURFALL) === 0;
      car.y = r16(PS + C_Y) | r16(PS + C_Y + 2) << 16;     // how high, in 64ths of the game's unit
      let ice = 0, rough = 0, grass = 0, wheels = 0;
      for (let i = 0; i < 4; i++) { const s = r8(PS + C_SURF + i); if (s) wheels++; if (s === SURF_ICE) ice++; else if (s === SURF_GRASS) { rough += 1; grass++; } else if (s === SURF_DIRT) rough += 0.6; }
      car.ice = ice / 4; car.rough = rough / 4; car.grass = grass; car.wheels = wheels;   // (wheels: how many are on the ground)
      car.skid = (sound & SND_SKID) !== 0;
      // suspension: a sudden change between the two sides kicks the rim (bumps, kerbs, landing on one side)
      const susp = [0, 1, 2, 3].map(i => s16(r16(PS + C_SUSP + i * 2)));
      const side = (susp[0] + susp[2]) - (susp[1] + susp[3]), prevSide = (car.susp[0] + car.susp[2]) - (car.susp[1] + car.susp[3]);
      if (Math.abs(side - prevSide) > 60 && !car.air) tell('side', side - prevSide);
      car.susp = susp;
      if (sound & SND_WALL) tell('wall');
      if (sound & SND_LANDING) tell('land');
      if (crash !== 0 && !car.crashed) tell('crash');
      car.crashed = crash !== 0; car.how = crash;          // (how: 1 a crash, 2 in the water, 3 over the line, 4 given up)
      // roadside objects knocked down: the game keeps them in state's 24-entry lists (field_2FE .. field_3BE) and a count
      // (field_3F4); a change there, the race going on (not a restart), is a new one hit. The game goes on changing them
      // tick after tick while the object falls: one short jolt for the first change, none until they have been still a while
      let ob = 0; for (let a = S.state + OBJ_FROM; a <= S.state + OBJ_TO; a++) ob = (ob * 31 + r8(a)) >>> 0;
      if (car.objSig != null && ob !== car.objSig && f > car.objFrame) {
        if (!(f - car.objLast < 8)) tell('hit');   // (still for 0.4 s, 8 ticks: a new hit)
        car.objLast = f;
      }
      car.objSig = ob; car.objFrame = f;
      return true;
    };
    return car;
  }

  // ---- kerbs: red and white paint over the road. A wheel is on a kerb when the HD view finds a red material under it,
  // and stays on it over the white stripes that follow; white alone (a road's line, the start line) is not a kerb.
  // A material counts by its colour in the game's own table, so a recoloured kerb still works if it stays red and white;
  // or set the list yourself: localStorage['stunts-kerb-mats'] = '[n, n]' (the materials, view.wheelMat)
  const kerbOwn = (() => { try { const v = JSON.parse(localStorage.getItem('stunts-kerb-mats') || 'null'); return Array.isArray(v) ? new Set(v) : null; } catch (e) { return null; } })();
  const matKind = new Map();   // material -> 0 other, 1 white, 2 red, 3 red and white in one (a two-colour pattern)
  function kind(m) {
    if (m < 0) return 0;
    if (kerbOwn) return kerbOwn.has(m) ? 3 : 0;
    if (matKind.has(m)) return matKind.get(m);
    let k = 0;
    try {
      const c = view.color(m), red = q => q[0] > 0.55 && q[1] < 0.5 && q[2] < 0.5 && q[0] > 1.6 * Math.max(q[1], q[2]), white = q => q[0] > 0.75 && q[1] > 0.75 && q[2] > 0.75;
      if (c.two) k = (red(c.two[0]) && white(c.two[1])) || (red(c.two[1]) && white(c.two[0])) ? 3 : 0;
      else k = red(c) ? 2 : white(c) ? 1 : 0;
    } catch (e) {}
    matKind.set(m, k); return k;
  }
  const kerbUntil = [0, 0, 0, 0];
  function kerbs(now) {   // 0..1: how much of the car is on a kerb (front wheels count double)
    const v = typeof view !== 'undefined' && view, mats = v && v.wheelMat, fresh = mats && now - v.wheelMatAt < 150;
    let on = 0;
    for (let i = 0; i < 4; i++) {
      const kd = fresh ? kind(mats[i]) : 0;
      if (kd >= 2) kerbUntil[i] = now + 250;                         // red: on a kerb
      else if (kd === 1 && kerbUntil[i] > now) kerbUntil[i] = now + 250;   // white right after red: still on it
      else if (kd === 0) kerbUntil[i] = 0;
      if (kerbUntil[i] > now) on += v.wheelFront && v.wheelFront[i] ? 2 : 1;
    }
    return Math.min(on / 3, 1);
  }

  // ---- a gamepad's rumble, small: a hard short one in a crash, a thump on landing from a jump, a light flutter with two
  // wheels or more on the grass, a kerb's buzz. Only while you drive with the pad: none in the menus, a replay, the opponent's
  // view, a pause or once the race is over. Its two motors: strong, the heavy slow one, and weak, the light quick one (the
  // triggers' own are left alone). A pad or a browser without: nothing. Its switch: Rumble, in the Effects menu (fx.js)
  const F = { reader, kerbs, can: false, kerb: false };   // (can: a pad that can do it has been used; kerb: its rumble asks the HD view what is under the wheels on the grass, hires-view.js)
  const UI = StuntsUI, car = reader(), SOFT = 300, HARD = 1900;   // (a landing: how much of the fall, in 64ths a tick, the ground takes. Under SOFT nothing is felt; HARD: a jump on to flat road, as hard as it gets short of a crash)
  let unsure = true, motor = null, until = 0, big = false, fall = 0, flown = 0, down = null, turn = false, calm = 0;
  UI.by.change(() => { unsure = true; }); addEventListener('gamepadconnected', () => { unsure = true; });   // (another pad, maybe: looked at once)
  const motorOf = () => { const gp = [...navigator.getGamepads()].find(g => g && g.connected), a = gp && gp.vibrationActuator; return a && a.playEffect && !(a.effects && !a.effects.includes('dual-rumble')) ? a : null; };
  const quiet = p => { if (p && p.catch) p.catch(() => {}); };   // (the page out of sight, the pad just gone: refused, and no matter)
  function stop() {
    F.kerb = false; fall = flown = 0; down = null; big = false; if (until <= performance.now()) return; until = 0;
    try { quiet(motor.reset ? motor.reset() : motor.playEffect('dual-rumble', { startDelay: 0, duration: 1, strongMagnitude: 0, weakMagnitude: 0 })); } catch (_) {}
  }
  function play(now, ms, strong, weak, hard) {   // (hard: a crash or a landing, not cut short by what is lighter)
    if (!hard && big && until > now || document.querySelector('dialog[open], #rsask.on')) return; motor = motorOf(); if (!motor) return;
    until = now + ms; big = !!hard; try { quiet(motor.playEffect('dual-rumble', { startDelay: 0, duration: Math.round(ms), strongMagnitude: +Math.min(strong, 1).toFixed(2), weakMagnitude: +Math.min(weak, 1).toFixed(2) })); } catch (_) {}
  }
  const live = now => UI.dev.kind === 'pad' && F.can && stuntsFx.rumble && view && view.raceView && !window.stuntsPaused && !window.stuntsFxUnder && now - (view.lastFrame || 0) < 400 && r8(S.game_replay_mode) === 0 && !r8(S.followOpponentFlag) && !(window.stuntsWheel && stuntsWheel.active);
  function tick() {
    requestAnimationFrame(tick); const now = performance.now();
    if (unsure && UI.dev.kind === 'pad' && navigator.getGamepads) { unsure = false; if (motorOf()) F.can = true; }
    if (!live(now)) { stop(); return; }
    const f0 = car.frame, y0 = car.y, air0 = car.air, how0 = car.how; if (!car.read()) return;
    const n = car.frame - f0; if (n < 0 || n > 60 || f0 < 0) { stop(); if (n < 0) calm = now + 400; return; }   // (started again, wound back, or a while not looked: what was before is another moment's. calm: Q or Y held winds back every 300 ms, driving a little in between)
    if (now < calm) return;
    const v = (car.y - y0) / n;   // (up or down since, a tick)
    if (car.how) {
      if (car.how > 2) { if (!how0) stop(); }   // (over the line, or given up: the race is over)
      else if (!how0) { const s = Math.min(r16(S.state + IMPACT) / 256 / 90, 1), k = car.how === 2 ? 0.6 : 1; stop(); play(now, 180 + 220 * s, k * (0.45 + 0.55 * s), k * (0.3 + 0.5 * s), true); }   // (into the water: softer)
      F.kerb = false; return;
    }
    // (a landing is felt a tick after the first wheel is down: how hard shows only then, and the picture is that far behind too. Two wheels first: they take only a part of it by then)
    if (down) { const s = ((Math.max(v, down.v) - down.fall) * (car.wheels < 4 ? 1.5 : 1) - SOFT) / (HARD - SOFT), t = Math.max(0, Math.min(s, 1)); if (s > 0 || down.flown > 7) play(now, 90 + 90 * t, 0.25 + 0.6 * t, 0.15 + 0.35 * t, true); down = null; }   // (a long flight that ends softly, down a ramp, is felt a little all the same)
    if (car.air) { fall = air0 ? v : 0; flown += n; F.kerb = false; return; }
    if (air0 && (fall < -SOFT || flown > 7)) down = { fall, flown, v }; fall = flown = 0;
    // (off the road, by how fast; on a kerb, which lies past the road's edge where the game itself has grass, its buzz instead. Sent anew now
    // and then while it lasts, a little longer than till the next: it runs on without a gap, and ends by itself)
    const asked = F.kerb; F.kerb = car.grass > 0; if (!asked || car.speed < 12 || !car.grass || until - now > 70) return;   // (the first tick only asks what it is)
    const kb = kerbs(now), q = Math.min(car.speed / 70, 1), g = car.grass < 2 ? 0 : (0.1 + 0.16 * q) * (car.grass < 4 ? 0.75 : 1) * (1 - kb); turn = !turn;
    if (g || kb) play(now, 190, g * (turn ? 1 : 0.45), Math.max(g * 0.5, kb * (0.12 + 0.12 * q)));
  }
  requestAnimationFrame(tick);
  addEventListener('gamepaddisconnected', stop); addEventListener('blur', stop); document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return F;
})();
