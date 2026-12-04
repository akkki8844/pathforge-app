/*
 * Where colleges are, for the atlas: the globe in the map room and the map in
 * its panel pin the student's own list. A school the table does not know is
 * simply left off the map; nothing is guessed.
 *
 * [name, latitude, longitude, state or country, ...aliases]. Aliases are the
 * ways a list may spell the name, already lowercased and stripped of
 * punctuation (see `norm`).
 */
type Row = [string, number, number, string, ...string[]];

const ROWS: Row[] = [
  ["Stanford University", 37.43, -122.17, "CA", "stanford"],
  ["Massachusetts Institute of Technology", 42.36, -71.09, "MA", "mit"],
  ["Harvard University", 42.38, -71.12, "MA", "harvard"],
  ["Yale University", 41.32, -72.92, "CT", "yale"],
  ["Princeton University", 40.34, -74.66, "NJ", "princeton"],
  ["Columbia University", 40.81, -73.96, "NY", "columbia", "columbia university in the city of new york"],
  ["University of Pennsylvania", 39.95, -75.19, "PA", "upenn", "penn"],
  ["Cornell University", 42.45, -76.47, "NY", "cornell"],
  ["Brown University", 41.83, -71.4, "RI", "brown"],
  ["Dartmouth College", 43.7, -72.29, "NH", "dartmouth"],
  ["Duke University", 36.0, -78.94, "NC", "duke"],
  ["Northwestern University", 42.06, -87.68, "IL", "northwestern"],
  ["University of Chicago", 41.79, -87.6, "IL", "uchicago", "chicago"],
  ["Johns Hopkins University", 39.33, -76.62, "MD", "johns hopkins", "jhu"],
  ["California Institute of Technology", 34.14, -118.13, "CA", "caltech"],
  ["University of California, Los Angeles", 34.07, -118.45, "CA", "ucla", "university of california los angeles"],
  ["University of California, Berkeley", 37.87, -122.26, "CA", "uc berkeley", "berkeley", "university of california berkeley", "cal"],
  ["University of California, San Diego", 32.88, -117.23, "CA", "ucsd", "uc san diego", "university of california san diego"],
  ["University of California, Davis", 38.54, -121.76, "CA", "uc davis", "ucd", "university of california davis"],
  ["University of California, Irvine", 33.64, -117.84, "CA", "uc irvine", "uci", "university of california irvine"],
  ["University of California, Santa Barbara", 34.41, -119.85, "CA", "ucsb", "uc santa barbara", "university of california santa barbara"],
  ["University of California, Santa Cruz", 36.99, -122.06, "CA", "ucsc", "uc santa cruz", "university of california santa cruz"],
  ["University of Southern California", 34.02, -118.29, "CA", "usc"],
  ["Pomona College", 34.1, -117.71, "CA", "pomona"],
  ["Claremont McKenna College", 34.1, -117.71, "CA", "claremont mckenna", "cmc"],
  ["Harvey Mudd College", 34.11, -117.71, "CA", "harvey mudd"],
  ["Santa Clara University", 37.35, -121.94, "CA", "santa clara"],
  ["University of Michigan", 42.28, -83.74, "MI", "umich", "university of michigan ann arbor", "michigan"],
  ["Michigan State University", 42.7, -84.48, "MI", "msu"],
  ["Carnegie Mellon University", 40.44, -79.94, "PA", "cmu", "carnegie mellon"],
  ["University of Pittsburgh", 40.44, -79.96, "PA", "pitt", "pittsburgh"],
  ["Pennsylvania State University", 40.8, -77.86, "PA", "penn state", "psu", "the pennsylvania state university"],
  ["Lehigh University", 40.61, -75.38, "PA", "lehigh"],
  ["Villanova University", 40.03, -75.34, "PA", "villanova"],
  ["Swarthmore College", 39.9, -75.35, "PA", "swarthmore"],
  ["Haverford College", 40.01, -75.3, "PA", "haverford"],
  ["Georgia Institute of Technology", 33.78, -84.4, "GA", "georgia tech", "gatech"],
  ["Emory University", 33.79, -84.32, "GA", "emory"],
  ["University of Georgia", 33.95, -83.38, "GA", "uga"],
  ["University of Texas at Austin", 30.28, -97.73, "TX", "ut austin", "utexas", "university of texas austin"],
  ["Texas A&M University", 30.62, -96.34, "TX", "texas am", "tamu", "texas am university"],
  ["Rice University", 29.72, -95.4, "TX", "rice"],
  ["Southern Methodist University", 32.84, -96.78, "TX", "smu"],
  ["Texas Christian University", 32.71, -97.36, "TX", "tcu"],
  ["Baylor University", 31.55, -97.11, "TX", "baylor"],
  ["University of Texas at Dallas", 32.99, -96.75, "TX", "ut dallas", "utd"],
  ["University of Houston", 29.72, -95.34, "TX", "uh"],
  ["University of Illinois Urbana-Champaign", 40.1, -88.23, "IL", "uiuc", "university of illinois at urbana champaign", "university of illinois urbana champaign", "illinois", "university of illinois"],
  ["Purdue University", 40.42, -86.91, "IN", "purdue", "purdue university west lafayette"],
  ["Indiana University Bloomington", 39.17, -86.52, "IN", "indiana university", "iu bloomington", "indiana"],
  ["University of Notre Dame", 41.71, -86.24, "IN", "notre dame"],
  ["University of Wisconsin-Madison", 43.08, -89.41, "WI", "uw madison", "university of wisconsin madison", "wisconsin"],
  ["University of Minnesota", 44.97, -93.23, "MN", "university of minnesota twin cities", "umn", "minnesota"],
  ["Carleton College", 44.46, -93.15, "MN", "carleton"],
  ["Ohio State University", 40.0, -83.03, "OH", "osu", "the ohio state university", "ohio state"],
  ["Case Western Reserve University", 41.5, -81.61, "OH", "case western", "cwru"],
  ["University of Cincinnati", 39.13, -84.52, "OH", "cincinnati"],
  ["University of Washington", 47.66, -122.3, "WA", "uw", "uw seattle", "university of washington seattle"],
  ["Washington State University", 46.73, -117.18, "WA", "wsu"],
  ["University of Oregon", 44.04, -123.07, "OR", "oregon"],
  ["Oregon State University", 44.56, -123.28, "OR", "oregon state"],
  ["University of Colorado Boulder", 40.01, -105.27, "CO", "cu boulder", "colorado boulder"],
  ["Colorado School of Mines", 39.75, -105.22, "CO", "mines"],
  ["Arizona State University", 33.42, -111.93, "AZ", "asu"],
  ["University of Arizona", 32.23, -110.95, "AZ", "u of a"],
  ["University of Utah", 40.76, -111.84, "UT", "utah"],
  ["University of Virginia", 38.03, -78.51, "VA", "uva"],
  ["Virginia Polytechnic Institute and State University", 37.23, -80.42, "VA", "virginia tech", "vt"],
  ["College of William & Mary", 37.27, -76.71, "VA", "william and mary", "william mary", "w&m"],
  ["University of Richmond", 37.58, -77.54, "VA", "richmond"],
  ["University of North Carolina at Chapel Hill", 35.9, -79.05, "NC", "unc", "unc chapel hill", "university of north carolina chapel hill", "university of north carolina"],
  ["North Carolina State University", 35.78, -78.68, "NC", "nc state", "ncsu"],
  ["Wake Forest University", 36.13, -80.28, "NC", "wake forest"],
  ["Clemson University", 34.68, -82.84, "SC", "clemson"],
  ["University of South Carolina", 33.99, -81.03, "SC", "usc columbia"],
  ["Vanderbilt University", 36.14, -86.8, "TN", "vanderbilt"],
  ["University of Tennessee, Knoxville", 35.95, -83.93, "TN", "university of tennessee", "utk"],
  ["University of Florida", 29.64, -82.35, "FL", "uf", "florida"],
  ["Florida State University", 30.44, -84.3, "FL", "fsu"],
  ["University of Miami", 25.72, -80.28, "FL", "miami", "the u"],
  ["Tulane University", 29.94, -90.12, "LA", "tulane"],
  ["Louisiana State University", 30.41, -91.18, "LA", "lsu"],
  ["Auburn University", 32.6, -85.49, "AL", "auburn"],
  ["University of Alabama", 33.21, -87.54, "AL", "alabama"],
  ["University of Maryland, College Park", 38.99, -76.94, "MD", "umd", "university of maryland", "maryland"],
  ["Georgetown University", 38.91, -77.07, "DC", "georgetown"],
  ["George Washington University", 38.9, -77.05, "DC", "gwu", "george washington"],
  ["American University", 38.94, -77.09, "DC", "american"],
  ["University of Delaware", 39.68, -75.75, "DE", "udel", "delaware"],
  ["Rutgers University", 40.5, -74.45, "NJ", "rutgers", "rutgers new brunswick", "rutgers university new brunswick"],
  ["New York University", 40.73, -74.0, "NY", "nyu"],
  ["Fordham University", 40.86, -73.89, "NY", "fordham"],
  ["Stony Brook University", 40.91, -73.12, "NY", "stony brook"],
  ["Binghamton University", 42.09, -75.97, "NY", "binghamton", "suny binghamton"],
  ["University at Buffalo", 43.0, -78.79, "NY", "buffalo", "suny buffalo"],
  ["Syracuse University", 43.04, -76.14, "NY", "syracuse"],
  ["University of Rochester", 43.13, -77.63, "NY", "rochester"],
  ["Rensselaer Polytechnic Institute", 42.73, -73.68, "NY", "rpi", "rensselaer"],
  ["Boston University", 42.35, -71.11, "MA", "bu"],
  ["Boston College", 42.34, -71.17, "MA", "bc"],
  ["Northeastern University", 42.34, -71.09, "MA", "northeastern"],
  ["Tufts University", 42.41, -71.12, "MA", "tufts"],
  ["Brandeis University", 42.37, -71.26, "MA", "brandeis"],
  ["Wellesley College", 42.29, -71.31, "MA", "wellesley"],
  ["Williams College", 42.71, -73.2, "MA", "williams"],
  ["Amherst College", 42.37, -72.52, "MA", "amherst"],
  ["University of Massachusetts Amherst", 42.39, -72.53, "MA", "umass amherst", "umass", "university of massachusetts"],
  ["Worcester Polytechnic Institute", 42.27, -71.81, "MA", "wpi"],
  ["University of Connecticut", 41.81, -72.25, "CT", "uconn"],
  ["University of Vermont", 44.48, -73.2, "VT", "uvm", "vermont"],
  ["Middlebury College", 44.01, -73.18, "VT", "middlebury"],
  ["Bowdoin College", 43.91, -69.96, "ME", "bowdoin"],
  ["University of New Hampshire", 43.13, -70.93, "NH", "unh"],
  ["University of Iowa", 41.66, -91.53, "IA", "iowa"],
  ["Iowa State University", 42.03, -93.65, "IA", "iowa state"],
  ["University of Kansas", 38.95, -95.26, "KS", "ku", "kansas"],
  ["University of Missouri", 38.94, -92.33, "MO", "mizzou", "missouri"],
  ["Washington University in St. Louis", 38.65, -90.31, "MO", "wustl", "washington university", "washu", "washington university in st louis"],
  ["University of Nebraska-Lincoln", 40.82, -96.7, "NE", "nebraska", "university of nebraska lincoln"],
  ["University of Oklahoma", 35.21, -97.45, "OK", "ou", "oklahoma"],
  ["University of Arkansas", 36.07, -94.17, "AR", "arkansas"],
  ["University of Kentucky", 38.03, -84.5, "KY", "kentucky", "uk"],
  ["University of Hawaii at Manoa", 21.3, -157.82, "HI", "uh manoa", "hawaii"],
  ["University of New Mexico", 35.08, -106.62, "NM", "unm"],
  ["University of Nevada, Las Vegas", 36.11, -115.14, "NV", "unlv"],
  ["University of Toronto", 43.66, -79.4, "CA", "uoft", "u of t", "toronto"],
  ["McGill University", 45.5, -73.58, "CA", "mcgill"],
  ["University of British Columbia", 49.26, -123.25, "CA", "ubc"],
  ["University of Waterloo", 43.47, -80.54, "CA", "waterloo"],
  ["University of Oxford", 51.75, -1.25, "UK", "oxford"],
  ["University of Cambridge", 52.2, 0.12, "UK", "cambridge"],
  ["Imperial College London", 51.5, -0.18, "UK", "imperial"],
  ["London School of Economics", 51.51, -0.12, "UK", "lse", "london school of economics and political science"],
  ["University College London", 51.52, -0.13, "UK", "ucl"],
  ["University of Edinburgh", 55.94, -3.19, "UK", "edinburgh"],
  ["ETH Zurich", 47.38, 8.55, "CH", "eth", "eth zurich"],
  ["National University of Singapore", 1.3, 103.78, "SG", "nus"],
  ["Nanyang Technological University", 1.35, 103.68, "SG", "ntu"],
  ["University of Hong Kong", 22.28, 114.14, "HK", "hku"],
  ["University of Melbourne", -37.8, 144.96, "AU", "melbourne"],
  ["University of Sydney", -33.89, 151.19, "AU", "sydney"],
  ["Indian Institute of Technology Bombay", 19.13, 72.91, "IN", "iit bombay", "iitb"],
  ["Indian Institute of Technology Delhi", 28.55, 77.19, "IN", "iit delhi", "iitd"],
  ["Ashoka University", 28.95, 77.1, "IN", "ashoka"],
];

/** Lowercase, `&` as "and", no punctuation, single spaces, no leading "the". */
export function norm(s: string) {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");
}

export type Campus = { name: string; lat: number; lon: number; region: string };

const INDEX = new Map<string, Campus>();
for (const [name, lat, lon, region, ...aliases] of ROWS) {
  const c: Campus = { name, lat, lon, region };
  for (const key of [name, ...aliases]) INDEX.set(norm(key), c);
}

/** The campus a name refers to, or undefined if the table has never heard of it. */
export function findCampus(name: string): Campus | undefined {
  return INDEX.get(norm(name));
}
