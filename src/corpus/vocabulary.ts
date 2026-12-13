// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The word lists of the generator's profiles, written for this repo. Every string is in
// Unicode Normalization Form C; a test asserts it. Names are common given and family
// names of mixed origins; places are real city and state pairs; everything that names an
// organization, a product, a street or a mail domain is invented.

function list(items: string): readonly string[] {
  return items.split("|");
}

/** Given names usually written with the title Ms. */
export const GIVEN_NAMES_MS = list(
  "Aaliyah|Abigail|Adriana|Aisha|Alejandra|Amara|Amelia|Ana|Anika|Anneliese|Aroha|Beatriz|Bríd|Camila|Carmen|Catalina|Chiara|Chloé|Dalia|Daniela|Deepika|Eleni|Elif|Elizabeth|Emma|Esperanza|Fatima|Fiona|Francesca|Gabriela|Grace|Hana|Hannah|Imani|Ingrid|Isabel|Jasmine|Ji-woo|Joanna|Josefina|Katarzyna|Keisha|Kiona|Laila|Latoya|Leilani|Lin|Lucía|Mai|Malia|Margaret|María|Mariam|Mei-Ling|Mele|Nadia|Naomi|Ngozi|Nia|Noor|Olga|Olivia|Priya|Rachel|Renée|Rosa|Ruth|Sakura|Sana|Sinéad|Sofia|Svetlana|Tamar|Thandiwe|Valentina|Wanjiru|Yara|Yuki|Zoë|Zofia",
);

/** Given names usually written with the title Mr. */
export const GIVEN_NAMES_MR = list(
  "Aaron|Abdullah|Adebayo|Ahmed|Alejandro|Andre|Andrés|Anil|Antonio|Arjun|Benjamin|Björn|Carlos|Cedric|Chen|Christopher|Daniel|Darnell|David|Diego|Dmitri|Eduardo|Emeka|Ethan|Farid|Felipe|François|Gabriel|George|Giovanni|Hamza|Haruto|Hassan|Hiroshi|Ibrahim|Ikaika|Isaac|Jamal|James|Javier|Jerome|Jesús|João|Jorge|José|Joseph|Kai|Kwame|Lars|Liam|Luis|Malik|Manuel|Marcus|Mateo|Michael|Min-jun|Mohammed|Nikolai|Noah|Omar|Pablo|Patrick|Pedro|Rafael|Rajesh|Ravi|Robert|Samuel|Santiago|Sean|Sergio|Søren|Tariq|Thomas|Tomás|Vikram|William|Xavier|Yusuf|Zoltán",
);

/** Family names: some with hyphens, apostrophes, particles and diacritics. */
export const FAMILY_NAMES = list(
  "Abdi|Abubakar|Acosta|Adeyemi|Aguilar|Ahmed|Al-Sayed|Alvarez|Andersen|Anderson|Baker|Banerjee|Baptiste|Begay|Bianchi|Brown|Campbell|Castillo|Chatterjee|Chavez|Chen|Choi|Clark|Cohen|Cruz|D'Angelo|Da Silva|Davis|de la Cruz|De Luca|Delgado|Diaz|Dubois|Edwards|Espinoza|Evans|Fernández|Fitzgerald|Flores|Foster|García|Goldberg|Gómez|González|Green|Gupta|Gutiérrez|Hall|Hamid|Harris|Hassan|Hernández|Hill|Hoang|Huang|Hughes|Ibáñez|Ivanov|Jackson|Jensen|Jiménez|Johnson|Jones|Kahale|Kang|Kaur|Kealoha|Kelly|Khan|Kim|King|Kowalski|Kumar|Lee|Lewis|Li|Lin|Liu|López|MacDonald|Mahlangu|Martin|Martínez|Mbeki|McCarthy|Mehta|Mendoza|Miller|Mitchell|Mohamud|Moore|Morales|Moreno|Müller|Murphy|Nakamura|Nelson|Ng|Nguyen|Nkosi|Novak|Núñez|O'Brien|O'Connor|Obi|Okafor|Okonkwo|Oliveira|Ortiz|Osei|Owusu|Park|Patel|Pérez|Petrov|Pham|Phillips|Popescu|Ramírez|Ramos|Reddy|Reyes|Rivera|Roberts|Robinson|Rodríguez|Romero|Rossi|Ruiz|Said|Sánchez|Sato|Schmidt|Scott|Shah|Sharma|Silva|Singh|Smith|Smith-Jones|St. James|Suzuki|Tanaka|Taylor|Thomas|Thompson|Torres|Tran|Turner|van der Berg|Vargas|Vasquez|Vega|Walker|Wang|Washington|White|Williams|Wilson|Wong|Wright|Yamamoto|Yang|Yazzie|Yilmaz|Young|Zhang|Zhou",
);

