/**
 * Colour arithmetic for the avatar renderer.
 *
 * Every shadow and highlight on a character is derived from its base colour
 * rather than stored, which is what lets one hair drawing work in twenty
 * colours. Shapes are flat (cel) and the soft volume over them is a handful
 * of gradients in render.ts, all derived from these same base colours.
 */

function parse(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Linear mix of two hex colours. t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** Positive lightens toward white, negative darkens toward a warm near-black. */
export function shade(hex: string, t: number): string {
  return t >= 0 ? mix(hex, "#ffffff", t) : mix(hex, "#1a0f0c", -t);
}

/** Perceived lightness, 0 to 1. Used to keep dark ink off dark colours. */
export function luminance(hex: string): number {
  const [r, g, b] = parse(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Skin shadow. Darkening skin toward black reads as grey and dirty; real
 * shadow on skin is warmer and more saturated than the skin itself. The warm
 * brown it mixes toward deepens for darker skin: a fixed one is lighter than
 * the deepest tones, which turned their shadows and outlines into a pale halo.
 */
export function skinShadow(skin: string, t = 0.2): string {
  const deep = Math.max(0, Math.min(1, (0.56 - luminance(skin)) / 0.3));
  return mix(skin, mix("#7a2e1c", "#260d06", deep), t);
}
