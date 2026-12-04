/**
 * The full-length practice tests.
 *
 * Each test fixes its two Module 1s and its two harder Module 2s. A student
 * who does less well on a Module 1 is routed, as on the real test, to an
 * easier Module 2 -- that one is assembled from the practice bank's easy and
 * medium questions when the sitting starts (see `buildFormExam`), so the fixed
 * content goes where it matters most: the modules every strong student sees.
 *
 * The module question lists start empty and are filled by `loadQuestionBank()`
 * from the database, so the questions are not shipped in the browser bundle.
 */

import type { Question } from "../types";

export interface PracticeForm {
  id: string;
  number: number;
  name: string;
  /** One line on what sets this test apart. */
  blurb: string;
  rw1: Question[];
  rw2: Question[];
  math1: Question[];
  math2: Question[];
}

export const PRACTICE_FORMS: PracticeForm[] = [
  {
    id: "pt1",
    number: 1,
    name: "Practice Test 1",
    blurb: "A balanced first sitting across every domain.",
    rw1: [],
    rw2: [],
    math1: [],
    math2: [],
  },
  {
    id: "pt2",
    number: 2,
    name: "Practice Test 2",
    blurb: "More data: tables, bar graphs and two-line charts.",
    rw1: [],
    rw2: [],
    math1: [],
    math2: [],
  },
  {
    id: "pt3",
    number: 3,
    name: "Practice Test 3",
    blurb: "Heavier on literature, poetry and geometry.",
    rw1: [],
    rw2: [],
    math1: [],
    math2: [],
  },
  {
    id: "pt4",
    number: 4,
    name: "Practice Test 4",
    blurb: "The hardest of the four, for students aiming at 1500 and above.",
    rw1: [],
    rw2: [],
    math1: [],
    math2: [],
  },
];

export function formById(id: string | null | undefined): PracticeForm | undefined {
  return PRACTICE_FORMS.find((f) => f.id === id);
}
