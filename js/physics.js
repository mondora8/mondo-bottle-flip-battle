// Bottle-flip physics. 1 unit = 10 cm. Deterministic: same inputs give the same result.
import * as CANNON from 'cannon-es';

export const G = 98.1;
export const STEP = 1 / 240;
export const BOTTLE = { r: 0.34, body: 1.6, neck: 0.55, neckR: 0.15, com: 0.5, fill: 1 / 3 };
export const PAD_TOP = 0;
export const FLOOR_Y = -2;
export const T_REF = 0.66;   // airtime the DISTANCE setting is calibrated to
export const MAX_SPIN = 20;  // rad/s at 100 % rotation

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Controls -> initial conditions. height/distance in units, power/spin 0..1, tilt in radians. */
export function launchState({ height, distance, power, spin, tilt = 0 }) {
  return {
    y: height,                                    // bottle base above pad top
    vx: (distance / T_REF) * (0.7 + 0.5 * power),
    vy: 10 + 36 * power,
    w: spin * MAX_SPIN,
    tilt,
  };
}

/** Approximate airtime back down to pad level (ignores air drag and water). */
export function airTime(s) {
  return (s.vy + Math.sqrt(s.vy * s.vy + 2 * G * Math.max(0, s.y))) / G;
}

/** Estimated number of flips. Slosh slows rotation, hence the factor. */
export function estimateFlips(controls) {
  const s = launchState(controls);
  return (s.w * airTime(s) * 0.74) / (Math.PI * 2);
}

/**
 * pad: { x, z, half, height (top, relative), sway, swaySpeed }
 * wind: { x, z } acceleration in units/s^2
 */
