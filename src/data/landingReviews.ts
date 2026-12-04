/**
 * Reviews shown on the landing page wall, above the FAQ.
 *
 * Every entry must be a real person's own words about Pathforge, published
 * with their consent (and a parent's or guardian's for anyone under 18). See
 * the rules in src/data/reviews.ts. Until the real ones are filled in, each
 * slot is a placeholder: `placeholder: true` makes the card render its
 * "name" / "review" text as obvious placeholders.
 *
 * To fill a slot: set name, handle (optional), text, date (optional),
 * avatar (optional, a path under public/), and remove `placeholder`.
 */
export interface LandingReview {
  name: string;
  handle?: string;
  text: string;
  /** Shown as written, e.g. "4/27/26, 1:51 PM". */
  date?: string;
  avatar?: string;
  reposts?: number;
  likes?: number;
  placeholder?: boolean;
}

const slot = (): LandingReview => ({
  name: "Reviewer name",
  handle: "@handle",
  text: "Their review goes here, in their own words.",
  placeholder: true,
});

export const LANDING_REVIEWS: LandingReview[] = Array.from({ length: 9 }, slot);
