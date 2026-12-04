/**
 * Ready-made characters, offered in Settings for anyone who would rather pick
 * than build. Each one is a complete AvatarConfig, so choosing a preset and
 * then opening the editor starts from that character rather than from blank.
 *
 * Indices refer to the option lists in `schema.ts`. The comment on each line
 * names the main choices so a reader does not have to count list positions.
 */

import { DEFAULT_AVATAR, type AvatarConfig } from "./schema";

export interface AvatarPreset {
  id: string;
  name: string;
  config: AvatarConfig;
}

const p = (id: string, name: string, c: Partial<AvatarConfig>): AvatarPreset => ({
  id,
  name,
  config: { ...DEFAULT_AVATAR, ...c },
});

export const AVATAR_PRESETS: AvatarPreset[] = [
  // Side part, round glasses, grad cap and gown, confetti.
  p("valedictorian", "Valedictorian", { skin: 2, face: 1, eyes: 0, eyeColor: 4, brows: 0, nose: 0, mouth: 0, hair: 3, hairColor: 3, glasses: 1, glassesColor: 13, headwear: 6, headwearColor: 12, outfit: 10, outfitColor: 12, bg: 0, bgPattern: 3, build: 0, bottoms: 5, bottomsColor: 3, shoes: 4, shoesColor: 1, bag: 4, bagColor: 16, pose: 3 }),
  // Buzz cut, game-day eye black, headband, jersey.
  p("captain", "Team captain", { skin: 7, face: 2, eyes: 9, eyeColor: 0, brows: 6, nose: 4, mouth: 3, hair: 1, hairColor: 0, headwear: 8, headwearColor: 0, marks: 6, outfit: 9, outfitColor: 0, bg: 11, bgPattern: 1, build: 2, bottoms: 3, bottomsColor: 3, shoes: 5, shoesColor: 7, bag: 0, bagColor: 8, pose: 5 }),
  // Ginger top bun, bold frames, freckles, lab coat, at the chalkboard.
  p("scientist", "Lab partner", { skin: 4, face: 3, eyes: 6, eyeColor: 3, brows: 2, nose: 5, mouth: 0, hair: 15, hairColor: 6, glasses: 3, glassesColor: 8, earrings: 1, marks: 2, outfit: 13, outfitColor: 7, bg: 18, bgPattern: 12, build: 0, bottoms: 1, bottomsColor: 7, shoes: 0, shoesColor: 0, bag: 4, bagColor: 8, pose: 7 }),
  // Curtains, beanie, bandage, hoodie, hands in pockets.
  p("skater", "Skater", { skin: 3, face: 4, eyes: 3, eyeColor: 2, brows: 0, nose: 1, mouth: 4, hair: 9, hairColor: 7, headwear: 1, headwearColor: 5, earrings: 2, marks: 4, outfit: 1, outfitColor: 15, bg: 9, bgPattern: 0, build: 0, bottoms: 6, bottomsColor: 9, shoes: 1, shoesColor: 1, bag: 0, bagColor: 8, pose: 10 }),
  // Violet curls, beret, stripes, sparkles.
  p("artist", "Artist", { skin: 6, face: 0, eyes: 2, eyeColor: 6, brows: 0, nose: 2, mouth: 8, hair: 21, hairColor: 13, headwear: 12, headwearColor: 0, earrings: 3, marks: 1, outfit: 11, outfitColor: 13, bg: 1, bgPattern: 5, build: 1, bottoms: 8, bottomsColor: 3, shoes: 7, shoesColor: 7, bag: 2, bagColor: 14 }),
  // Quiff, square glasses, headphones, hoodie.
  p("coder", "Coder", { skin: 1, face: 2, eyes: 0, eyeColor: 5, brows: 1, nose: 3, mouth: 3, hair: 4, hairColor: 0, facialHair: 1, glasses: 2, glassesColor: 13, headwear: 7, headwearColor: 9, outfit: 1, outfitColor: 13, bg: 6, bgPattern: 2, build: 0, bottoms: 2, bottomsColor: 4, shoes: 5, shoesColor: 1, bag: 1, bagColor: 13 }),
  // Braids, pearls, berry lips, blazer.
  p("debater", "Debate champ", { skin: 9, face: 1, eyes: 1, eyeColor: 0, brows: 2, nose: 0, mouth: 11, hair: 18, hairColor: 0, earrings: 5, outfit: 4, outfitColor: 12, bg: 4, bgPattern: 4, lips: 3, eyeshadow: 2, build: 3, bottoms: 4, bottomsColor: 8, shoes: 2, shoesColor: 1, bag: 4, bagColor: 12, pose: 2 }),
  // Locs, shades, goatee, denim jacket.
  p("musician", "Musician", { skin: 5, face: 6, eyes: 8, eyeColor: 1, brows: 8, nose: 1, mouth: 3, hair: 19, hairColor: 2, facialHair: 3, glasses: 6, glassesColor: 13, earrings: 3, outfit: 6, outfitColor: 19, bg: 7, bgPattern: 1, piercing: 1, build: 0, bottoms: 9, bottomsColor: 3, shoes: 3, shoesColor: 2, bag: 0, bagColor: 8 }),
  // Ginger bob, round glasses, freckles, sweater, in the library, lost in thought.
  p("bookworm", "Bookworm", { skin: 0, face: 0, eyes: 2, eyeColor: 4, brows: 5, nose: 5, mouth: 0, hair: 12, hairColor: 6, glasses: 1, glassesColor: 16, marks: 2, outfit: 12, outfitColor: 17, bg: 14, bgPattern: 11, build: 1, bottoms: 7, bottomsColor: 12, shoes: 7, shoesColor: 1, bag: 4, bagColor: 17, pose: 9 }),
  // Hijab, lashes, puffer, sparkles.
  p("trailblazer", "Trailblazer", { skin: 5, face: 1, eyes: 6, eyeColor: 0, brows: 0, nose: 0, mouth: 1, headwear: 13, headwearColor: 10, marks: 1, outfit: 7, outfitColor: 3, bg: 3, bgPattern: 5, lips: 1, eyeshadow: 6, build: 0, bottoms: 8, bottomsColor: 7, shoes: 3, shoesColor: 3, bag: 1, bagColor: 21 }),
  // Slicked back, beard, bold frames, turtleneck, thumbs up.
  p("founder", "Founder", { skin: 8, face: 2, eyes: 0, eyeColor: 0, brows: 1, nose: 4, mouth: 0, hair: 23, hairColor: 0, facialHair: 4, glasses: 3, glassesColor: 13, outfit: 5, outfitColor: 13, bg: 2, bgPattern: 4, build: 0, bottoms: 5, bottomsColor: 3, shoes: 4, shoesColor: 1, bag: 0, bagColor: 8, pose: 7 }),
  // Pink space buns, heart shades, star sticker, overalls.
  p("sunshine", "Sunshine", { skin: 2, face: 3, eyes: 4, eyeColor: 1, brows: 3, nose: 0, mouth: 2, hair: 16, hairColor: 12, glasses: 7, glassesColor: 11, earrings: 6, marks: 5, outfit: 8, outfitColor: 19, bg: 0, bgPattern: 3, build: 0, bottoms: 0, bottomsColor: 1, shoes: 8, shoesColor: 8, bag: 0, bagColor: 8, pose: 4 }),
  // Blonde ponytail, sun visor, jersey.
  p("runner", "Runner", { skin: 3, face: 0, eyes: 0, eyeColor: 4, brows: 0, nose: 5, mouth: 0, hair: 14, hairColor: 8, headwear: 16, headwearColor: 11, outfit: 9, outfitColor: 6, bg: 10, bgPattern: 6, build: 2, bottoms: 3, bottomsColor: 14, shoes: 5, shoesColor: 10, bag: 0, bagColor: 8 }),
  // Afro, crown, starry eyes, varsity.
  p("royal", "Royalty", { skin: 6, face: 5, eyes: 7, eyeColor: 7, brows: 0, nose: 2, mouth: 1, hair: 6, hairColor: 1, headwear: 9, headwearColor: 9, earrings: 3, marks: 1, outfit: 2, outfitColor: 9, bg: 15, bgPattern: 5, build: 0, bottoms: 0, bottomsColor: 0, shoes: 1, shoesColor: 11, bag: 0, bagColor: 8, pose: 3 }),
  // Electric blue spikes, visor shades, hoodie.
  p("gamer", "Gamer", { skin: 2, face: 0, eyes: 9, eyeColor: 3, brows: 6, nose: 0, mouth: 6, hair: 8, hairColor: 14, glasses: 9, glassesColor: 7, outfit: 1, outfitColor: 4, bg: 13, bgPattern: 2, hairDye: 1, hairDyeColor: 16, build: 0, bottoms: 2, bottomsColor: 3, shoes: 6, shoesColor: 1, bag: 1, bagColor: 6 }),
  // Lilac waves, flower crown, sweater.
  p("dreamer", "Dreamer", { skin: 1, face: 1, eyes: 3, eyeColor: 7, brows: 0, nose: 5, mouth: 0, hair: 11, hairColor: 18, headwear: 10, headwearColor: 11, earrings: 5, marks: 1, outfit: 12, outfitColor: 14, bg: 4, bgPattern: 5, eyeshadow: 3, lips: 8, build: 3, bottoms: 11, bottomsColor: 16, shoes: 7, shoesColor: 0, bag: 0, bagColor: 8 }),
  // Man bun, beard, bucket hat, puffer, out on the quad.
  p("explorer", "Explorer", { skin: 7, face: 4, eyes: 0, eyeColor: 2, brows: 7, nose: 1, mouth: 0, hair: 20, hairColor: 3, facialHair: 4, headwear: 5, headwearColor: 17, outfit: 7, outfitColor: 1, bg: 2, bgPattern: 13, build: 4, bottoms: 6, bottomsColor: 6, shoes: 3, shoesColor: 2, bag: 1, bagColor: 17 }),
  // Ginger curls, star shades, backwards cap, gap tooth.
  p("clown", "Class clown", { skin: 3, face: 0, eyes: 5, eyeColor: 2, brows: 3, nose: 2, mouth: 10, hair: 5, hairColor: 6, glasses: 8, glassesColor: 3, headwear: 4, headwearColor: 0, marks: 2, outfit: 0, outfitColor: 2, bg: 7, bgPattern: 3, build: 0, bottoms: 3, bottomsColor: 15, shoes: 1, shoesColor: 7, bag: 0, bagColor: 8 }),
  // Turban, beard, tweed jacket, namaste, in the library.
  p("mentor", "Mentor", { skin: 6, face: 2, eyes: 0, eyeColor: 0, brows: 1, nose: 3, mouth: 0, hair: 2, hairColor: 0, facialHair: 4, headwear: 14, headwearColor: 8, outfit: 28, outfitColor: 18, bg: 12, bgPattern: 11, build: 4, bottoms: 5, bottomsColor: 8, shoes: 4, shoesColor: 2, bag: 4, bagColor: 16, pose: 8 }),
  // Black pixie, cat ears, stripes.
  p("catperson", "Cat person", { skin: 0, face: 3, eyes: 6, eyeColor: 3, brows: 2, nose: 5, mouth: 8, hair: 13, hairColor: 0, headwear: 11, headwearColor: 13, earrings: 2, marks: 3, outfit: 11, outfitColor: 0, bg: 1, bgPattern: 2, lips: 2, piercing: 7, build: 0, bottoms: 10, bottomsColor: 3, shoes: 2, shoesColor: 1, bag: 0, bagColor: 8 }),
  // Twists, aviators, denim, sunburst, hands in pockets.
  p("chill", "Chill senior", { skin: 8, face: 0, eyes: 3, eyeColor: 1, brows: 6, nose: 4, mouth: 4, hair: 22, hairColor: 0, facialHair: 1, glasses: 5, glassesColor: 2, earrings: 2, outfit: 6, outfitColor: 19, bg: 11, bgPattern: 1, build: 4, bottoms: 1, bottomsColor: 6, shoes: 0, shoesColor: 0, bag: 0, bagColor: 8, pose: 10 }),
  // Blonde pigtails, halo, pink sweater.
  p("angel", "Angel", { skin: 2, face: 1, eyes: 2, eyeColor: 4, brows: 0, nose: 0, mouth: 0, hair: 17, hairColor: 8, headwear: 15, marks: 1, outfit: 12, outfitColor: 11, bg: 2, bgPattern: 5, build: 0, bottoms: 4, bottomsColor: 14, shoes: 7, shoesColor: 8, bag: 0, bagColor: 8 }),
  // Quiff under a cap, varsity jacket.
  p("varsity", "Varsity", { skin: 5, face: 2, eyes: 0, eyeColor: 1, brows: 1, nose: 0, mouth: 1, hair: 4, hairColor: 2, headwear: 3, headwearColor: 12, outfit: 2, outfitColor: 0, bg: 6, bgPattern: 1, build: 2, bottoms: 0, bottomsColor: 0, shoes: 1, shoesColor: 0, bag: 1, bagColor: 0, pose: 1 }),
  // Teal shag, round gold glasses, turtleneck, midnight.
  p("nightowl", "Night owl", { skin: 4, face: 6, eyes: 10, eyeColor: 0, brows: 0, nose: 5, mouth: 3, hair: 24, hairColor: 15, glasses: 1, glassesColor: 2, earrings: 4, outfit: 5, outfitColor: 13, bg: 12, bgPattern: 5, lips: 6, piercing: 2, build: 0, bottoms: 8, bottomsColor: 3, shoes: 3, shoesColor: 1, bag: 0, bagColor: 8 }),
  // Black shag with cherry ombre, smoky eyes, brow bar, choker.
  p("rockstar", "Rockstar", { skin: 1, face: 1, eyes: 3, eyeColor: 3, brows: 4, nose: 3, mouth: 3, hair: 24, hairColor: 0, hairDye: 2, hairDyeColor: 17, eyeshadow: 8, lips: 7, piercing: 4, earrings: 9, outfit: 19, outfitColor: 13, neck: 8, neckColor: 13, bg: 13, bgPattern: 10, build: 1, bottoms: 9, bottomsColor: 3, shoes: 3, shoesColor: 1, bag: 0, bagColor: 8, pose: 4 }),
  // Chestnut waves with blonde tips, lashes, gold hoops, cardigan.
  p("influencer", "Influencer", { skin: 4, face: 1, eyes: 6, eyeColor: 2, brows: 2, nose: 5, mouth: 11, hair: 11, hairColor: 4, hairDye: 1, hairDyeColor: 8, eyeshadow: 1, lips: 1, earrings: 3, neck: 7, marks: 9, outfit: 17, outfitColor: 20, bg: 10, bgPattern: 7, build: 3, bottoms: 0, bottomsColor: 2, shoes: 8, shoesColor: 0, bag: 3, bagColor: 18, pose: 2 }),
  // Cornrows, headband, gold chain, track jacket, flexing.
  p("athlete", "Athlete", { skin: 8, face: 2, eyes: 9, eyeColor: 0, brows: 6, nose: 4, mouth: 0, hair: 29, hairColor: 0, headwear: 8, headwearColor: 3, earrings: 1, neck: 1, outfit: 16, outfitColor: 0, bg: 7, bgPattern: 1, build: 2, bottoms: 2, bottomsColor: 3, shoes: 5, shoesColor: 0, bag: 0, bagColor: 8, pose: 6 }),
  // Violet high pony with teal streaks, gaming headset, graphic tee.
  p("streamer", "Streamer", { skin: 3, face: 3, eyes: 1, eyeColor: 7, brows: 2, nose: 0, mouth: 8, hair: 27, hairColor: 13, hairDye: 3, hairDyeColor: 15, headwear: 22, headwearColor: 9, eyeshadow: 4, lips: 8, piercing: 1, outfit: 18, outfitColor: 13, bg: 12, bgPattern: 8, build: 0, bottoms: 6, bottomsColor: 4, shoes: 1, shoesColor: 12, bag: 0, bagColor: 8 }),
  // Auburn side braid, retro tint, scarf, flannel, on the quad.
  p("poet", "Poet", { skin: 1, face: 4, eyes: 3, eyeColor: 3, brows: 0, nose: 1, mouth: 4, hair: 30, hairColor: 5, glasses: 11, glassesColor: 16, eyeshadow: 2, lips: 6, outfit: 15, outfitColor: 17, neck: 5, neckColor: 16, bg: 5, bgPattern: 13, build: 3, bottoms: 11, bottomsColor: 10, shoes: 3, shoesColor: 2, bag: 2, bagColor: 18 }),
  // Blonde waves going mint, shades, freckles, tank top.
  p("surfer", "Surfer", { skin: 4, face: 0, eyes: 0, eyeColor: 4, brows: 0, nose: 1, mouth: 1, hair: 10, hairColor: 8, hairDye: 2, hairDyeColor: 19, glasses: 6, glassesColor: 3, marks: 2, outfit: 19, outfitColor: 6, bg: 8, bgPattern: 6, build: 0, bottoms: 3, bottomsColor: 9, shoes: 6, shoesColor: 10, bag: 0, bagColor: 8 }),
  // Bubblegum mohawk, septum ring, black lips, denim.
  p("punk", "Punk", { skin: 0, face: 2, eyes: 9, eyeColor: 3, brows: 4, nose: 3, mouth: 3, hair: 7, hairColor: 12, piercing: 3, earrings: 4, eyeshadow: 8, lips: 10, outfit: 6, outfitColor: 13, neck: 1, bg: 9, bgPattern: 9, build: 0, bottoms: 9, bottomsColor: 3, shoes: 3, shoesColor: 4, bag: 0, bagColor: 8 }),
  // Bantu knots, tiara, gem drops, pearls, gold shimmer.
  p("prom", "Prom night", { skin: 9, face: 1, eyes: 6, eyeColor: 0, brows: 2, nose: 0, mouth: 0, hair: 28, hairColor: 0, headwear: 18, earrings: 7, neck: 2, eyeshadow: 6, lips: 2, outfit: 4, outfitColor: 9, bg: 15, bgPattern: 5, build: 0, bottoms: 11, bottomsColor: 11, shoes: 8, shoesColor: 0, bag: 0, bagColor: 8 }),
];
