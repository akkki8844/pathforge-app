/**
 * The baseline to apply to a first degree, country by country.
 *
 * These are the minimums the national system sets, not any one university's
 * bar: how the application is made, which school-leaving qualification is
 * expected, which national tests exist, and what proof of language is asked
 * of someone not schooled in it. Each university adds its own grades and
 * conditions on top, and the page always says so and links to its site.
 *
 * Kept deliberately general. A line belongs here only if it is true of the
 * system as a whole and does not change from year to year: no dates that
 * move, no fees, no grade cut-offs.
 */

export interface EntryBaseline {
  /** How and where the application is made. */
  apply: string;
  /** The school-leaving qualification expected. */
  qualification: string;
  /** National or common admissions tests, when there are any. */
  tests?: string;
  /** Proof of the teaching language for applicants not schooled in it. */
  language: string;
  /** Anything else most applicants meet. */
  more?: string[];
}

export const ENTRY_BASELINES: Record<string, EntryBaseline> = {
  "United States": {
    apply: "Through the Common App, the Coalition application or the university's own portal.",
    qualification: "A high school diploma or equivalent, with official transcripts.",
    tests: "SAT or ACT policies differ by university: some require scores, many are test-optional, a few do not consider them.",
    language: "Applicants whose first language is not English usually submit TOEFL, IELTS or Duolingo English Test results.",
    more: ["Selective universities typically ask for essays and recommendation letters from teachers and a school counselor."],
  },
  Canada: {
    apply: "Ontario universities through OUAC; elsewhere usually directly to each university.",
    qualification: "A secondary school diploma or equivalent, with required prerequisite courses for the programme.",
    language: "Proof of English (or French at francophone universities) for applicants not schooled in that language.",
    more: ["Some programmes ask for a supplementary application, portfolio or interview."],
  },
  "United Kingdom": {
    apply: "Through UCAS, with up to five course choices.",
    qualification: "A levels, the IB Diploma or an accepted equivalent, at grades each course sets.",
    tests: "Some courses set their own admissions tests or interviews, notably at Oxford and Cambridge and for medicine.",
    language: "International applicants not schooled in English usually need IELTS or another accepted English test.",
    more: [
      "A personal statement and one reference go with the UCAS application.",
      "Oxford, Cambridge and most medicine, dentistry and veterinary courses close on 15 October, earlier than the rest.",
    ],
  },
  Ireland: {
    apply: "EU applicants through the CAO; most applicants from outside the EU apply directly to the university.",
    qualification: "The Leaving Certificate, scored in CAO points, or an accepted equivalent.",
    language: "Proof of English for applicants not schooled in English.",
  },
  Australia: {
    apply: "Domestic applicants through their state's tertiary admissions centre (UAC, VTAC, QTAC, SATAC or TISC); international applicants usually directly.",
    qualification: "Completion of Year 12 with an ATAR, or an accepted equivalent such as the IB or A levels.",
    language: "IELTS, TOEFL or PTE Academic results for applicants not schooled in English.",
  },
  "New Zealand": {
    apply: "Directly to each university.",
    qualification: "NCEA University Entrance or an accepted equivalent.",
    language: "Proof of English for applicants not schooled in English.",
  },
  India: {
    apply: "Through the national entrance test for the field, then counselling or the university's own process.",
    qualification: "Class 12 from a recognised board (CBSE, CISCE or a state board) with the required subjects.",
    tests: "JEE Main and JEE Advanced for engineering at the IITs and NITs, NEET-UG for medicine, CUET-UG for central and many other universities. Many private universities run their own tests.",
    language: "Teaching is mostly in English; foreign applicants may be asked for proof of English.",
  },
  Germany: {
    apply: "Directly to the university, or through uni-assist for many international applicants.",
    qualification: "A Hochschulzugangsberechtigung: the Abitur or a school-leaving certificate recognised as equivalent.",
    tests: "Applicants whose certificate is not recognised as equivalent may first need a Studienkolleg year and its assessment exam.",
    language: "German-taught programmes ask for TestDaF, DSH or an equivalent; English-taught ones for IELTS or TOEFL.",
  },
  France: {
    apply: "First-year undergraduate places through Parcoursup; many applicants from outside the EU through Etudes en France.",
    qualification: "The baccalaureat or an accepted equivalent.",
    language: "French-taught programmes ask for proof of French, such as the DELF, DALF or TCF.",
  },
  Netherlands: {
    apply: "Through Studielink, then the university's own steps.",
    qualification: "A VWO diploma or equivalent for research universities; HAVO or equivalent for universities of applied sciences.",
    tests: "Programmes with a fixed number of places (numerus fixus) hold their own selection.",
    language: "English-taught programmes ask for IELTS or TOEFL; Dutch-taught ones for proof of Dutch.",
  },
  Switzerland: {
    apply: "Directly to each university.",
    qualification: "The Swiss Matura or a foreign certificate recognised as equivalent; some certificates require an entrance exam.",
    language: "Proof of the teaching language (German, French or Italian) for bachelor's programmes.",
  },
  China: {
    apply: "Domestic students through the gaokao; international students directly to each university.",
    qualification: "A senior secondary school certificate or equivalent.",
    tests: "Some universities hold their own exams or interviews for international applicants.",
    language: "Chinese-taught programmes usually ask for an HSK result; English-taught ones for proof of English.",
  },
  Japan: {
    apply: "Domestic students through the Common Test and each university's own exams; international students through separate admissions.",
    qualification: "Twelve years of schooling or an accepted equivalent.",
    tests: "Many universities ask international applicants for the EJU; English-taught degrees often accept the SAT, IB or A levels instead.",
    language: "Japanese-taught programmes ask for proof of Japanese; English-taught ones for proof of English.",
  },
  "South Korea": {
    apply: "Domestic students mainly through the CSAT (Suneung) and school records; international students through separate admissions.",
    qualification: "A high school diploma or equivalent.",
    language: "Korean-taught programmes usually ask for a TOPIK level; English-taught ones for proof of English.",
  },
  Singapore: {
    apply: "Directly to each university.",
    qualification: "A levels, the IB Diploma, a polytechnic diploma or an accepted international qualification.",
    tests: "Some international qualifications must be accompanied by SAT or ACT scores, and some courses add interviews or aptitude tests.",
    language: "Proof of English for applicants not schooled in English.",
  },
  "Hong Kong": {
    apply: "HKDSE students through JUPAS; others directly to each university.",
    qualification: "The HKDSE or an accepted international qualification.",
    language: "Proof of English for applicants not schooled in English.",
  },
  Italy: {
    apply: "Directly to the university; applicants from outside the EU also pre-enrol through Universitaly.",
    qualification: "A secondary school diploma from at least twelve years of schooling.",
    tests: "Some programmes, including medicine, set entrance tests.",
    language: "Proof of Italian for Italian-taught programmes, or of English for English-taught ones.",
  },
  Spain: {
    apply: "Through the region's university admissions process, or directly for private universities.",
    qualification: "The Bachillerato and the university entrance exam (PAU), or an accredited equivalent.",
    tests: "International qualifications are commonly accredited through UNEDasiss.",
    language: "Proof of Spanish for Spanish-taught programmes.",
  },
  Sweden: {
    apply: "Through universityadmissions.se (antagning.se in Swedish).",
    qualification: "Completed upper secondary education meeting the general entry requirements, plus any subjects the programme specifies.",
    language: "English at the level of Swedish upper secondary English 6, shown by an accepted test or schooling.",
  },
};

export function entryBaseline(country: string): EntryBaseline | null {
  return ENTRY_BASELINES[country] ?? null;
}
