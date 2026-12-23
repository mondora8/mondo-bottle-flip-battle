// Game flow: modes, turns, aiming, CPU players, balloons, elimination and victory.
import { STEPS, START, PAD_FIRST, PAD_LAST, advice } from './tutorial.js';
import { createSim, runSim, launchState, airTime, estimateFlips, STEP, BOTTLE } from './physics.js';
import { World, PLAYER_COLORS, QUALITY } from './view.js';
import * as audio from './audio.js';
import { CHARACTERS, DEFAULT_CAST, character } from './cast.js';
import { VENUES } from './venues.js';
import { S, transition, ShotClock, MESSAGES, colourFor, TURN_SECONDS } from './turns.js';

const $ = (id) => document.getElementById(id);
const NAMES = ['Green', 'Red', 'Blue'];
const CSS = ['#22c55e', '#ef4444', '#3b82f6'];
const SKILL = { easy: 0.085, normal: 0.045, hard: 0.02 };   // CPU aiming error
const PAD_SEQ = [6, 5.4, 6.6, 5.1, 6.9, 5.7, 6.3];
const CONTROLS = {
  height:   { min: 0.5, max: 6, step: 0.1, fmt: (v) => `${Math.round(v * 10)} cm` },
  distance: { min: 3, max: 9, step: 0.1, fmt: (v) => `${Math.round(v * 10)} cm` },
  power:    { min: 0, max: 1, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
  spin:     { min: 0, max: 1, step: 0.01, fmt: (v, c) => `${Math.round(v * 100)}% · ${estimateFlips(c).toFixed(2)} flips` },
};
const defaults = () => ({ height: 3, distance: 5, power: 0.45, spin: 0.35 });
const SWAY = 0.075, SWAY_PERIOD = 1.5;

const world = new World($('scene'));
let G = null;                 // current match
let time = 0, clock = 0;      // real animation time, game time
let paused = false;
let timers = [];
let confetti = 0;
const focusPoint = world.camPos.clone();
const Quat = world.camera.quaternion.constructor;
let replayOn = true;
try { replayOn = localStorage.getItem('mondo-replay') !== 'off'; } catch { /* storage unavailable */ }
const solo = () => G.mode === 'practice' || G.mode === 'tutorial';     // one player, no balloons
const shotClock = new ShotClock();
const setState = (to) => transition(G, to);
const aiming = () => G.state === S.WAITING_FOR_TURN || G.state === S.PLAYER_TURN_ACTIVE;
const headOf = (p) => view(p).headWorld();
const after = (sec, fn) => timers.push({ t: sec, fn });

// ---------- setup ----------
const setup = [
  { name: 'Green', cpu: false }, { name: 'Red', cpu: true }, { name: 'Blue', cpu: true },
];
setup.forEach((s, i) => { s.char = DEFAULT_CAST[i]; });
let difficulty = 'normal';
let venue = 'stadium';
try {
  const saved = JSON.parse(localStorage.getItem('mondo-setup') || 'null');
  if (saved) { saved.seats.forEach((s, i) => Object.assign(setup[i], s)); difficulty = saved.difficulty; venue = saved.venue; }
} catch { /* storage unavailable */ }
setup.forEach((s, i) => { if (!character(s.char)) s.char = DEFAULT_CAST[i]; });
if (!VENUES[venue]) venue = 'stadium';

function saveSetup() {
  try { localStorage.setItem('mondo-setup', JSON.stringify({ seats: setup, difficulty, venue })); } catch { /* ignore */ }
}

function makePlayer(seat, name, cpu, char = setup[seat].char, skill = difficulty) {
  return { seat, name, cpu, char, skill, balloons: 5, controls: defaults(), tries: 0, lands: 0, last: null };
}
const seatPlayers = () => setup.map((s, i) => makePlayer(i, s.name.trim() || NAMES[i], s.cpu, s.char));

function startMatch(mode, players, extra = {}) {
  audio.stopMusic();
  confetti = 0;
  timers = [];
  paused = false;
  shotClock.stop();
  hideBubble();
  G = { mode, players, turn: 0, round: 1, state: null, sim: null, turnCount: 0, wide: 0, step: 0, ...extra };
  if (solo()) G.players = [players[0]];
  const names = [null, null, null], chars = [null, null, null];
  G.players.forEach((p) => { p.balloons = 5; p.tries = p.lands = 0; p.last = null; names[p.seat] = p.name; chars[p.seat] = p.char; });
  world.setPlayers(names, chars);
  G.players.forEach((p) => world.players[p.seat].setPad(padFor()));
  G.players.forEach((p) => { if (solo()) world.players[p.seat].setBalloons(0); });
  ['menu', 'overlay', 'targets', 'pause'].forEach((id) => $(id).classList.add('hidden'));
  $('hud').classList.remove('hidden');
  $('coach').classList.toggle('hidden', mode !== 'tutorial');
  $('replayBar').classList.add('hidden');
  renderCards();
  tutorialControls();
  if (mode === 'tutorial') Object.assign(G.players[0].controls, START);
  beginTurn();
  if (mode === 'tutorial') showStep();
}

const current = () => G.players[G.turn];
const view = (p) => world.players[p.seat];
const alive = () => G.players.filter((p) => p.balloons > 0);

/** Platform and weather for the current round. Fixed by the round number, never random. */
function padFor() {
  const r = G.round;
  if (G.mode === 'survival') {
    return {
      x: PAD_SEQ[(r - 1) % PAD_SEQ.length], z: 0,
      half: Math.max(0.9, 1.2 - 0.05 * (r - 1)),
      height: [0, 0, 0.8, -0.7, 1.2, 0.4, -0.5][(r - 1) % 7],
      sway: r >= 3 ? Math.min(0.55, 0.14 * (r - 2)) : 0,
      swaySpeed: 1.3 + Math.min(0.7, r * 0.08),
      wind: r >= 2 ? (r % 2 ? 1 : -1) * Math.min(5, r) : 0,
    };
  }
  const x = G.mode === 'tutorial' ? (G.step >= STEPS.length - 1 ? PAD_LAST : PAD_FIRST)
    : G.mode === 'practice' ? G.practiceX || 6 : PAD_SEQ[(r - 1) % PAD_SEQ.length];
  return { x, z: 0, half: 1.2, height: 0, sway: 0, swaySpeed: 0, wind: 0 };
}

// ---------- turns ----------
function beginTurn() {
  const p = current();
  if (!setState(S.WAITING_FOR_TURN)) return;
  shotClock.stop();
  hideBubble();
  G.sim = null;
  G.pad = padFor();
  G.players.forEach((q) => {
    const v = view(q);
    v.setPad(G.pad);
    v.marker.visible = v.ring.visible = q === p;
  });
  const v = view(p);
  G.players.forEach((q) => { if (q !== p) view(q).endTurn(); });
  v.beginTurn();
  G.wide = G.turnCount++ === 0 ? 2.4 : 1.1;     // establishing shot of all three players
  $('targets').classList.add('hidden');
  renderCards();
  syncSliders();
  $('panel').classList.toggle('cpu', p.cpu);
  $('launch').disabled = p.cpu;
  $('launch').textContent = p.cpu ? `${p.name} is aiming…` : 'LAUNCH';
  updateInfo();
  if (G.mode !== 'tutorial') banner(G.mode === 'practice' ? 'Practice' : turnName(p), CSS[p.seat], 1.4);
  $('turnChip').textContent = turnName(p);
  $('turnChip').style.setProperty('--c', CSS[p.seat]);
  audio.play('turn');
  if (p.cpu) planCpu();
}

function nextTurn() {
  if (!solo()) {
    let i = G.turn;
    do {
      i = (i + 1) % G.players.length;
      if (i === 0) G.round++;
    } while (G.players[i].balloons <= 0);
    G.turn = i;
  }
  beginTurn();
}

const turnName = (p) => (NAMES.includes(p.name) ? `${p.name} player's turn` : `${p.name}'s turn`).toUpperCase();

function updateInfo() {
  const p = current(), pad = G.pad;
  const bits = [`Platform ${Math.round(pad.x * 10)} cm away`, `${Math.round(pad.half * 20)} cm wide`];
  if (pad.height) bits.push(`${pad.height > 0 ? 'raised' : 'lowered'} ${Math.round(Math.abs(pad.height) * 10)} cm`);
  if (pad.sway) bits.push('moving');
  if (pad.wind) bits.push(`wind ${pad.wind > 0 ? 'behind →' : '← against'} ${Math.abs(pad.wind).toFixed(1)}`);
  if (G.mode === 'survival') bits.unshift(`Round ${G.round}`);
  $('info').textContent = bits.join(' · ');
  let last = p.last ? `Last: ${p.last}` : 'Drag the arena to set height and distance';
  if (G.mode === 'tutorial') last = p.last ? `Last: ${p.last}` : '';
  if (G.mode === 'practice') last = `${p.lands}/${p.tries} landed · streak ${G.streak || 0} · best ${G.best || 0}${p.last ? ' · ' + p.last : ''}`;
  $('last').textContent = last;
}

const steadyWrist = () => G?.mode === 'tutorial' && !!STEPS[G.step]?.steady;
const heldTilt = () => steadyWrist() ? 0 : SWAY * Math.sin((clock * Math.PI * 2) / SWAY_PERIOD);

function launch(controls, tilt) {
  if (!G || G.state !== S.PLAYER_TURN_ACTIVE || paused || !view(current()).ready) return;
  if (shotClock.running && shotClock.left() <= 0) return;       // too late
  const p = current(), v = view(p);
  if (!setState(S.BOTTLE_IN_AIR)) return;
  shotClock.stop();
  p.tries++;
  const wind = { x: G.pad.wind, z: 0 };
  G.sim = createSim({ ...controls, tilt }, G.pad, wind, clock);
  // The physics is deterministic, so the outcome is known now. Only the camera uses it.
  G.willLand = runSim({ ...controls, tilt }, G.pad, wind, clock).success;
  G.flight = 0; G.slow = 0; G.wide = 0;
  v.release();
  G.acc = 0; G.wobbled = false; G.firstTouch = null;
  G.rec = []; G.hits = []; G.steps = 0;
  world.showAim(null);
  v.marker.visible = false;
  $('launch').disabled = true;
  $('launch').textContent = 'In the air…';
  audio.play('launch');
}

function stepFlight(dt) {
  const sim = G.sim;
  G.flight += dt;
  // slow motion as a winning bottle comes down
  const b = sim.bottle;
  if (G.willLand && !G.slow && b.velocity.y < 0 && b.position.y < G.pad.height + 3.2 && sim.t > 0.3) G.slow = 1.3;
  const slow = G.slow > 0 && (G.slow -= dt) > 0;
  G.acc += Math.min(dt, 0.05) * (slow ? 0.3 : 1);
  while (G.acc >= STEP && !sim.done) {
    sim.step();
    G.acc -= STEP;
    for (const e of sim.events.splice(0)) { G.hits.push({ t: sim.t, strength: e.strength }); audio.play('land', e.strength); view(current()).bottle.impact(e.strength); }
    if (G.steps++ % 4 === 0 || sim.done) record(sim);
    if (sim.touching && G.state === S.BOTTLE_IN_AIR) setState(S.BOTTLE_LANDING);
    if (sim.touching && G.firstTouch === null) {
      const q = sim.bottle.quaternion;
      const up = q.vmult({ x: 0, y: 1, z: 0 });
      G.firstTouch = Math.round((Math.atan2(up.x, sim.upY) * 180) / Math.PI);
    }
    if (!G.wobbled && sim.onPad && sim.upY < 0.985 && sim.upY > 0.7 && sim.stoodFor > 0.08) { G.wobbled = true; audio.play('wobble'); }
  }
  if (sim.done) finishThrow(sim.result);
}

const PRAISE = { clean: 'PERFECT FLIP!', sharp: 'PERFECT SHOT!', wobble: 'NICE LANDING!', streak: 'SUPER FLIP!', other: 'EXCELLENT!' };

function praise(p) {
  const t = Math.abs(G.firstTouch ?? 90);
  if (p.streak > 1) return PRAISE.streak;
  if (G.wobbled) return PRAISE.wobble;
  return t <= 8 ? PRAISE.clean : t <= 18 ? PRAISE.sharp : PRAISE.other;
}

/** The opponent a character points at or glares at. */
function rival(p) {
  const foes = alive().filter((q) => q !== p);
  return foes.sort((a, b) => b.balloons - a.balloons)[0] || null;
}

function finishThrow(result) {
  const p = current(), v = view(p);
  if (!setState(result.success ? S.SUCCESSFUL_LANDING : S.FAILED_LANDING)) return;
  const t = G.firstTouch;
  let tip = '';
  if (!result.success && t !== null && Math.abs(t) > 12) tip = ` (first touch ${Math.abs(t)}° ${t > 0 ? 'over' : 'under'}-rotated)`;
  p.last = result.success ? 'Landed it!' : result.message.replace('!', '') + tip;
  p.streak = result.success ? (p.streak || 0) + 1 : 0;
  // first look at the bottle, then at its thrower
  G.shot = 'bottle';
  G.shotPoint = v.bottle.group.localToWorld(world.camPos.clone().set(0, 1, 0));
  const foe = rival(p);
  const points = { bottle: G.shotPoint.clone(), foe: foe && headOf(foe) };

  let next = solo() ? beginTurn : result.success ? chooseTarget : nextTurn;
  if (G.mode === 'practice') {
    G.streak = result.success ? (G.streak || 0) + 1 : 0;
    G.best = Math.max(G.best || 0, G.streak);
    if (result.success) G.practiceX = PAD_SEQ[G.streak % PAD_SEQ.length];
  }
  if (G.mode === 'tutorial') next = () => afterTutorialThrow(result);

  if (result.success) {
    p.lands++;
    audio.play('success');
    const at = v.padGroup.getWorldPosition(world.camPos.clone());
    at.y += 1.8;
    world.burst(at, [0xffe14d, 0xffffff, v.color], 26, 9, 0.4);
    after(1.2, () => {
      G.shot = 'react';
      v.react('success', points);
      G.players.forEach((q) => { if (q !== p && q.balloons > 0) view(q).human.express('surprise', 1.5); });
      world.excited = 2.8;
      bubble(p, praise(p), '', 'good', 2.6);
      audio.play('cheer');
      const head = headOf(p);
      head.y += 3;
      world.burst(head, [0xffe14d, 0xffffff, v.color], 30, 8, 0.35);
    });
    after(4.1, () => (replayOn ? startReplay(next) : next()));
  } else {
    audio.play('fail');
    after(0.9, () => {
      G.shot = 'react';
      v.react('fail', points);
      const missed = result.kind === 'over' || result.kind === 'short';
      bubble(p, missed ? 'OOPS! MISSED!' : 'BAD FLIP!', solo() ? result.message : 'Try again next turn!', 'bad', 2.8);
    });
    after(3.9, () => { G.shot = 'arena'; });
    after(4.7, next);
  }
  updateInfo();
}

// ---------- shot clock ----------
const timed = () => !solo();

/** The turn begins properly once the bottle is in the player's hand. */
function activate() {
  if (!setState(S.PLAYER_TURN_ACTIVE)) return;
  if (timed()) shotClock.start();
}

function timeout() {
  if (!G || !setState(S.TURN_TIMEOUT)) return;
  shotClock.stop();
  G.cpu = null;
  drag = null;
  const p = current(), v = view(p);
  p.tries++;
  p.streak = 0;
  p.last = 'Ran out of time';
  G.shot = 'react';
  $('launch').disabled = true;
  $('launch').textContent = 'TIME OUT';
  world.showAim(null);
  v.marker.visible = false;
  v.setDown();
  v.react('timeout', { bottle: v.bottle.group.getWorldPosition(world.camPos.clone()) });
  banner('TIME OUT!', '#ff5a6b', 1.6);
  bubble(p, 'TIME OUT!', 'The turn passes on', 'bad', 2.8);
  audio.play('timeout');
  updateInfo();
  after(3.2, nextTurn);
}

/** Ring, number and hint, kept above the current player's head. */
function drawClock() {
  const el = $('timer');
  const show = !!G && timed() && (aiming() || G.state === S.TURN_TIMEOUT);
  el.classList.toggle('hidden', !show);
  $('turnChip').classList.toggle('hidden', !G || solo() || G.state === S.MATCH_COMPLETE);
  $('pauseClock').textContent = shotClock.running ? `The turn clock is still running: ${Math.ceil(shotClock.left())}` : '';
  if (!show) return;
  const left = G.state === S.TURN_TIMEOUT ? 0 : shotClock.left();
  const n = Math.ceil(left);
  if (shotClock.running && n !== shotClock.last) {
    shotClock.last = n;
    if (n >= 1 && n <= 3) audio.play('tick', n);
  }
  el.style.setProperty('--c', colourFor(n));
  el.classList.toggle('urgent', n <= 3);
  $('timerNum').textContent = n;
  $('timerMsg').textContent = G.state === S.WAITING_FOR_TURN ? 'Picking up…' : MESSAGES[n];
  $('timerArc').style.strokeDashoffset = 100 * (1 - left / TURN_SECONDS);
  if (G.state !== S.TURN_TIMEOUT) float(el, current(), 2.4);
}

// ---------- floating messages ----------
let bubbleFor = null, bubbleTime = 0;
function bubble(player, text, sub, kind, sec) {
  const b = $('bubble');
  b.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  b.style.setProperty('--c', CSS[player.seat]);
  b.className = '';
  void b.offsetWidth;
  b.className = `show ${kind}`;
  bubbleFor = player;
  bubbleTime = sec;
}
function hideBubble() { bubbleTime = 0; bubbleFor = null; $('bubble').className = ''; }

/** Place a HUD element above a character, kept on screen and clear of the cards and controls. */
function float(el, player, lift) {
  const head = headOf(player);
  head.y += lift;
  const at = world.toScreen(head);
  const w = el.offsetWidth / 2, panel = $('panel');
  const floor = panel.classList.contains('away') || panel.offsetWidth <= innerWidth * 0.5 ? innerHeight : innerHeight - panel.offsetHeight;
  const top = $('turnChip').classList.contains('hidden') ? $('top').offsetHeight + 8 : $('turnChip').getBoundingClientRect().bottom + 4;
  let x = at.front ? at.x : innerWidth / 2;
  // no room above the head on a small screen: sit beside it instead
  const beside = at.y - el.offsetHeight < top && (el.id === 'timer' || innerHeight < 520);
  if (beside) x += (x < innerWidth / 2 ? 1 : -1) * (w + (el.id === 'timer' ? 6 : 40));
  el.style.left = `${Math.max(w + 6, Math.min(innerWidth - w - 6, x))}px`;
  el.style.top = `${Math.max(top, Math.min(floor - el.offsetHeight - 8, at.y - el.offsetHeight))}px`;
}

// ---------- instant replay ----------
function record(sim) {
  const b = sim.bottle, w = sim.water;
  G.rec.push({
    t: sim.t, p: { x: b.position.x, y: b.position.y, z: b.position.z },
    q: new Quat(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w),
    water: { spread: w.spread, qx: w.qx, qz: w.qz }, padZ: sim.padBody.position.z,
  });
}

/** Plays the recorded throw again, slowly, from the far side of the platform. */
function startReplay(then) {
  const touch = G.hits[0]?.t ?? G.rec.at(-1).t;
  G.replay = {
    then, t: 0, i: 0, hit: 0, touch, end: Math.min(G.rec.at(-1).t, touch + 1.1), cut: true,
    sim: { bottle: { position: {}, quaternion: new Quat() }, water: {}, padBody: { position: { z: 0 } } },
  };
  sampleReplay();
  setState(S.INSTANT_REPLAY);
  hideBubble();
  $('replayBar').classList.remove('hidden');
  $('coach').classList.add('hidden');
  $('banner').classList.remove('show');
}

function sampleReplay() {
  const r = G.replay, rec = G.rec;
  while (r.i < rec.length - 2 && rec[r.i + 1].t <= r.t) r.i++;
  const a = rec[r.i], b = rec[Math.min(r.i + 1, rec.length - 1)];
  const k = Math.max(0, Math.min(1, (r.t - a.t) / (b.t - a.t || 1)));
  const { bottle, water, padBody } = r.sim;
  for (const axis of ['x', 'y', 'z']) bottle.position[axis] = a.p[axis] + (b.p[axis] - a.p[axis]) * k;
  bottle.quaternion.copy(a.q).slerp(b.q, k);
  Object.assign(water, a.water);
  padBody.position.z = a.padZ;
}

function stepReplay(dt) {
  const r = G.replay;
  r.t += dt * (r.t < r.touch - 0.3 ? 0.55 : r.t < r.touch + 0.45 ? 0.25 : 0.7);
  while (r.hit < G.hits.length && G.hits[r.hit].t <= r.t) {
    const h = G.hits[r.hit++];
    audio.play('land', h.strength); view(current()).bottle.impact(h.strength);
  }
  sampleReplay();
  if (r.t >= r.end) endReplay();
}

function endReplay() {
  if (!G || G.state !== S.INSTANT_REPLAY || paused) return;
  const { then } = G.replay;
  $('replayBar').classList.add('hidden');
  $('coach').classList.toggle('hidden', G.mode !== 'tutorial');
  then();
}

// ---------- tutorial ----------
function showStep() {
  const s = STEPS[G.step];
  if (s.force) { Object.assign(current().controls, s.force); syncSliders(); }
  G.advancing = false;
  G.misses = 0;
  coach(s.text);
  tutorialControls();
}

function coach(text) {
  $('coachStep').textContent = `Step ${G.step + 1} of ${STEPS.length} · ${STEPS[G.step].title}`;
  $('coachText').textContent = text;
  $('coachNext').classList.toggle('hidden', !(STEPS[G.step].skippable && G.misses >= 3));
}

const reached = (s) => !s.set || Math.abs(current().controls[s.set] - s.to) <= s.within + 1e-9;

/** Highlight the control in play, lock the others, and move on once a value is set. */
function tutorialControls() {
  const tut = G && G.mode === 'tutorial';
  const s = tut ? STEPS[G.step] : null;
  for (const key of Object.keys(CONTROLS)) {
    const row = $(key).closest('.ctl');
    row.classList.toggle('locked', tut && !s.free && s.set !== key);
    row.classList.toggle('spot', tut && s.set === key && !reached(s));
  }
  if (!tut || !aiming()) $('launch').classList.remove('spot');
  if (!tut || !aiming()) return;
  const canThrow = s.throws && reached(s) && view(current()).ready;
  $('launch').disabled = !canThrow;
  $('launch').textContent = !s.throws ? 'Follow the tip' : !view(current()).ready ? 'Picking up…' : reached(s) ? 'LAUNCH' : 'Follow the tip';
  $('launch').classList.toggle('spot', canThrow);
  if (s.set && !s.throws && reached(s) && !G.advancing) {
    G.advancing = true;
    current().controls[s.set] = s.to;       // snap to the tested value
    syncSliders();
    audio.play('turn');
    $('coachText').textContent = '✓ Got it!';
    after(0.9, () => nextStep());
  }
}

function nextStep() {
  G.step++;
  if (G.step >= STEPS.length) return finishTutorial();
  // the last step has its own platform, so set the turn up again
  if (G.step === STEPS.length - 1) beginTurn();
  showStep();
}

function afterTutorialThrow(result) {
  const s = STEPS[G.step];
  if (s.need === 'any' || result.success) { G.step++; if (G.step >= STEPS.length) return finishTutorial(); beginTurn(); showStep(); return; }
  G.misses++;
  beginTurn();
  if (s.force) { Object.assign(current().controls, s.force); syncSliders(); }
  coach(advice(result, G.firstTouch));
}

function finishTutorial() {
  try { localStorage.setItem('mondo-tutorial', 'done'); } catch { /* ignore */ }
  document.querySelector('[data-mode="tutorial"]').classList.remove('start');
  setState(S.TUTORIAL_COMPLETE);
  $('coach').classList.add('hidden');
  overlay('🎓 TUTORIAL COMPLETE', `<p>Height and distance put the bottle on the platform. Power and rotation make it arrive upright. Your wrist is the last check.</p>
    <p class="small">In a match, every landing bursts one of an opponent's balloons.</p>`,
  [['Practise more', () => startMatch('practice', [makePlayer(0, setup[0].name, false)])], ['Main menu', toMenu]]);
}

function startTutorial() {
  startMatch('tutorial', [makePlayer(0, setup[0].name, false)]);
}

// ---------- balloon attack ----------
function chooseTarget() {
  const p = current();
  const foes = alive().filter((q) => q !== p);
  if (!setState(S.SELECTING_TARGET)) return;
  hideBubble();
  if (p.cpu) {
    const most = Math.max(...foes.map((q) => q.balloons));
    const top = foes.filter((q) => q.balloons === most);
    const pick = top[Math.floor(Math.random() * top.length)];
    after(0.9, () => attack(pick));
    return;
  }
  const box = $('targetButtons');
  box.innerHTML = '';
  foes.forEach((q) => {
    const b = document.createElement('button');
    b.style.background = CSS[q.seat];
    b.textContent = `Pop ${q.name} (${q.balloons})`;
    b.onclick = () => attack(q);
    box.appendChild(b);
  });
  $('targetTitle').textContent = `${p.name}, choose whose balloon to burst`;
  $('targets').classList.remove('hidden');
}

function attack(target) {
  if (!G || !setState(S.BALLOON_POPPING)) return;
  const attacker = current();
  G.target = target;
  G.shot = 'pop';
  $('targets').classList.add('hidden');
  after(0.8, () => {
    target.balloons--;
    const left = target.balloons, v = view(target);
    const points = { balloon: v.balloonWorld(left), foe: headOf(attacker) };
    world.popBalloon(v, left, () => {
      audio.play('pop');
      renderCards(target);
      if (left === 0) return eliminate(target, points);
      v.react(left >= 4 ? 'hit4' : left >= 2 ? 'hit2' : 'hit1', points);
      banner(left === 1 ? `${target.name}: LAST CHANCE!` : `${target.name} has ${left} balloons left`, CSS[target.seat], 1.3);
      after(0.7, () => { G.shot = 'react'; });
      after(3.7, nextTurn);
    });
  });
}

function eliminate(target, points) {
  if (!setState(S.PLAYER_ELIMINATED)) return;
  const v = view(target);
  banner('PLAYER ELIMINATED!', CSS[target.seat], 3, `${target.name} is out`);
  audio.play('eliminate');
  v.eliminate(points);
  world.excited = 3;
  after(0.6, () => { G.shot = 'react'; });
  after(5.6, () => { G.shot = 'out'; });
  after(7.6, () => (alive().length === 1 ? victory(alive()[0]) : nextTurn()));
}

function victory(w) {
  if (!setState(S.MATCH_COMPLETE)) return;
  G.winner = w;
  world.showAim(null);
  G.players.forEach((q) => { view(q).marker.visible = view(q).ring.visible = false; });
  audio.victoryMusic();
  view(w).react('win');
  G.players.forEach((q) => { if (q !== w) view(q).react('cheerOn', { foe: headOf(w) }); });
  world.excited = 12;
  confetti = 14;
  if (G.onWin) { banner(`${w.name} wins the heat!`, CSS[w.seat], 3); after(3.5, () => G.onWin(w)); return; }
  after(1.6, () => {
    const champion = G.mode === 'tournament';
    overlay(champion ? '🏆 TOURNAMENT CHAMPION' : G.mode === 'survival' ? '🏆 SURVIVOR' : '🏆 VICTORY',
      `<p class="winner" style="color:${CSS[w.seat]}">${esc(w.name)} wins!</p>
       <p>${w.balloons} balloon${w.balloons > 1 ? 's' : ''} left · ${w.lands}/${w.tries} flips landed${G.mode === 'survival' ? ` · reached round ${G.round}` : ''}</p>`,
      [['Play again', () => (champion ? startTournament() : startMatch(G.mode, seatPlayers()))], ['Main menu', toMenu]]);
  });
}

// ---------- tournament ----------
const RIVALS = [['Ziggy', 'Pop', 'Nova'], ['Bolt', 'Kiwi', 'Luma']];

function startTournament() {
  audio.stopMusic();
  const you = seatPlayers();
  const names = you.map((p) => p.name);
  overlay('TOURNAMENT', `<p>Three heats of three players. Each heat winner goes to the final.</p>
    <p><b>Heat 1:</b> ${names.map(esc).join(', ')}<br><b>Heat 2:</b> ${RIVALS[0].join(', ')}<br><b>Heat 3:</b> ${RIVALS[1].join(', ')}</p>
    <p class="small">You play Heat 1. The CPU heats are thrown with the same physics, off screen.</p>`,
  [['Play Heat 1', () => startMatch('tournament', you, {
    onWin: async (winner) => {
      overlay('HEAT 1 COMPLETE', `<p class="winner" style="color:${CSS[winner.seat]}">${esc(winner.name)} goes to the final</p><p id="simNote">Playing the other heats…</p>`, []);
      const match = G;
      const w2 = await simulateHeat(RIVALS[0], match);
      const w3 = w2 && await simulateHeat(RIVALS[1], match);
      if (!w3 || G !== match) return;
      const others = setup.map((s) => s.char).filter((c) => c !== winner.char);
      const finalists = [winner, { name: w2, cpu: true, char: others[0] || winner.char }, { name: w3, cpu: true, char: others[1] || winner.char }]
        .map((f, i) => makePlayer(i, f.name, f.cpu, f.char));
      overlay('THE FINAL', `<p>${finalists.map((f) => `<b style="color:${CSS[f.seat]}">${esc(f.name)}</b>`).join(' vs ')}</p><p class="small">Everyone starts again with 5 balloons.</p>`,
        [['Start the final', () => startMatch('tournament', finalists)], ['Main menu', toMenu]]);
    },
  })], ['Main menu', toMenu]]);
}

async function simulateHeat(names, match) {
  const balloons = [5, 5, 5];
  const pause = () => new Promise((r) => setTimeout(r, 0));
  let turn = 0, round = 1;
  while (balloons.filter((b) => b > 0).length > 1) {
    if (balloons[turn] > 0) {
      const pad = { x: PAD_SEQ[(round - 1) % PAD_SEQ.length], z: 0, half: 1.2, height: 0, sway: 0, swaySpeed: 0, wind: 0 };
      const sol = await solveAsync(pad, 0);
      if (G !== match) return null;
      const shot = withError(sol, difficulty);
      if (runSim(shot, pad).success) {
        const foes = [0, 1, 2].filter((i) => i !== turn && balloons[i] > 0).sort((a, b) => balloons[b] - balloons[a]);
        balloons[foes[0]]--;
      }
      await pause();
    }
    turn = (turn + 1) % 3;
    if (!turn) round++;
    if (round > 80) break;
  }
  return names[balloons.indexOf(Math.max(...balloons))];
}

// ---------- CPU ----------
const solutions = new Map();

/** Search for controls that land. Works in slices so the page stays responsive. */
function* solver(pad, startTime) {
  const key = [pad.x, pad.half, pad.height, pad.wind].join();
  if (!pad.sway && solutions.has(key)) return solutions.get(key);
  const cands = [];
  for (const power of [0.4, 0.45, 0.5, 0.55, 0.6]) {
    for (let spin = 0.34; spin <= 0.8; spin += 0.02) {
      for (const dd of [0, -0.4, 0.4]) {
        const drift = -0.5 * pad.wind * 0.45;
        cands.push({ height: Math.max(0.5, Math.min(6, 3 + pad.height)), distance: Math.max(3, Math.min(9, pad.x + dd + drift)), power, spin, tilt: 0, order: Math.abs(dd) + Math.random() });
      }
    }
  }
  cands.sort((a, b) => a.order - b.order);
  const wind = { x: pad.wind, z: 0 };
  let fallback = null;
  for (const c of cands) {
    const r = runSim(c, pad, wind, startTime);
    yield;
    if (!r.success) continue;
    fallback = fallback || c;
    let near = 0;
    for (const ds of [-0.015, 0.015]) { if (runSim({ ...c, spin: c.spin + ds }, pad, wind, startTime).success) near++; yield; }
    if (near) { fallback = c; break; }
  }
  const out = fallback || cands[0];
  if (!pad.sway && fallback) solutions.set(key, out);
  return out;
}

function solveAsync(pad, startTime) {
  const gen = solver(pad, startTime);
  return new Promise((resolve) => {
    (function slice() {
      const t0 = performance.now();
      let r;
      do { r = gen.next(); } while (!r.done && performance.now() - t0 < 12);
      r.done ? resolve(r.value) : setTimeout(slice, 0);
    })();
  });
}

function withError(sol, skill) {
  const e = SKILL[skill];
  const n = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.6;
  const clamp = (v, k) => Math.max(CONTROLS[k].min, Math.min(CONTROLS[k].max, v));
  return { ...sol, spin: clamp(sol.spin + n() * e, 'spin'), power: clamp(sol.power + n() * e * 0.6, 'power'), distance: clamp(sol.distance + n() * e * 5, 'distance') };
}

function planCpu() {
  const match = G, p = current();
  // For moving platforms the CPU times its release for a known moment.
  const releaseAt = clock + 3.2;
  G.cpu = { gen: solver(G.pad, releaseAt), releaseAt, shot: null, match, p };
}

function runCpu(dt) {
  const c = G.cpu;
  if (!c || !aiming()) return;
  const rushed = shotClock.running && shotClock.left() < 2.5;      // never let a CPU time out
  if (!c.shot && rushed) c.shot = withError({ height: 3, distance: G.pad.x, power: 0.5, spin: 0.62 }, c.p.skill);
  if (!c.shot) {
    const t0 = performance.now();
    let r;
    do { r = c.gen.next(); } while (!r.done && performance.now() - t0 < 9);
    if (r.done) {
      c.shot = withError(r.value, c.p.skill);
      if (clock > c.releaseAt - 1) c.releaseAt = clock + 1.2;
    }
    return;
  }
  // Move the visible controls towards the chosen shot.
  const k = 1 - Math.exp(-dt * 4);
  for (const key of Object.keys(CONTROLS)) c.p.controls[key] += (c.shot[key] - c.p.controls[key]) * k;
  syncSliders();
  if ((clock >= c.releaseAt || rushed) && G.state === S.PLAYER_TURN_ACTIVE && view(c.p).ready) {
    Object.assign(c.p.controls, c.shot);
    syncSliders();
    G.cpu = null;
    launch(c.shot, (Math.random() - 0.5) * SWAY * SKILL[c.p.skill] * 14);
  }
}

// ---------- UI ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderCards(hit) {
  $('cards').innerHTML = G.players.map((p) => `
    <div class="card ${p === current() ? 'active' : ''} ${p.balloons <= 0 && G.mode !== 'practice' ? 'out' : ''} ${p === hit ? 'hit' : ''}" style="--c:${CSS[p.seat]}">
      <div class="who">${p === current() ? '▶ ' : ''}${esc(p.name)}${p.cpu ? ' <small>CPU</small>' : ''}</div>
      <div class="bal">${G.mode === 'practice' ? 'practice' : p.balloons <= 0 ? 'ELIMINATED' : [0, 1, 2, 3, 4].map((i) => `<i class="${i < p.balloons ? '' : p === hit && i === p.balloons ? 'gone lost' : 'gone'}"></i>`).join('') + `<b>${p.balloons}</b>`}</div>
    </div>`).join('');
}

