export const BEHAVIOR_REVIEW_THRESHOLD = 50;

export function behaviorScore(delta = 0): number {
  return 100 + delta;
}
