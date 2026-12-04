import { useStill } from "./motion";

/**
 * Small looping clips used like gifs around the landing page, each in a tiny
 * mac window with a meme caption and a file name. The clips live in
 * public/assets/landing/gifs as mp4 + jpg poster. Sources (credited in the
 * footer): Wikimedia Commons - Keaton, Chaplin and Muybridge are public
 * domain; the cat is CC BY-SA 4.0 by Amrutha Unni; the puppy is CC BY-SA 4.0
 * by Nicoletse1992. The cube clip is cut from Pathforge's own intro video.
 */
export type ClipName =
  | "keaton"
  | "horse"
  | "dog"
  | "cat"
  | "buffalo"
  | "chickens"
  | "cockatoo"
  | "mule"
  | "dogtail";

/** Plays at all times (muted, looped) unless the visitor's system asks for reduced motion. */
export function MemeClip({ name, className }: { name: ClipName; className?: string }) {
  const still = useStill();
  return (
    <video
      src={`/assets/landing/gifs/${name}.mp4`}
      poster={`/assets/landing/gifs/${name}.jpg`}
      autoPlay={!still}
      loop
      muted
      playsInline
      preload="auto"
      draggable={false}
      aria-hidden="true"
      className={className ?? "absolute inset-0 size-full object-cover"}
    />
  );
}

/** A tiny mac window holding a looping clip, its meme caption and a file name. */
export function MemeWindow({
  name,
  caption,
  file,
  w,
  h,
}: {
  name: ClipName;
  caption: string;
  file: string;
  w: number;
  h: number;
}) {
  return (
    <span className="lp-meme-wrap">
      <span className="lp-meme-win">
        <span className="lp-meme-bar" aria-hidden="true">
          <i style={{ background: "#ff5f57" }} />
          <i style={{ background: "#febc2e" }} />
          <i style={{ background: "#28c840" }} />
        </span>
        <span className="lp-meme-screen cursor-zoom-in" style={{ width: w, height: h }}>
          <MemeClip name={name} />
          <span className="lp-meme-cap">{caption}</span>
        </span>
      </span>
      <span className="lp-meme-file">{file}</span>
    </span>
  );
}