let bannerTimer = 0;
function banner(text, color, sec, sub = '') {
  const b = $('banner');
  b.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  b.style.color = color;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  bannerTimer = sec;
}

function overlay(title, html, buttons) {
  $('ovTitle').textContent = title;
  $('ovBody').innerHTML = html;
  const box = $('ovButtons');
  box.innerHTML = '';
  buttons.forEach(([label, fn]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { audio.play('click'); $('overlay').classList.add('hidden'); fn(); };
    box.appendChild(b);
  });
  $('overlay').classList.remove('hidden');
  $('banner').classList.remove('show');
}

function syncSliders() {
  const c = current().controls;
  for (const [key, def] of Object.entries(CONTROLS)) {
    $(key).value = c[key];
    $(key + 'Out').textContent = def.fmt(c[key], c);
  }
  $('powerFill').style.width = `${c.power * 100}%`;
  const flips = estimateFlips(c);
  $('dial').style.transform = `rotate(${flips * 360}deg)`;
}

function setControl(key, value) {
  if (!G || !aiming() || current().cpu || paused) return;
  if (G.mode === 'tutorial') { const s = STEPS[G.step]; if (G.advancing || (!s.free && s.set !== key)) return; }
  const d = CONTROLS[key];
  current().controls[key] = Math.round(Math.max(d.min, Math.min(d.max, value)) / d.step) * d.step;
  syncSliders();
}
const nudge = (key, dir) => setControl(key, current().controls[key] + dir * CONTROLS[key].step);

