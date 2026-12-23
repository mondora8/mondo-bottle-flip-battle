// The turn state machine and the 10-second shot clock.
export const S = Object.fromEntries([
  'WAITING_FOR_TURN', 'PLAYER_TURN_ACTIVE', 'BOTTLE_IN_AIR', 'BOTTLE_LANDING', 'SUCCESSFUL_LANDING', 'FAILED_LANDING',
  'INSTANT_REPLAY', 'SELECTING_TARGET', 'BALLOON_POPPING', 'PLAYER_ELIMINATED', 'TURN_TIMEOUT', 'MATCH_COMPLETE', 'TUTORIAL_COMPLETE',
].map((n) => [n, n]));

const NEXT = {
  WAITING_FOR_TURN: ['WAITING_FOR_TURN', 'PLAYER_TURN_ACTIVE', 'TUTORIAL_COMPLETE'],
  PLAYER_TURN_ACTIVE: ['BOTTLE_IN_AIR', 'TURN_TIMEOUT', 'WAITING_FOR_TURN', 'TUTORIAL_COMPLETE'],
  BOTTLE_IN_AIR: ['BOTTLE_LANDING', 'SUCCESSFUL_LANDING', 'FAILED_LANDING'],
  BOTTLE_LANDING: ['SUCCESSFUL_LANDING', 'FAILED_LANDING'],
  SUCCESSFUL_LANDING: ['INSTANT_REPLAY', 'SELECTING_TARGET', 'WAITING_FOR_TURN', 'TUTORIAL_COMPLETE'],
  FAILED_LANDING: ['WAITING_FOR_TURN', 'TUTORIAL_COMPLETE'],
  INSTANT_REPLAY: ['SELECTING_TARGET', 'WAITING_FOR_TURN', 'TUTORIAL_COMPLETE'],
  SELECTING_TARGET: ['BALLOON_POPPING'],
  BALLOON_POPPING: ['WAITING_FOR_TURN', 'PLAYER_ELIMINATED'],
  PLAYER_ELIMINATED: ['WAITING_FOR_TURN', 'MATCH_COMPLETE'],
  TURN_TIMEOUT: ['WAITING_FOR_TURN'],
  MATCH_COMPLETE: [],
  TUTORIAL_COMPLETE: [],
};

/** Moves a match to a new state. Anything out of order (a double tap, a late timer) is refused. */
export function transition(match, to) {
  if (match.state && !NEXT[match.state].includes(to)) return false;
  match.state = to;
  return true;
}

export const TURN_SECONDS = 10;
export const MESSAGES = ['TIME OUT!', 'LAST SECOND!', 'Almost out of time!', 'Hurry!', 'Final adjustments', 'Aim carefully', 'Adjust launch power', 'Adjust throwing distance', 'Adjust bottle height', 'Prepare your bottle', 'Get ready'];
export const colourFor = (n) => (n >= 7 ? '#2ee66b' : n >= 4 ? '#ffd83d' : n >= 2 ? '#ff912b' : '#ff3b4e');

/** Counts on the wall clock, so pausing, menus and background tabs cannot stretch a turn. */
export class ShotClock {
  constructor() { this.deadline = 0; }
  start() { this.deadline = performance.now() + TURN_SECONDS * 1000; this.last = null; }
  stop() { this.deadline = 0; }
  get running() { return this.deadline > 0; }
  left() { return this.running ? Math.max(0, (this.deadline - performance.now()) / 1000) : TURN_SECONDS; }
}
