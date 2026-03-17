// Reference-only rating helpers for the public repo.
// Official production rankings on runrobot.sh are computed server-side in runrobot-cloud.
export const DEFAULT_ELO_RATING = 1500;
export const DEFAULT_ELO_K = 32;

export function expectedScore(playerRating: number, opponentRating: number) {
  return 1 / (1 + 10 ** ((opponentRating - playerRating) / 400));
}

export function applyEloMatch(
  leftRating: number,
  rightRating: number,
  winner: "left" | "right" | "tie",
  kFactor = DEFAULT_ELO_K,
) {
  const leftExpected = expectedScore(leftRating, rightRating);
  const rightExpected = expectedScore(rightRating, leftRating);
  const leftActual = winner === "left" ? 1 : winner === "tie" ? 0.5 : 0;
  const rightActual = winner === "right" ? 1 : winner === "tie" ? 0.5 : 0;

  return {
    left: Math.round(leftRating + kFactor * (leftActual - leftExpected)),
    right: Math.round(rightRating + kFactor * (rightActual - rightExpected)),
  };
}
