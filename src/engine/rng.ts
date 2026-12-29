export interface RngResult<T> {
  value: T;
  nextState: number;
}

/**
 * Pure, deterministic mulberry32 PRNG step.
 * Returns a float in [0, 1) along with the updated rngState to store in BattleState.
 */
export function nextFloat(rngState: number): RngResult<number> {
  let t = (rngState + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

/**
 * Deterministic integer in [0, maxExclusive).
 */
export function nextInt(rngState: number, maxExclusive: number): RngResult<number> {
  if (maxExclusive <= 1) {
    return { value: 0, nextState: rngState };
  }
  const { value, nextState } = nextFloat(rngState);
  return { value: Math.floor(value * maxExclusive), nextState };
}

/**
 * Deterministic percentage roll (0..100). Returns true with probability `percent / 100`.
 */
export function rollChance(rngState: number, percent: number): RngResult<boolean> {
  if (percent <= 0) return { value: false, nextState: rngState };
  if (percent >= 100) return { value: true, nextState: rngState };
  const { value, nextState } = nextFloat(rngState);
  return { value: value * 100 < percent, nextState };
}

/**
 * Deterministic Fisher-Yates shuffle returning a new array and updated rngState.
 */
export function shuffle<T>(items: readonly T[], rngState: number): RngResult<T[]> {
  const arr = [...items];
  let state = rngState;
  for (let i = arr.length - 1; i > 0; i--) {
    const res = nextInt(state, i + 1);
    state = res.nextState;
    const j = res.value;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return { value: arr, nextState: state };
}

/**
 * Picks a single random element from a non-empty array deterministically.
 */
export function pickRandom<T>(items: readonly T[], rngState: number): RngResult<T | undefined> {
  if (items.length === 0) {
    return { value: undefined, nextState: rngState };
  }
  const { value: idx, nextState } = nextInt(rngState, items.length);
  return { value: items[idx], nextState };
}
