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
 * system as a whole: no dates that move and no grade cut-offs. The one
 * exception is tuition, where the country sets it: those lines name the
 * academic year, link the official source and were checked on TUITION_CHECKED;
 * refresh them each year when the new fee levels are published.
 */

export const TUITION_CHECKED = "2026-12-04";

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
  /** What a first degree costs in tuition, as the national system sets it. */
  tuition?: string;
  /** Where the tuition line comes from. */
  tuitionSource?: { label: string; href: string };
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
    tuition: "Set by each university, within rules of its province. International students pay considerably more than Canadian citizens and permanent residents; the university's fees page lists both.",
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
    tuition: "In England, fees for UK (home) students are capped at 9,790 pounds a year for 2026-27 at universities with a Teaching Excellence Framework award (9,525 pounds without one). Scotland, Wales and Northern Ireland set their own fees for their students. International students pay fees each university sets.",
    tuitionSource: { label: "Office for Students: fee limits", href: "https://www.officeforstudents.org.uk/for-providers/equality-of-opportunity/access-and-participation-plans/fee-limits/" },
  },
  Ireland: {
    apply: "EU applicants through the CAO; most applicants from outside the EU apply directly to the university.",
    qualification: "The Leaving Certificate, scored in CAO points, or an accepted equivalent.",
    language: "Proof of English for applicants not schooled in English.",
    tuition: "Students who qualify for the Free Fees Initiative pay no tuition, only the student contribution charge: 2,350 euros for 2026-27 after the Budget 2027 cut. Students from outside the EU pay fees set by each university.",
    tuitionSource: { label: "Trinity College Dublin: Budget 2027 and the student contribution", href: "https://www.tcd.ie/academicregistry/fees-and-payments/budget/" },
  },
  Australia: {
    apply: "Domestic applicants through their state's tertiary admissions centre (UAC, VTAC, QTAC, SATAC or TISC); international applicants usually directly.",
    qualification: "Completion of Year 12 with an ATAR, or an accepted equivalent such as the IB or A levels.",
    language: "IELTS, TOEFL or PTE Academic results for applicants not schooled in English.",
    tuition: "Set by each university. Australian citizens usually study in a Commonwealth supported place and pay a student contribution set by the government; international students pay full fees, listed for each course.",
  },
  "New Zealand": {
    apply: "Directly to each university.",
    qualification: "NCEA University Entrance or an accepted equivalent.",
    language: "Proof of English for applicants not schooled in English.",
    tuition: "Set by each university; international students pay full international fees, listed for each programme.",
  },
  India: {
    apply: "Through the national entrance test for the field, then counselling or the university's own process.",
    qualification: "Class 12 from a recognised board (CBSE, CISCE or a state board) with the required subjects.",
    tests: "JEE Main and JEE Advanced for engineering at the IITs and NITs, NEET-UG for medicine, CUET-UG for central and many other universities. Many private universities run their own tests.",
    language: "Teaching is mostly in English; foreign applicants may be asked for proof of English.",
    tuition: "Set by each institution. Government institutions generally charge far less than private universities; fees and any concessions are in each institution's prospectus.",
  },
  Germany: {
    apply: "Directly to the university, or through uni-assist for many international applicants.",
    qualification: "A Hochschulzugangsberechtigung: the Abitur or a school-leaving certificate recognised as equivalent.",
    tests: "Applicants whose certificate is not recognised as equivalent may first need a Studienkolleg year and its assessment exam.",
    language: "German-taught programmes ask for TestDaF, DSH or an equivalent; English-taught ones for IELTS or TOEFL.",
    tuition: "Public universities charge no general tuition, apart from 1,500 euros per semester in Baden-Wurttemberg for students from outside the EU and EEA. Every student pays a semester fee for administration and student services (often with a transport ticket). Some universities set their own fees for international students, so check the university.",
    tuitionSource: { label: "Deutsches Studierendenwerk: tuition fees", href: "https://www.studierendenwerke.de/en/topics/student-finance/costs-of-study/tuition-fees" },
  },
  France: {
    apply: "First-year undergraduate places through Parcoursup; many applicants from outside the EU through Etudes en France.",
    qualification: "The baccalaureat or an accepted equivalent.",
    language: "French-taught programmes ask for proof of French, such as the DELF, DALF or TCF.",
    tuition: "Public universities charge national fees. For 2026-27: 178 euros a year for a bachelor's (licence) for EU, EEA and Swiss students, and 2,902 euros for most other international students, whom a university may exempt. Grandes ecoles and private schools set their own fees.",
    tuitionSource: { label: "Service-Public.fr: tuition fees for international students, 2026-27", href: "https://www.service-public.gouv.fr/particuliers/actualites/A18927?lang=en" },
  },
  Netherlands: {
    apply: "Through Studielink, then the university's own steps.",
    qualification: "A VWO diploma or equivalent for research universities; HAVO or equivalent for universities of applied sciences.",
    tests: "Programmes with a fixed number of places (numerus fixus) hold their own selection.",
    language: "English-taught programmes ask for IELTS or TOEFL; Dutch-taught ones for proof of Dutch.",
    tuition: "Students from the EU and EEA generally pay the statutory fee, 2,694 euros for 2026-27. Students who do not qualify pay an institutional fee that each university sets, never lower than the statutory fee.",
    tuitionSource: { label: "Rijksoverheid: hoogte van het collegegeld", href: "https://www.rijksoverheid.nl/onderwerpen/hoger-onderwijs/vraag-en-antwoord/hoogte-van-het-collegegeld-hogeschool-universiteit" },
  },
  Switzerland: {
    apply: "Directly to each university.",
    qualification: "The Swiss Matura or a foreign certificate recognised as equivalent; some certificates require an entrance exam.",
    language: "Proof of the teaching language (German, French or Italian) for bachelor's programmes.",
    tuition: "Set by each university, and modest at the public universities; some charge international students more.",
  },
  China: {
    apply: "Domestic students through the gaokao; international students directly to each university.",
    qualification: "A senior secondary school certificate or equivalent.",
    tests: "Some universities hold their own exams or interviews for international applicants.",
    language: "Chinese-taught programmes usually ask for an HSK result; English-taught ones for proof of English.",
    tuition: "Set by each university; fees for international students are published with each programme.",
  },
  Japan: {
    apply: "Domestic students through the Common Test and each university's own exams; international students through separate admissions.",
    qualification: "Twelve years of schooling or an accepted equivalent.",
    tests: "Many universities ask international applicants for the EJU; English-taught degrees often accept the SAT, IB or A levels instead.",
    language: "Japanese-taught programmes ask for proof of Japanese; English-taught ones for proof of English.",
    tuition: "National universities charge around the government standard of 535,800 yen a year, plus a 282,000 yen admission fee; some now charge more for new students. Public and private universities set their own fees.",
    tuitionSource: { label: "Iwate University: tuition and fees (a national university at the standard rate)", href: "https://www.iwate-u.ac.jp/iuic/english/international-students/campus-life/tuition.html" },
  },
  "South Korea": {
    apply: "Domestic students mainly through the CSAT (Suneung) and school records; international students through separate admissions.",
    qualification: "A high school diploma or equivalent.",
    language: "Korean-taught programmes usually ask for a TOPIK level; English-taught ones for proof of English.",
    tuition: "Set by each university and programme; published in each university's admissions guide.",
  },
  Singapore: {
    apply: "Directly to each university.",
    qualification: "A levels, the IB Diploma, a polytechnic diploma or an accepted international qualification.",
    tests: "Some international qualifications must be accompanied by SAT or ACT scores, and some courses add interviews or aptitude tests.",
    language: "Proof of English for applicants not schooled in English.",
    tuition: "Set by each university. The government's Tuition Grant lowers fees for international students who agree to work in Singapore for three years after graduating.",
  },
  "Hong Kong": {
    apply: "HKDSE students through JUPAS; others directly to each university.",
    qualification: "The HKDSE or an accepted international qualification.",
    language: "Proof of English for applicants not schooled in English.",
    tuition: "Local students on government-funded programmes pay a set fee; non-local students pay higher fees set by each university.",
  },
  Italy: {
    apply: "Directly to the university; applicants from outside the EU also pre-enrol through Universitaly.",
    qualification: "A secondary school diploma from at least twelve years of schooling.",
    tests: "Some programmes, including medicine, set entrance tests.",
    language: "Proof of Italian for Italian-taught programmes, or of English for English-taught ones.",
    tuition: "Public universities scale fees to family income (the ISEE), with no fee for lower incomes; international students' fees depend on the university. Private universities set their own.",
  },
  Spain: {
    apply: "Through the region's university admissions process, or directly for private universities.",
    qualification: "The Bachillerato and the university entrance exam (PAU), or an accredited equivalent.",
    tests: "International qualifications are commonly accredited through UNEDasiss.",
    language: "Proof of Spanish for Spanish-taught programmes.",
    tuition: "Public universities charge a price per credit set each year by the regional government; private universities set their own fees.",
  },
  Sweden: {
    apply: "Through universityadmissions.se (antagning.se in Swedish).",
    qualification: "Completed upper secondary education meeting the general entry requirements, plus any subjects the programme specifies.",
    language: "English at the level of Swedish upper secondary English 6, shown by an accepted test or schooling.",
    tuition: "No tuition for EU, EEA and Swiss citizens. Others pay an application fee of 900 kronor and tuition set per programme, from about 80,000 to 320,000 kronor a year (around 160,000 on average).",
    tuitionSource: { label: "Study in Sweden: tuition fees", href: "https://studyinsweden.se/plan-your-studies/tuition-fees/" },
  },
};

export function entryBaseline(country: string): EntryBaseline | null {
  return ENTRY_BASELINES[country] ?? null;
}
