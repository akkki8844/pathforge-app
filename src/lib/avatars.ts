/**
 * Pathforge profile pictures: the public entry point.
 *
 * Everyone starts on letters: their initials on a colour picked from their
 * user id. From there a person can pick another colour, build or pick a
 * character, or upload a photo of their own. `profiles.avatar_url` holds
 * which one, and every surface in the app (navbar, chats, the message dock,
 * the Outcomes profile, Settings) reads it through `avatarChoice` here, so a
 * change shows up everywhere at once.
 *
 * What `avatar_url` can hold:
 *   - nothing, or anything not listed below (an old OAuth provider photo URL
 *     included): letters, in the colour the user id picks
 *   - `ltr:<n>`  letters, in colour n of LETTER_COLORS
 *   - `photo:<https url>`  a photo the person uploaded (public `avatars`
 *     bucket, under their own user id folder)
 *   - `pf2:...`  a character built in the editor or picked from the presets
 *   - `pf:<face>:<palette>`  the original hexagon tokens, shown as a
 *     generated character with a background close to the palette chosen
 *
 * The character system itself lives in `src/lib/avatar/`.
 */

import {
  decodeAvatar, defaultAvatarFor, encodeAvatar, type AvatarConfig,
} from "@/lib/avatar/schema";

export type { AvatarConfig } from "@/lib/avatar/schema";

/** Kept for older imports. An avatar is now a full character config. */
export type AvatarId = AvatarConfig;

const LEGACY_PREFIX = "pf:";

/** Old palette name to the nearest background in the new set. */
const LEGACY_BG: Record<string, number> = {
  editorial: 6,
  deep: 12,
  ember: 11,
  sage: 3,
  plum: 15,
  slate: 13,
};

export function serializeAvatar(config: AvatarConfig): string {
  return encodeAvatar(config);
}

/** True for any avatar value Pathforge itself wrote, old or new. */
export function isPathforgeAvatar(value: string | null | undefined): boolean {
  return typeof value === "string" && (value.startsWith("pf2:") || value.startsWith(LEGACY_PREFIX));
}

/** The character to render: the stored choice, else a stable per-user default. */
export function resolveAvatar(stored: string | null | undefined, seed: string): AvatarConfig {
  const saved = decodeAvatar(stored);
  if (saved) return saved;
  const generated = defaultAvatarFor(seed);
  if (typeof stored === "string" && stored.startsWith(LEGACY_PREFIX)) {
    const palette = stored.split(":")[2];
    if (palette && palette in LEGACY_BG) return { ...generated, bg: LEGACY_BG[palette], bgPattern: 0 };
  }
  return generated;
}

export { defaultAvatarFor };

// --- Letters and photos ---------------------------------------------------------

const LETTERS_PREFIX = "ltr:";
const PHOTO_PREFIX = "photo:";

/** The colours letters can sit on: bright, and each one carries white type. */
export const LETTER_COLORS: { name: string; hex: string }[] = [
  { name: "Blue", hex: "#0a66c2" },
  { name: "Violet", hex: "#7c3aed" },
  { name: "Pink", hex: "#db2777" },
  { name: "Red", hex: "#dc2626" },
  { name: "Orange", hex: "#ea580c" },
  { name: "Amber", hex: "#c27803" },
  { name: "Green", hex: "#15a34a" },
  { name: "Teal", hex: "#0d9488" },
  { name: "Cyan", hex: "#0891b2" },
  { name: "Indigo", hex: "#4f46e5" },
  { name: "Slate", hex: "#475569" },
  { name: "Brown", hex: "#9a4a12" },
];

export type AvatarChoice =
  | { kind: "letters"; color: number }
  | { kind: "character"; config: AvatarConfig }
  | { kind: "photo"; url: string };

/** The letters colour for someone who never picked one, stable per user id. */
export function colorFor(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % (LETTER_COLORS.length - 2);
}

/** A photo URL worth loading: https only, so a stored value cannot run script. */
function safePhoto(url: string): string | null {
  try {
    const u = new URL(url);
    // data: images only come from the sandbox, which keeps uploads in the browser.
    const ok = u.protocol === "https:" || (u.protocol === "data:" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(url));
    return ok ? url : null;
  } catch {
    return null;
  }
}

/** What to show for a stored value. */
export function avatarChoice(stored: string | null | undefined, seed: string): AvatarChoice {
  if (typeof stored === "string") {
    if (stored.startsWith(PHOTO_PREFIX)) {
      const url = safePhoto(stored.slice(PHOTO_PREFIX.length));
      if (url) return { kind: "photo", url };
    } else if (stored.startsWith(LETTERS_PREFIX)) {
      const n = Number(stored.slice(LETTERS_PREFIX.length));
      if (Number.isInteger(n) && n >= 0 && n < LETTER_COLORS.length) return { kind: "letters", color: n };
    } else if (isPathforgeAvatar(stored)) {
      return { kind: "character", config: resolveAvatar(stored, seed) };
    }
  }
  return { kind: "letters", color: colorFor(seed) };
}

export const lettersValue = (color: number) => `${LETTERS_PREFIX}${color}`;
export const photoValue = (url: string) => `${PHOTO_PREFIX}${url}`;

/** The uploaded photo's URL, if that is what the person shows. */
export function photoUrlOf(stored: string | null | undefined): string | null {
  return typeof stored === "string" && stored.startsWith(PHOTO_PREFIX)
    ? safePhoto(stored.slice(PHOTO_PREFIX.length))
    : null;
}

/** Up to two initials: the first and last word's first letters ("Govind" is "G"). */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = (w: string) => /[\p{L}\p{N}]/u.exec(w)?.[0] ?? "";
  const picked = words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0] ?? "");
  return picked.toUpperCase() || "?";
}
