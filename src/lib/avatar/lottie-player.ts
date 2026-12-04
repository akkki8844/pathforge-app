type LottiePlayer = typeof import("lottie-web/build/player/lottie_light").default;

let player: Promise<LottiePlayer> | null = null;

/**
 * The Lottie player for the avatar bursts, fetched once on first use. The
 * light build renders SVG only, which is all the bursts need, at about a
 * third of the full player.
 */
export function loadLottie(): Promise<LottiePlayer> {
  player ??= import("lottie-web/build/player/lottie_light").then((m) => m.default);
  // A failed fetch (offline) should not stick: let the next burst try again.
  player.catch(() => {
    player = null;
  });
  return player;
}