for (const [key, d] of Object.entries(CONTROLS)) {
  const input = $(key);
  Object.assign(input, { min: d.min, max: d.max, step: d.step });
  input.addEventListener('input', () => setControl(key, +input.value));
}
// press and hold the − / + buttons
document.querySelectorAll('[data-key]').forEach((btn) => {
  let delay, rep;
  const stop = () => { clearTimeout(delay); clearInterval(rep); };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!G) return;
    const go = () => G && nudge(btn.dataset.key, +btn.dataset.dir);
    go(); stop();
    delay = setTimeout(() => { rep = setInterval(go, 60); }, 350);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
  btn.addEventListener('click', (e) => { if (e.detail === 0 && G) nudge(btn.dataset.key, +btn.dataset.dir); });
});

// drag / swipe on the arena: vertical = height, horizontal = distance
let drag = null;
$('scene').addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (!G || !aiming() || current().cpu || paused) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, h: current().controls.height, d: current().controls.distance };
  try { $('scene').setPointerCapture(e.pointerId); } catch { /* ignore */ }
});
$('scene').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  setControl('height', drag.h + (drag.y - e.clientY) / 55);
  setControl('distance', drag.d + (e.clientX - drag.x) / 70);
});
['pointerup', 'pointercancel'].forEach((ev) => $('scene').addEventListener(ev, () => { drag = null; }));

