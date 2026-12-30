export function rewardXP(problemRating, hunterRating) {
  if (!problemRating) return 25;
  return Math.round(Math.max(10, Math.min(500, 100 * 2 ** ((problemRating - (hunterRating || 800)) / 400))));
}
