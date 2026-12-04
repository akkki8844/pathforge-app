import { memo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  avatarChoice,
  colorFor,
  initialsOf,
  LETTER_COLORS,
  type AvatarChoice,
  type AvatarConfig,
} from "@/lib/avatars";
import { AvatarImage } from "./AvatarImage";
import { LiveAvatar } from "./LiveAvatar";

interface Props {
  /** Explicit character, or omit and pass `stored` + `seed` to resolve one. */
  avatar?: AvatarConfig;
  stored?: string | null;
  /** Stable per-user string (the user id): picks the default letters colour. */
  seed?: string;
  /** The person's name, for their initials. */
  name?: string | null;
  className?: string;
  size?: number;
  /** No longer used: avatars carry their own background. Kept so old call sites compile. */
  cutout?: string;
  /** Draw the selected-state ring. */
  selected?: boolean;
  /** Live preview with idle motion and pointer-follow, for characters. One per screen, not lists. */
  animated?: boolean;
}

/** Initials on a colour, drawn as an svg so the type scales with the circle. */
export function LetterAvatar({
  name,
  color,
  className,
  style,
}: {
  name: string | null | undefined;
  color: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const text = initialsOf(name);
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden
      className={cn("inline-block shrink-0 select-none rounded-full", className)}
      style={style}
    >
      <circle cx="50" cy="50" r="50" fill={LETTER_COLORS[color]?.hex ?? LETTER_COLORS[0].hex} />
      <text
        x="50"
        y="50"
        dy="0.35em"
        textAnchor="middle"
        fill="#ffffff"
        fontSize={text.length > 1 ? 38 : 44}
        fontWeight={600}
        letterSpacing={text.length > 1 ? "-0.5" : "0"}
        style={{ fontFamily: "inherit" }}
      >
        {text}
      </text>
    </svg>
  );
}

/** An uploaded photo; if it fails to load, the letters take its place. */
function PhotoAvatar({
  url,
  name,
  seed,
  className,
  style,
}: {
  url: string;
  name: string | null | undefined;
  seed: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (broken === url) {
    return <LetterAvatar name={name} color={colorFor(seed)} className={className} style={style} />;
  }
  return (
    <img
      src={url}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
      onError={() => setBroken(url)}
      className={cn("inline-block shrink-0 select-none rounded-full bg-muted object-cover", className)}
      style={style}
    />
  );
}

/**
 * A person's profile picture, everywhere in the app: their initials on a
 * colour by default, or the photo they uploaded, or the character they
 * picked (see `src/lib/avatars.ts`).
 *
 * Characters are static by default: a bitmap painted off the main thread
 * (see `src/lib/avatar/raster.ts`). The live version is opt-in for the one
 * place a person is looking at their own character.
 */
export const PathforgeAvatar = memo(function PathforgeAvatar({
  avatar, stored, seed = "", name, className, size, selected, animated,
}: Props) {
  const choice: AvatarChoice = avatar ? { kind: "character", config: avatar } : avatarChoice(stored, seed);
  const ring = selected && "ring-2 ring-primary ring-offset-2 ring-offset-background";
  const box = size !== undefined ? { width: size, height: size } : undefined;

  if (choice.kind === "letters") {
    return <LetterAvatar name={name} color={choice.color} className={cn(ring, className)} style={box} />;
  }
  if (choice.kind === "photo") {
    return <PhotoAvatar url={choice.url} name={name} seed={seed} className={cn(ring, className)} style={box} />;
  }
  if (animated) {
    return <LiveAvatar config={choice.config} className={cn("rounded-full", ring, className)} />;
  }
  return (
    <AvatarImage
      config={choice.config}
      cssPx={size}
      fixed={size !== undefined}
      className={cn("inline-block shrink-0 select-none rounded-full", ring, className)}
    />
  );
});
