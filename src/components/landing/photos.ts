/**
 * The photographs the landing page uses. All of them are already in the repo
 * and are public domain or CC0: public/images/discover (CC0, see the commit
 * that added them) and public/images/fields (NASA and museum open-access
 * collections, credited in src/lib/discovery/photoCredits.ts).
 */
export type Photo = { src: string; srcSet: string };

const discover = (name: string): Photo => ({
  src: `/images/discover/${name}-800.webp`,
  srcSet: `/images/discover/${name}-800.webp 800w, /images/discover/${name}-1600.webp 1600w`,
});

const field = (name: string): Photo => ({
  src: `/images/fields/${name}-960.webp`,
  srcSet: `/images/fields/${name}-480.webp 480w, /images/fields/${name}-960.webp 960w`,
});

export const PHOTOS = {
  /** A fountain pen on a handwritten page. */
  pen: discover("essays"),
  /** A spiral notebook beside a cup of coffee. */
  notebook: discover("foryou"),
  /** A laptop on a desk with a plant and a cup. */
  laptop: discover("internships"),
  /** A crowd of graduates in caps, seen from above. */
  graduates: discover("aid"),
  /** A college quad with a gothic chapel. */
  quad: discover("summer"),
  /** A library under a glass roof. */
  library: discover("programs"),
  /** A rocket launch streaking up at night. */
  rocket: discover("research"),
  /** A city skyline at sunset over water. */
  skyline: discover("careers"),
  /** A student robotics team building their robot. */
  robotics: field("ai"),
  /** Two students building a model rocket. */
  building: field("education"),
  /** A student playing the violin. */
  violin: field("music"),
  /** A researcher at a lab bench. */
  lab: field("research"),
  /** A lecture hall full of students. */
  lecture: field("summer"),
} as const;
