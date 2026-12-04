// Where each picture in public/images/fields came from. Every one is public
// domain or CC0: NASA, the Smithsonian, and the Art Institute of Chicago and
// Cleveland Museum of Art open-access collections.
export interface PhotoCredit {
  title: string;
  by: string;
  source: string;
  page: string;
}

export const PHOTO_CREDITS: Record<string, PhotoCredit> = {
 "accounting": {
  "title": "Computers calculating data from teh Ames 16 Foot Wind Tunnel.",
  "by": "ARC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/ARC-1943-AAL-4960"
 },
 "aerospace": {
  "title": "ARC-1944-AAL-5862",
  "by": "ARC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/ARC-1944-AAL-5862"
 },
 "ai": {
  "title": "ROBOTS TO ROCKET CITY",
  "by": "MSFC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/MSFC-1600352"
 },
 "architecture": {
  "title": "Stewart\u2013Bentley Building, Chicago, Illinois, Elevation and Exterior Wall Section",
  "by": "Carter, Drake and Wight (American, 1871\u20131873) John Wellborn Root (American, 1850\u20131891) Peter Bonnett Wight (American, 1838\u20131925)",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/90267"
 },
 "astronomy": {
  "title": "Hubble's Megamaser Galaxy",
  "by": "GSFC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/GSFC_20171208_Archive_e000001"
 },
 "biology": {
  "title": "CSI: Chemistry Space Investigation",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20210707-PH-FMX01_0146"
 },
 "medicine": {
  "title": "Expedition 11 Launch Day",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/20050415_exp11_35"
 },
 "chemistry": {
  "title": "CSI: Chemistry Space Investigation",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20210707-PH-FMX01_0262"
 },
 "chemistry2": {
  "title": "CSI: Chemistry Space Investigation",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20210707-PH-FMX01_0247"
 },
 "chemistry3": {
  "title": "CSI: Chemistry Space Investigation",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20210707-PH-FMX01_0020"
 },
 "civil": {
  "title": "Indian River Bridge Opening Ceremony",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20230609-PH-JBS01-0165"
 },
 "environment": {
  "title": "STEReO Field Testing",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/NHQ202105040024"
 },
 "environment2": {
  "title": "TTBW-90-aerial-forest-16x9-2-no-logo",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/TTBW-90-aerial-forest-16x9-2-no-logo"
 },
 "geography": {
  "title": "OSTM/Jason-2 and Jason-1 Tandem Mission View of the Gulf Stream",
  "by": "JPL",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/PIA11997"
 },
 "geology": {
  "title": "Artemis II Crew geology training in Iceland - jsc2024e055200",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/jsc2024e055200"
 },
 "industrial": {
  "title": "ADVANCED MANUFACTURING TEAM",
  "by": "MSFC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/MSFC-1600387"
 },
 "math": {
  "title": "Hidden Figures Tour Kennedy Space Center Visitor Complex",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20161212-PH_KLS04_0084"
 },
 "mechanical": {
  "title": "AJ26 engine test",
  "by": "SSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/SSC-20120625-S00961P"
 },
 "neuroscience": {
  "title": "ARC-1996-AC96-0177-8",
  "by": "ARC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/ARC-1996-AC96-0177-8"
 },
 "physics": {
  "title": "Astronaut Sultan Alneyadi removes physics research hardware",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/iss069e008883"
 },
 "physics2": {
  "title": "iss068e045093",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/iss068e045093"
 },
 "software": {
  "title": "ARC-1969-A-24321",
  "by": "ARC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/ARC-1969-A-24321"
 },
 "software2": {
  "title": "ARC-1987-AC87-0102-1",
  "by": "ARC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/ARC-1987-AC87-0102-1"
 },
 "statistics": {
  "title": "Kepler By the Numbers, Mission Stats",
  "by": "ARC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/ACD18-0204-001"
 },
 "nursing": {
  "title": "Around Marshall",
  "by": "MSFC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/9806147"
 },
 "vet": {
  "title": "KSC-08pd1826",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-08pd1826"
 },
 "publichealth": {
  "title": "Safety and Health Days - Mary Kirkland - Myofascia Matters",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20200302-PH-JBS02_0015"
 },
 "business": {
  "title": "1400879",
  "by": "MSFC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/1400879"
 },
 "business2": {
  "title": "Black History Month Event",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20200218-PH-JBS01_0007"
 },
 "economics": {
  "title": "World Food Prize",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/NHQ202205050008"
 },
 "entrepreneur": {
  "title": "White House Maker Faire",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/201406180009HQ"
 },
 "hospitality": {
  "title": "SKYLAB PRIME CREW IN BLDG. 5",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/S73-20236"
 },
 "marketing": {
  "title": "NASA Exhibit at Space Symposium",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/NHQ202204060116"
 },
 "sports": {
  "title": "McArthur runs the Half Marathon onboard the ISS on Expedition 12",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/iss012e15158"
 },
 "supplychain": {
  "title": "KSC-2009-1581",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-2009-1581"
 },
 "anthropology": {
  "title": "Jar with Spiral Designs",
  "by": "",
  "source": "Cleveland Museum of Art",
  "page": "https://clevelandart.org/art/2004.64"
 },
 "communications": {
  "title": "Michael Griffin First Press Conference",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/20050418_griffin_04"
 },
 "criminology": {
  "title": "KSC-03pd0833",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-03pd0833"
 },
 "education": {
  "title": "Around Marshall",
  "by": "MSFC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/0201354"
 },
 "international": {
  "title": "ISS052 onboard crew portrait - Kibo",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/iss052e031832"
 },
 "journalism": {
  "title": "KSC-2011-6887",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-2011-6887"
 },
 "politics": {
  "title": "U.S. Captiol Building",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/200806240001HQ"
 },
 "psychology": {
  "title": "GRC-2008-C-03335",
  "by": "GRC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/GRC-2008-C-03335"
 },
 "publicpolicy": {
  "title": "Senate Hearing on Assured Access to Space",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/201407160017HQ"
 },
 "sociology": {
  "title": "STS-114 Homecoming Ceremony",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/jsc2005e33361"
 },
 "urban": {
  "title": "Space Shuttle Enterprise Move to Intrepid",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/201206060010HQ"
 },
 "socialwork": {
  "title": "KSC-99pp1243",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-99pp1243"
 },
 "english": {
  "title": "The Visitation, from a Book of Hours",
  "by": "Workshop of the Master of the Ghent Privileges Flanders (Ghent or Tournai, active 1430s-1460s)",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/71519"
 },
 "history": {
  "title": "Frederick Douglass",
  "by": "Samuel J. Miller American, 1822\u20131888",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/145681"
 },
 "linguistics": {
  "title": "Library Staff operate a Microfilm Reader at the Lewis Research Center",
  "by": "GRC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/GRC-1961-C-56370"
 },
 "philosophy": {
  "title": "Heraclitus, the Weeping Philosopher",
  "by": "Spanish",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/111428"
 },
 "religion": {
  "title": "Interior of a Cathedral in Southern Italy",
  "by": "Unknown Artist Possibly British, 19th century",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/85384"
 },
 "dance": {
  "title": "Ballet at the Paris Op\u00e9ra",
  "by": "Edgar Degas French, 1834-1917",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/61603"
 },
 "drama": {
  "title": "The actor Bando Mitsugoro II as Ishii Genzo",
  "by": "Toshusai Sharaku \u6771\u6d32\u658e \u5199\u697d Japanese, active 1794-95",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/89856"
 },
 "film": {
  "title": "KSC-04pd1106",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-04pd1106"
 },
 "fineart": {
  "title": "Landscape Painting",
  "by": "William Keith American, born Scotland, 1839\u20131911",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/269223"
 },
 "game": {
  "title": "NASA Attends FAN EXPO New Orleans",
  "by": "SSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/SSC-20250111-s00042"
 },
 "graphic": {
  "title": "Moulin Rouge, La Goulue",
  "by": "Henri de Toulouse-Lautrec French, 1864-1901",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/82287"
 },
 "music": {
  "title": "Violin Player with a Wine Glass",
  "by": "Dirck van Baburen (Dutch, c. 1595\u20131624)",
  "source": "Cleveland Museum of Art",
  "page": "https://clevelandart.org/art/2018.25"
 },
 "ux": {
  "title": "Astronaut Charles Conrad Jr. working with control panel in Skylab simulation",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/S73-16765"
 },
 "law": {
  "title": "At the Justice of the Peace",
  "by": "Pieter Verhaert (Belgian, 1852\u20131908)",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/95613"
 },
 "energy": {
  "title": "GRC-2014-C-01848",
  "by": "GRC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/GRC-2014-C-01848"
 },
 "agri": {
  "title": "Earth observation taken by the Expedition 43 crew",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/iss043e227213"
 },
 "chess": {
  "title": "The Chess Players",
  "by": "William Henry Fox Talbot English, 1800\u20131877",
  "source": "Art Institute of Chicago",
  "page": "https://www.artic.edu/artworks/27083"
 },
 "summer": {
  "title": "Expedition 71 Astronauts Speak with U.S. Senate Youth Program",
  "by": "HQ",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/NHQ202503050013"
 },
 "intern": {
  "title": "International Space Station mockup training",
  "by": "JSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/international-space-station-mockup-training_52233924879_o"
 },
 "research": {
  "title": "Corrosion Research Laboratory",
  "by": "KSC",
  "source": "NASA",
  "page": "https://images.nasa.gov/details/KSC-20181212-PH_CSH01_0002"
 }
};
