import { cn } from "@/lib/utils";

/**
 * Animated emoji stickers from Google's Noto Animated Emoji set
 * (CC BY 4.0, https://googlefonts.github.io/noto-emoji-animation/), resized
 * to 104px animated WebP in public/assets/landing/emoji/<code>.webp.
 * Credited in the landing footer.
 */
export type EmojiCode =
  | "1f973" // partying face
  | "1f92f" // mind blown
  | "1f480" // skull
  | "1f62d" // loudly crying
  | "1f979" // holding back tears
  | "1fae0" // melting face
  | "1f389" // party popper
  | "1f525" // fire
  | "1f440" // eyes
  | "1f605" // sweat smile
  | "1f913" // nerd face
  | "1f633" // flushed
  | "1f60e" // sunglasses
  | "1f4af" // hundred
  | "1f680" // rocket
  | "1f914" // thinking
  | "1f929" // star struck
  | "1f62e_200d_1f4a8" // exhaling
  | "1f92a" // zany
  | "1fae1" // saluting
  | "1f9e0" // brain
  | "1f4a5" // collision
  | "2728" // sparkles
  | "1f62c"; // grimacing

export function NotoSticker({
  code,
  size = 64,
  className,
  label,
}: {
  code: EmojiCode;
  size?: number;
  className?: string;
  /** Accessible name; omit for purely decorative use. */
  label?: string;
}) {
  return (
    <img
      src={`/assets/landing/emoji/${code}.webp`}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn("pointer-events-none block select-none", className)}
      style={{ width: size, height: size }}
    />
  );
}