export function createSim(controls, pad, wind = { x: 0, z: 0 }, startTime = 0) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
  world.solver.iterations = 24;
  world.solver.tolerance = 0;

  const bottleMat = new CANNON.Material('bottle');
  const padMat = new CANNON.Material('pad');
  world.addContactMaterial(new CANNON.ContactMaterial(bottleMat, padMat, {
    friction: 0.55, restitution: 0.22,
    contactEquationStiffness: 4e6, contactEquationRelaxation: 3,
    frictionEquationStiffness: 4e6, frictionEquationRelaxation: 3,
  }));

  const top = pad.height || 0;
  const padBody = new CANNON.Body({
    type: pad.sway ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC, mass: 0, material: padMat,
  });
  padBody.addShape(new CANNON.Box(new CANNON.Vec3(pad.half, 0.3, pad.half)));
  padBody.position.set(pad.x, top - 0.3, pad.z || 0);
  world.addBody(padBody);

  const floor = new CANNON.Body({ mass: 0, material: padMat });
  floor.addShape(new CANNON.Plane());
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floor.position.y = FLOOR_Y;
  world.addBody(floor);

  const bottle = new CANNON.Body({ mass: 1, material: bottleMat });
  const { r, body, neck, neckR, com } = BOTTLE;
  bottle.addShape(new CANNON.Cylinder(r, r, body, 20), new CANNON.Vec3(0, body / 2 - com, 0));
  bottle.addShape(new CANNON.Cylinder(neckR, neckR, neck, 10), new CANNON.Vec3(0, body + neck / 2 - com, 0));
  const setInertia = () => {
    bottle.inertia.set(0.36, 0.07, 0.36);
    bottle.invInertia.set(1 / 0.36, 1 / 0.07, 1 / 0.36);
    bottle.updateInertiaWorld(true);
  };
  setInertia();
  bottle.linearDamping = 0.04;   // air resistance
  bottle.angularDamping = 0.05;
  bottle.allowSleep = false;

  const init = launchState(controls);
  bottle.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), -init.tilt);
  const baseOff = bottle.quaternion.vmult(new CANNON.Vec3(0, com, 0));
  bottle.position.set(baseOff.x, init.y + baseOff.y, baseOff.z);
  bottle.velocity.set(init.vx, init.vy, 0);
  bottle.angularVelocity.set(0, 0, -init.w); // forward flip
  world.addBody(bottle);

  const water = { spread: 0, qx: 0, qz: 0, vx: 0, vz: 0 };
  const sim = {
    world, bottle, padBody, water, pad,
    t: 0, done: false, result: null,
    touching: false, onPad: false, onFloor: false,
    stable: 0, resting: 0, stoodFor: 0, touches: 0, padTouched: false,
    events: [], upY: 1,
  };

  const prevV = new CANNON.Vec3().copy(bottle.velocity);
  const up = new CANNON.Vec3();

  function finish(success, kind, message) {
    sim.done = true;
    sim.result = { success, kind, message, time: sim.t };
  }

  sim.step = function () {
    const dt = STEP;
    if (pad.sway) {
      const ph = (startTime + sim.t) * pad.swaySpeed;
      padBody.velocity.set(0, 0, Math.cos(ph) * pad.sway * pad.swaySpeed);
      padBody.position.z = (pad.z || 0) + Math.sin(ph) * pad.sway;
    }

    // Water: flung towards the ends while spinning in the air, which raises inertia and slows the flip.
    const w = bottle.angularVelocity;
    const airborne = !sim.touching;
    const target = airborne ? clamp((w.x * w.x + w.z * w.z) / 140, 0, 1) : 0;
    const old = water.spread;
    water.spread += (target - old) * Math.min(1, dt * (airborne ? 7 : 16));
    if (airborne) {
      const k = (1 + 0.75 * old) / (1 + 0.75 * water.spread);
      w.x *= k; w.z *= k;
      bottle.force.x += wind.x; bottle.force.z += wind.z;
    } else {
      // Sloshing water soaks up energy and shifts the balance point.
      const damp = Math.exp(-2.2 * dt);
      w.x *= damp; w.z *= damp; w.y *= damp;
      bottle.velocity.x *= Math.exp(-1.5 * dt);
      bottle.velocity.z *= Math.exp(-1.5 * dt);
      const weight = G * 0.45;
      bottle.torque.x += water.qz * weight;
      bottle.torque.z -= water.qx * weight;
    }

    world.step(dt);
    sim.t += dt;

    const ax = clamp((bottle.velocity.x - prevV.x) / dt, -900, 900);
    const az = clamp((bottle.velocity.z - prevV.z) / dt, -900, 900);
    const impact = bottle.velocity.y - prevV.y;
    prevV.copy(bottle.velocity);
    water.vx += (-160 * water.qx - 7 * water.vx - ax * 0.18) * dt;
    water.vz += (-160 * water.qz - 7 * water.vz - az * 0.18) * dt;
    water.qx = clamp(water.qx + water.vx * dt, -0.09, 0.09);
    water.qz = clamp(water.qz + water.vz * dt, -0.09, 0.09);

    let onPad = false, onFloor = false;
    for (const c of world.contacts) {
      const other = c.bi === bottle ? c.bj : c.bj === bottle ? c.bi : null;
      if (other === padBody) onPad = true;
      else if (other === floor) onFloor = true;
    }
    const touching = onPad || onFloor;
    if (touching && !sim.touching && impact > 2.5) {
      sim.touches++;
      sim.events.push({ type: 'impact', strength: impact });
      // Water slams to the bottom of the bottle and absorbs part of the hit.
      w.x *= 0.78; w.z *= 0.78;
      bottle.velocity.x *= 0.7; bottle.velocity.z *= 0.7;
      if (bottle.velocity.y > 0) bottle.velocity.y *= 0.6;
    }
    sim.touching = touching; sim.onPad = onPad; sim.onFloor = onFloor;
    if (onPad) sim.padTouched = true;

    bottle.quaternion.vmult(new CANNON.Vec3(0, 1, 0), up);
    sim.upY = up.y;

    const speed = bottle.velocity.distanceTo(padBody.velocity);
    const spin = w.length();
    const upright = up.y > Math.cos((9 * Math.PI) / 180);
    if (onPad && upright && speed < 1.4 && spin < 1.4) sim.stable += dt; else sim.stable = 0;
    if (onPad && up.y > 0.9) sim.stoodFor += dt;
    if (speed < 0.5 && spin < 0.6 && touching) sim.resting += dt; else sim.resting = 0;

    const stood = sim.stoodFor > 0.12;
    if (sim.stable >= 1) return finish(true, 'perfect', sim.touches > 2 || sim.stoodFor > 1.35 ? 'Wobbled… and STUCK IT!' : 'PERFECT LANDING!');

    const p = bottle.position;
    if (p.y < top - 0.9 || onFloor) {
      if (stood) return finish(false, 'slid', 'Stood up, then fell off!');
      if (sim.padTouched) return finish(false, 'bounce', 'Bounced off the platform!');
      if (p.x > pad.x + pad.half) return finish(false, 'over', 'Overshot the platform!');
      if (p.x < pad.x - pad.half) return finish(false, 'short', 'Came up short!');
      return finish(false, 'wide', 'Missed the platform!');
    }
    if (sim.resting > 0.45 && up.y < 0.6) {
      if (up.y < -0.7) return finish(false, 'upside', 'Landed upside down!');
      if (stood) return finish(false, 'toppled', 'Stood… then toppled!');
      return finish(false, 'side', 'Landed on its side!');
    }
    if (sim.t > 6) return finish(false, 'unstable', 'Never settled!');
  };

  return sim;
}

/** Run a throw to completion without rendering. */
export function runSim(controls, pad, wind, startTime) {
  const sim = createSim(controls, pad, wind, startTime);
  while (!sim.done) sim.step();
  return sim.result;
}
