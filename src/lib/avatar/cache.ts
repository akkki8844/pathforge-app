import { avatarDataUri, FULL_VIEWBOX, renderAvatarSvg } from "./render";
import { encodeAvatar, type AvatarConfig } from "./schema";

/**
 * Rendered avatars, by code and framing.
 *
 * A chat list renders the same few people on every message and every
 * re-render. Building the SVG is cheap but not free, and handing the browser
 * the identical data URI each time is what lets it reuse the decoded image
 * instead of rasterising it again. Bounded so a long session browsing a big
 * leaderboard or the editor's option grids cannot grow it without limit.
 */
const MAX = 600;
const cache = new Map<string, string>();

export function avatarImageSrc(config: AvatarConfig, viewBox?: string): string {
  const key = `${encodeAvatar(config)}|${viewBox ?? ""}`;
  const hit = cache.get(key);
  if (hit) {
    // Refresh recency: Map iteration order is insertion order.
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const uri = avatarDataUri(renderAvatarSvg(config, { viewBox }));
  cache.set(key, uri);
  if (cache.size > MAX) cache.delete(cache.keys().next().value as string);
  return uri;
}

/**
 * The character as a PNG, for the download button: the profile picture as a
 * square `size` across, or the whole figure as a portrait `size` tall. Vector in, so 3840px is as sharp as 64px. Resolves null if
 * the browser refuses.
 */
export async function avatarPng(config: AvatarConfig, size = 3840, full = false): Promise<Blob | null> {
  const [, , vw, vh] = FULL_VIEWBOX.split(" ").map(Number);
  const w = full ? Math.round((size * vw) / vh) : size;
  const h = size;
  const svg = renderAvatarSvg(config, { uid: "x", ...(full ? { viewBox: FULL_VIEWBOX, figure: "full" as const } : {}) }).replace(
    "<svg ",
    `<svg width="${w}" height="${h}" `,
  );
  const img = new Image();
  img.decoding = "async";
  img.src = avatarDataUri(svg);
  try {
    await img.decode();
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