function humanLaunch() {
  audio.unlock();
  if (G?.mode === 'tutorial' && !(STEPS[G.step].throws && reached(STEPS[G.step]))) return;
  if (G && G.state === S.PLAYER_TURN_ACTIVE && !current().cpu && !paused) launch(current().controls, heldTilt());
}
$('launch').addEventListener('click', humanLaunch);

const KEYS = { ArrowUp: ['height', 1], ArrowDown: ['height', -1], ArrowRight: ['distance', 1], ArrowLeft: ['distance', -1], KeyW: ['power', 1], KeyS: ['power', -1], KeyD: ['spin', 1], KeyA: ['spin', -1] };
addEventListener('keydown', (e) => {
  if (!G || e.target.tagName === 'INPUT' && e.target.type === 'text') return;
  if (e.code === 'KeyP' || e.code === 'Escape') { setPaused(!paused); return; }
  if (paused) return;
  if (G.state === S.INSTANT_REPLAY && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); if (!e.repeat) endReplay(); return; }
  if (KEYS[e.code]) { e.preventDefault(); nudge(...KEYS[e.code]); }
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) humanLaunch(); }
});

function setPaused(p) {
  if (!G || !$('menu').classList.contains('hidden') || !$('overlay').classList.contains('hidden')) return;
  paused = p;
  $('pause').classList.toggle('hidden', !p);
  audio.pauseAudio(p);
}
function restart() {
  if (!G) return;
  paused = false;
  audio.pauseAudio(false);
  if (G.mode === 'tournament') { toMenu(); $('menu').classList.add('hidden'); startTournament(); return; }
  G.best = 0;
  $('pause').classList.add('hidden');
  if (G.mode === 'tutorial') startTutorial();
  else if (G.mode === 'practice') startMatch('practice', [makePlayer(0, setup[0].name, false)]);
  else startMatch(G.mode, seatPlayers());
}
/** The chosen characters, standing in the chosen venue behind the menu. */
function showLineUp() {
  world.setPlayers(setup.map((s) => s.name), setup.map((s) => s.char));
  world.players.forEach((v) => v.setPad({ x: 6, half: 1.2, height: 0 }));
}
function toMenu() {
  audio.stopMusic();
  audio.pauseAudio(false);
  G = null; paused = false; timers = [];
  shotClock.stop();
  hideBubble();
  ['timer', 'turnChip'].forEach((id) => $(id).classList.add('hidden'));
  ['hud', 'pause', 'targets', 'overlay', 'coach', 'replayBar'].forEach((id) => $(id).classList.add('hidden'));
  $('banner').classList.remove('show');
  $('menu').classList.remove('hidden');
  world.showAim(null);
  confetti = 0;
  showLineUp();
}

