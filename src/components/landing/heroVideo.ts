/**
 * The one video under the hero: the Pathforge commercial (28 s, with music).
 * Files live in public/assets/landing/video/:
 *   loop   - what plays in the window, always on: 720p30, no sound (0.5 MB);
 *   src    - what opens when it is clicked: 1080p60 with sound (1.9 MB);
 *   poster - its end card (logo and pathforge.co.in), shown until the loop starts.
 * Set src to null to fall back to the photo reel.
 */
export const HERO_VIDEO: { src: string | null; loop: string | null; poster: string | null; title: string } = {
  src: "/assets/landing/video/commercial.mp4",
  loop: "/assets/landing/video/commercial-loop.mp4",
  poster: "/assets/landing/video/commercial-poster.jpg",
  title: "Pathforge commercial",
};

/** The founders' own intro. Lives in a small window on the desk (xl up)
 * that opens it full size with sound. */
export const FOUNDERS_VIDEO = {
  src: "/assets/landing/video/founders.mp4",
  poster: "/assets/landing/video/founders-poster.jpg",
  title: "Meet the founders of Pathforge",
};