/** Letters with a diacritic and the plain letters an email address uses for them. */
export const PLAIN_LETTERS: Readonly<Record<string, string>> = {
  á: "a",
  ã: "a",
  ä: "a",
  é: "e",
  ë: "e",
  í: "i",
  ñ: "n",
  ó: "o",
  ö: "o",
  ø: "o",
  ú: "u",
  ü: "u",
  ç: "c",
};

/** Month names, January first. */
export const MONTHS = list(
  "January|February|March|April|May|June|July|August|September|October|November|December",
);

/** Invented street names. */
export const STREET_NAMES = list(
  "Alderbrook|Birchmere|Cedarwick|Dovetail|Elmhollow|Foxglen|Graystone|Hawkridge|Ironwood|Juniper Bend|Kestrel|Larkspur|Millrace|Northfield|Orchard Hill|Pennywhistle|Quarry|Redfern|Saddleback|Thistledown|Underhill|Vineyard|Wrenfield|Yarrow|Ashgrove|Bellflower|Coppermine|Driftwood|Emberly|Fernbank|Goldfinch|Heronwood|Inglenook|Jasper|Kingfisher|Lanternfly|Meadowlark|Nettlecombe|Old Mill|Pinecrest",
);

/** Street suffixes, abbreviated as mail usually writes them. */
export const STREET_SUFFIXES = list("St|Ave|Rd|Blvd|Ln|Dr|Ct|Way|Pl|Ter");

/** A real city, its state, a real area code there and the state's range of ZIP prefixes. */
export interface City {
  readonly city: string;
  readonly state: string;
  readonly areaCode: string;
  /** The lowest and highest first three digits of a ZIP code in the state. */
  readonly zipPrefix: readonly [number, number];
}

const ZIP_PREFIXES: Readonly<Record<string, readonly [number, number]>> = {
  AL: [350, 369],
  AZ: [850, 865],
  CA: [900, 961],
  CO: [800, 816],
  CT: [60, 69],
  FL: [320, 349],
  GA: [300, 319],
  HI: [967, 968],
  IL: [600, 629],
  IN: [460, 479],
  KY: [400, 427],
  LA: [700, 714],
  MA: [10, 27],
  MD: [206, 219],
  MI: [480, 499],
  MN: [550, 567],
  MO: [630, 658],
  NC: [270, 289],
  NJ: [70, 89],
  NM: [870, 884],
  NV: [889, 898],
  NY: [100, 149],
  OH: [430, 458],
  OK: [730, 749],
  OR: [970, 979],
  PA: [150, 196],
  TN: [370, 385],
  TX: [750, 799],
  UT: [840, 847],
  VA: [220, 246],
  WA: [980, 994],
  WI: [530, 549],
};

