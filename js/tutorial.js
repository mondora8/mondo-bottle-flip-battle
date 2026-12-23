// The guided tutorial: one control at a time, then timing, then a real throw.
// The values are tested against physics.js: GOOD always lands with a steady wrist, TOO_MUCH always over-rotates.
export const GOOD = { height: 3, distance: Math.round(6 / 0.1) * 0.1, power: Math.round(0.5 / 0.01) * 0.01, spin: Math.round(0.69 / 0.01) * 0.01 };
export const TOO_MUCH = Math.round(0.81 / 0.01) * 0.01;
export const START = { height: 1.5, distance: 4.5, power: 0.35, spin: 0.4 };
export const PAD_FIRST = 6, PAD_LAST = 5.4;

// set: the one control to change. throws: LAUNCH is used. steady: the wrist does not sway.
export const STEPS = [
  { title: 'Lift the bottle', set: 'height', to: GOOD.height, within: 0.15, steady: true,
    text: 'Set HEIGHT to 30 cm. Drag up on the arena, or press + beside HEIGHT.' },
  { title: 'Aim the distance', set: 'distance', to: GOOD.distance, within: 0.15, steady: true,
    text: 'The platform is 60 cm away. Set DISTANCE to 60 cm. The dotted line shows roughly where the bottle goes.' },
  { title: 'Choose the power', set: 'power', to: GOOD.power, within: 0.015, steady: true,
    text: 'POWER sets how high you throw. More power means more time in the air, so more turning. Set it to 50%.' },
  { title: 'Add the spin', set: 'spin', to: GOOD.spin, within: 0.012, steady: true,
    text: 'ROTATION sets how fast the bottle turns. You want about one full flip. Set it to 69%.' },
  { title: 'Flip it!', throws: true, need: 'land', steady: true, force: GOOD,
    text: 'Your wrist is held steady this time. Press LAUNCH.' },
  { title: 'See too much spin', set: 'spin', to: TOO_MUCH, within: 0.012, throws: true, need: 'any', steady: true,
    text: 'Now get it wrong on purpose. Set ROTATION to 81%, then press LAUNCH and watch how it comes down.' },
  { title: 'Time your wrist', throws: true, need: 'land', free: true, skippable: true,
    text: 'That was over-rotated. Put ROTATION back to 69%. Your wrist now sways: press LAUNCH when the needle is on green.' },
  { title: 'Your turn', throws: true, need: 'land', free: true, skippable: true,
    text: 'The platform moved closer, to 54 cm. All the controls are yours. Land one to finish.' },
];

/** What to try next, from how far from upright the bottle was when it first touched. */
export function advice(result, firstTouch) {
  if (result.success) return 'Landed!';
  if (result.kind === 'over') return 'Too long. Lower DISTANCE a little.';
  if (result.kind === 'short') return 'Too short. Raise DISTANCE a little.';
  if (firstTouch !== null && firstTouch > 15) return `It turned ${firstTouch}° too far. Lower ROTATION a little.`;
  if (firstTouch !== null && firstTouch < -15) return `It stopped ${-firstTouch}° short of upright. Add a little ROTATION.`;
  return 'So close. It touched down nearly upright: change one control by a step or two.';
}