$('pauseBtn').onclick = () => setPaused(!paused);
$('restartBtn').onclick = restart;
$('resumeBtn').onclick = () => setPaused(false);
$('restartBtn2').onclick = restart;
$('menuBtn').onclick = toMenu;
$('muteBtn').onclick = () => {
  audio.unlock();
  audio.setMuted(!audio.isMuted());
  $('muteBtn').textContent = audio.isMuted() ? '🔇' : '🔊';
};
document.addEventListener('visibilitychange', () => { if (document.hidden && G) setPaused(true); });

// menu
// character select: one card per seat, arrows to step through the cast
let loads = 0;
const modeButtons = () => document.querySelectorAll('[data-mode]');
async function useCharacter(i, id) {
  setup[i].char = id;
  paintSeat(i);
  saveSetup();
  const card = $(`seat${i}`);
  card.classList.add('loading');
  loads++;
  modeButtons().forEach((b) => { b.disabled = true; });
  try {
    await world.need(id);
  } catch (e) {
    console.error(e);
    setup[i].char = DEFAULT_CAST[i];          // loaded at start, so always there
    paintSeat(i);
  }
  card.classList.remove('loading');
  if (--loads) return;
  modeButtons().forEach((b) => { b.disabled = false; });
  if (!G) showLineUp();
}
function paintSeat(i) {
  const c = character(setup[i].char), img = $(`face${i}`);
  img.src = `./assets/${c.id}_face.jpg`;
  img.alt = c.name;
  $(`who${i}`).textContent = c.name;
}
setup.forEach((s, i) => {
  const step = (dir) => {
    const at = CHARACTERS.findIndex((c) => c.id === setup[i].char);
    audio.unlock(); audio.play('click');
    useCharacter(i, CHARACTERS[(at + dir + CHARACTERS.length) % CHARACTERS.length].id);
  };
  $(`prev${i}`).onclick = () => step(-1);
  $(`next${i}`).onclick = () => step(1);
  $(`face${i}`).onclick = () => step(1);
  paintSeat(i);
  const name = $(`name${i}`), kind = $(`kind${i}`);
  name.value = s.name;
  const paint = () => { kind.textContent = s.cpu ? '🤖 CPU' : '🙂 Human'; };
  paint();
  name.oninput = () => { s.name = name.value || NAMES[i]; saveSetup(); };
  name.onchange = () => { if (!G) toMenu(); };
  kind.onclick = () => { s.cpu = !s.cpu; paint(); saveSetup(); };
});
// venue select
function paintVenues() {
  document.querySelectorAll('#venues button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.venue === venue));
}
for (const [id, v] of Object.entries(VENUES)) {
  const b = document.createElement('button');
  b.dataset.venue = id;
  b.innerHTML = `<img src="./assets/venue_${id}.jpg" alt=""><span>${v.label}</span>`;
  b.onclick = () => {
    audio.unlock(); audio.play('click');
    venue = id;
    world.setVenue(id);
    paintVenues();
    saveSetup();
  };
  $('venues').appendChild(b);
}
paintVenues();
$('difficulty').value = difficulty;
$('difficulty').onchange = () => { difficulty = $('difficulty').value; saveSetup(); };
document.querySelectorAll('[data-mode]').forEach((b) => {
  b.onclick = () => {
    audio.unlock(); audio.play('click');
    const mode = b.dataset.mode;
    $('menu').classList.add('hidden');
    if (mode === 'tournament') startTournament();
    else if (mode === 'tutorial') startTutorial();
    else if (mode === 'practice') startMatch(mode, [makePlayer(0, setup[0].name, false)]);
    else startMatch(mode, seatPlayers());
  };
});

// ---------- main loop ----------
let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  // the shot clock runs on even behind the pause menu
  if (G && shotClock.running && shotClock.left() <= 0) {
    if (paused) setPaused(false);
    timeout();
  }
  if (paused) { drawClock(); return; }
  time += dt; clock += dt;
  if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) $('banner').classList.remove('show');
  for (const t of timers.slice()) {
    t.t -= dt;
    if (t.t <= 0 && timers.includes(t)) { timers.splice(timers.indexOf(t), 1); t.fn(); }
  }

  if (bubbleTime > 0 && (bubbleTime -= dt) <= 0) hideBubble();
  if (G) {
    if (G.state === S.WAITING_FOR_TURN && view(current()).ready) activate();
    runCpu(dt);
    if (G.state === S.BOTTLE_IN_AIR || G.state === S.BOTTLE_LANDING) stepFlight(dt);
    else if (G.state === S.INSTANT_REPLAY) stepReplay(dt);
  }

  const active = G ? current() : null;
  const flying = G && G.sim && !aiming();
  // whatever everyone is watching
  let focus = null;
  if (G && active) {
    const v = view(active);
    const attacked = (G.state === S.BALLOON_POPPING || G.state === S.PLAYER_ELIMINATED) && G.target;
    focus = attacked ? view(G.target).balloonWorld(Math.min(4, G.target.balloons)) : v.bottle.group.getWorldPosition(focusPoint);
  }
  world.players.forEach((v, seat) => {
    if (!v) return;
    const player = G && G.players.find((p) => p.seat === seat);
    const isActive = active && player === active;
    const pad = G ? G.pad : null;
    let swayZ = pad && pad.sway ? Math.sin(clock * pad.swaySpeed) * pad.sway : 0;
    const shown = G?.state === S.INSTANT_REPLAY ? G.replay.sim : G?.sim;
    if (isActive && flying && pad.sway) swayZ = shown.padBody.position.z;
    v.update(dt, time, {
      swayZ,
      pose: player ? { height: player.controls.height, tilt: isActive && !player.cpu ? heldTilt() : 0 } : null,
      sim: isActive && flying ? shown : null,
      focus: isActive && v.state !== 'rest' && G.state !== S.BALLOON_POPPING ? null : focus,
    });
  });
  if (active && aiming() && !active.cpu) {
    const ready = view(active).ready;
    $('launch').disabled = !ready;
    $('launch').textContent = ready ? 'LAUNCH' : 'Picking up…';
  }

  if (G && G.mode === 'tutorial' && G.state !== S.TUTORIAL_COMPLETE) tutorialControls();

  // confetti over the winner
  if (confetti > 0 && G && G.winner) {
    confetti -= dt;
    if (Math.random() < dt * 7) {
      const at = view(G.winner).char.getWorldPosition(world.camPos.clone());
      at.x += (Math.random() - 0.5) * 16; at.y += 16 + Math.random() * 8; at.z += (Math.random() - 0.5) * 16;
      world.burst(at, [0xffe14d, 0x22c55e, 0xef4444, 0x3b82f6, 0xff7ac3], 30, 10);
    }
  }

  // camera
  if (!G) {
    world.look('overview', null, time);
  } else if (G.state === S.INSTANT_REPLAY) {
    const b = G.replay.sim.bottle.position;
    world.look('replay', view(active), time, { x: b.x, y: Math.max(b.y, G.pad.height), pad: G.pad });
    if (G.replay.cut) { G.replay.cut = false; world.camPos.copy(world.wantPos); world.camAt.copy(world.wantAt); }
  } else if (G.state === S.MATCH_COMPLETE) {
    world.look('victory', view(G.winner), time);
  } else if (G.state === S.SELECTING_TARGET) {
    world.look('target', view(active));
  } else if (G.state === S.BALLOON_POPPING || G.state === S.PLAYER_ELIMINATED) {
    world.look(G.shot, view(G.target));
  } else if (G.state === S.TURN_TIMEOUT) {
    world.look('react', view(active));
  } else if (G.state === S.BOTTLE_IN_AIR || G.state === S.BOTTLE_LANDING || G.state === S.SUCCESSFUL_LANDING || G.state === S.FAILED_LANDING) {
    const b = G.sim.bottle.position;
    const info = { x: b.x, y: Math.max(b.y, G.pad.height), pad: G.pad, point: G.shotPoint };
    const over = G.state === S.SUCCESSFUL_LANDING || G.state === S.FAILED_LANDING;
    if (over && G.shot === 'react') world.look('react', view(active));
    else if (over && G.shot === 'arena') world.look('overview', null, time);
    else if (G.state === S.FAILED_LANDING) world.look('fallen', view(active), time, info);
    else world.look(G.state === S.SUCCESSFUL_LANDING || G.slow > 0 ? 'slow' : G.flight < 0.16 ? 'launch' : 'track', view(active), time, info);
  } else if (G.wide > 0) {
    G.wide -= dt;
    world.look('overview', null, time);
  } else {
    world.look('aim', view(active));
  }

  if (G && aiming()) {
    const c = active.controls;
    const state = launchState(c);
    world.showAim(view(active), {
      state, airTime: airTime({ ...state, y: state.y - G.pad.height }),
      height: c.height, distance: c.distance, padTop: Math.min(0, G.pad.height),
      heightLabel: CONTROLS.height.fmt(c.height), distanceLabel: CONTROLS.distance.fmt(c.distance),
    });
    const tilt = active.cpu ? 0 : heldTilt();
    $('sway').classList.toggle('steady', steadyWrist());
    $('needle').style.left = `${50 + (tilt / SWAY) * 46}%`;
  } else {
    world.showAim(null);
  }

  const panel = $('panel');
  // slide the controls out of the way while a cinematic plays
  panel.classList.toggle('away', !!G && !aiming() && G.state !== S.BOTTLE_IN_AIR && G.state !== S.BOTTLE_LANDING && G.state !== S.SELECTING_TARGET);
  const inset = G && !$('hud').classList.contains('hidden') && !panel.classList.contains('away') && panel.offsetWidth > innerWidth * 0.5 ? panel.offsetHeight : 0;
  // on phones the tutorial tip sits just above the controls, clear of the platform
  if (G?.mode === 'tutorial') $('coach').style.bottom = innerWidth <= 560 ? `${panel.offsetHeight + 6}px` : '';
  world.render(dt, time, inset);
  drawClock();
  if (bubbleFor) float($('bubble'), bubbleFor, 2.2);
}