/** Real city and state pairs. */
export const CITIES: readonly City[] = list(
  "Chicago,IL,312|Springfield,IL,217|New York,NY,212|Buffalo,NY,716|Los Angeles,CA,213|San Diego,CA,619|Sacramento,CA,916|Houston,TX,713|Dallas,TX,214|San Antonio,TX,210|Austin,TX,512|Phoenix,AZ,602|Tucson,AZ,520|Philadelphia,PA,215|Pittsburgh,PA,412|Jacksonville,FL,904|Miami,FL,305|Tampa,FL,813|Columbus,OH,614|Cleveland,OH,216|Charlotte,NC,704|Raleigh,NC,919|Indianapolis,IN,317|Seattle,WA,206|Spokane,WA,509|Denver,CO,303|Boston,MA,617|Nashville,TN,615|Memphis,TN,901|Detroit,MI,313|Portland,OR,503|Las Vegas,NV,702|Baltimore,MD,410|Milwaukee,WI,414|Albuquerque,NM,505|Atlanta,GA,404|Kansas City,MO,816|St. Louis,MO,314|Minneapolis,MN,612|New Orleans,LA,504|Louisville,KY,502|Richmond,VA,804|Newark,NJ,973|Hartford,CT,860|Salt Lake City,UT,801|Oklahoma City,OK,405|Birmingham,AL,205|Honolulu,HI,808",
).map((entry) => {
  const [city = "", state = "", areaCode = ""] = entry.split(",");
  return { city, state, areaCode, zipPrefix: ZIP_PREFIXES[state] ?? [0, 0] };
});

/** Invented mail domains on common top-level domains. Never a real mailbox provider. */
export const EMAIL_DOMAINS = list(
  "harborlink.net|quillmere.com|tessaway.org|brindlepost.com|oakenmail.net|fernwick.org|larkmoor.com|pebblecourier.net|marrowfield.org|duskhaven.com|cinderleaf.net|wrenpost.org|saltmarsh-mail.com|ambergate.net|thimblepost.com|hollowpine.org|kiteways.net|mossbridge.com|plumeline.org|stonewillow.net",
);

/** The first half of an invented facility name. */
export const FACILITY_PLACES = list(
  "Lakeshore|Cedar Hollow|Northgate|Riverbend|Stonebridge|Maple Crest|Bayfield|Summit Ridge|Willow Creek|Granite Falls|Pinewood|Eastbrook|Silver Lake|Fairhaven|Oakmont|Harbor Point|Prairie View|Juniper Valley|Three Rivers|Copper Canyon",
);

/** The second half of an invented facility name. */
export const FACILITY_KINDS = list(
  "Family Clinic|Medical Center|Community Hospital|Health Partners|Medical Group|Regional Hospital|Primary Care|Physicians Group",
);

/** Invented insurance payers. */
export const PAYERS = list(
  "Bluewater Mutual|Keystone Meridian Health Plan|Northfield Assurance|Cascadia Benefit Trust|Unity Harbor Health|Prairie Shield|Atlas Common Health|Evergreen Mutual Care|Summit Crest Insurance|Heartland Select|Tidewater Health Plan|Granite Mutual|Lighthouse Health Alliance|Redwood Care Network|Sterling Bridge Health",
);

/** Generic service lines for a billing statement, written for this repo. */
export const SERVICES = list(
  "Office visit, established patient|Office visit, new patient|Blood draw|Basic metabolic panel|Chest X-ray, two views|Physical therapy session|Seasonal flu vaccine|Electrocardiogram|Urinalysis|Wound care|Vision screening|Hearing test|Nutrition counseling|Telehealth visit|Lab handling fee|Therapeutic injection|Splint application|Follow-up visit|Preventive exam|Limited ultrasound",
);

/** Medical specialties a referral letter can name. */
export const SPECIALTIES = list(
  "cardiology|dermatology|endocrinology|gastroenterology|neurology|orthopedics|physical therapy|pulmonology|rheumatology|sleep medicine",
);

/** Generic reasons for a referral, written for this repo. */
export const CONCERNS = list(
  "persistent joint pain|recurring headaches|shortness of breath on exertion|an irregular heartbeat noted at the last visit|blood sugar that has been hard to control|a rash that has not responded to treatment|trouble sleeping through the night|ongoing lower back pain|frequent heartburn|numbness in the left hand",
);