// replay setting, skip button and tutorial buttons
document.querySelectorAll('.replay').forEach((box) => {
  box.checked = replayOn;
  box.onchange = () => {
    replayOn = box.checked;
    document.querySelectorAll('.replay').forEach((o) => { o.checked = replayOn; });
    try { localStorage.setItem('mondo-replay', replayOn ? 'on' : 'off'); } catch { /* ignore */ }
  };
});
$('skipReplay').onclick = endReplay;
$('coachNext').onclick = () => { if (G?.mode === 'tutorial' && aiming()) nextStep(); };
$('coachQuit').onclick = toMenu;
try { if (localStorage.getItem('mondo-tutorial') !== 'done') document.querySelector('[data-mode="tutorial"]').classList.add('start'); } catch { /* ignore */ }

// graphics settings
const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
let quality = phone ? 'medium' : 'high';
try { quality = localStorage.getItem('mondo-quality') || quality; } catch { /* storage unavailable */ }
if (!QUALITY[quality]) quality = 'medium';
document.querySelectorAll('.quality').forEach((sel) => {
  sel.innerHTML = Object.entries(QUALITY).map(([k, q]) => `<option value="${k}">${q.label}</option>`).join('');
  sel.value = quality;
  sel.onchange = () => {
    quality = sel.value;
    document.querySelectorAll('.quality').forEach((o) => { o.value = quality; });
    try { localStorage.setItem('mondo-quality', quality); } catch { /* ignore */ }
    world.setQuality(quality);
  };
});

async function boot() {
  try {
    await world.load([...new Set([...DEFAULT_CAST, ...setup.map((s) => s.char)])], (f) => { $('loadBar').style.width = `${Math.round(f * 100)}%`; });
  } catch (e) {
    console.error(e);
    $('loading').innerHTML = '<div class="box"><h2>Could not load the game</h2><p>The character files did not load. Please reload the page.</p></div>';
    return;
  }
  world.setQuality(quality);
  world.setVenue(venue);
  $('loading').classList.add('hidden');
  toMenu();
  requestAnimationFrame(frame);
  setTimeout(() => world.fillStands().catch(() => {}), 1500);
  window.__mondo = { get state() { return G; }, world, launch: humanLaunch, clock: shotClock };
}
boot();