// ------------------------------------------------------------------- generic profile

/** Invented banks and credit unions. */
export const BANKS = list(
  "Harborline Savings Bank|Copperfield Federal Credit Union|Ninebark Trust|Meridale National Bank|Tallgrass Community Bank|Brightwillow Credit Union|Quarrystone Bank|Ashcombe Savings & Loan|Fennel Point Bank|Riverlight Federal Savings",
);

/** Invented utilities: power, water, gas and internet. */
export const UTILITIES = list(
  "Clearbrook Water Authority|Northvale Electric Cooperative|Kettle Creek Gas & Light|Lumen Valley Power|Silverfen Broadband|Pinehaven Municipal Utilities|Brookmere Energy|Tidewell Fiber",
);

/** Invented landlords and property managers. */
export const LANDLORDS = list(
  "Larchmont Property Management|Bramblewood Apartments|Keystone Court Residences|Sablehill Realty Group|Thornbury Lofts|Wickfield Rentals|Gablestone Homes|Elmstead Tower Leasing",
);

/** Invented insurers of cars, homes and renters. */
export const INSURERS = list(
  "Steadwell Mutual Auto|Hearthguard Home Insurance|Bellweather Casualty|Northbeck Renters Cover|Oakhaven Indemnity|Corbel General Insurance|Lanternway Assurance|Fairwind Property & Casualty",
);

/** Invented online stores and apps that answer support tickets. */
export const STORES = list(
  "Parcelwick|Tinkerbox Supply|Hollow Oak Outfitters|Brindlecart|Lumacloud Photos|Kiteline Travel|Pocketfern Budget|Orbital Desk|Saltbox Kitchenware|Wavecrest Audio",
);

/** Invented employers a form can name. */
export const EMPLOYERS = list(
  "Granite Arc Logistics|Bluefen Analytics|Morrow & Pike Builders|Cindervale Foods|Northwick Engineering|Halcyon Print Works|Redwhistle Software|Sundial Home Health|Ironbark Freight|Mapleford Schools|Fernhill Dental Group|Lowtide Marine Supply",
);

/** Invented products a support ticket can be about. */
export const PRODUCTS = list(
  "travel kettle|desk lamp|noise-cancelling headphones|hiking daypack|cast iron skillet|wireless charger|label printer|standing desk frame|camping lantern|smart plug|photo book|monthly plan|yearly plan|gift card|replacement filter",
);

/** The first word of an invented username. */
export const USERNAME_FIRST = list(
  "amber|brisk|cedar|dusky|ember|frosty|glade|hazel|indigo|jolly|kindle|lunar|misty|nimble|olive|pebble|quiet|rusty|sunny|tidal|velvet|windy",
);

/** The second word of an invented username. */
export const USERNAME_SECOND = list(
  "badger|comet|falcon|fern|gecko|harbor|heron|lark|maple|marten|otter|panda|quill|raven|sparrow|thistle|walrus|willow|wren|yak",
);

/** Every list above, by name, for the test that checks normalization. */
export const VOCABULARY: Readonly<Record<string, readonly string[]>> = {
  GIVEN_NAMES_MS,
  GIVEN_NAMES_MR,
  FAMILY_NAMES,
  MONTHS,
  STREET_NAMES,
  STREET_SUFFIXES,
  CITIES: CITIES.flatMap(({ city, state, areaCode }) => [city, state, areaCode]),
  EMAIL_DOMAINS,
  FACILITY_PLACES,
  FACILITY_KINDS,
  PAYERS,
  SERVICES,
  SPECIALTIES,
  CONCERNS,
  BANKS,
  UTILITIES,
  LANDLORDS,
  INSURERS,
  STORES,
  EMPLOYERS,
  PRODUCTS,
  USERNAME_FIRST,
  USERNAME_SECOND,
  PLAIN_LETTERS: Object.entries(PLAIN_LETTERS).flat(),
};
