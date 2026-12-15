// Business partners (suppliers and customers) were renamed to formal company names.
// Data saved in a browser before the rename is updated once, on load (see lib/store.tsx).

export const PARTNER_RENAMES: Record<string, string> = {
  // grocery suppliers
  "Metro Wholesale": "Metropolitan Wholesale Distributors Inc.",
  "Sharma Traders": "Summit Food Distributors Ltd.",
  "FreshLink Distributors": "FreshLink Distribution Inc.",
  "Gupta & Sons": "Granite Peak Foods Ltd.",
  "Omni Agencies": "Omni Consumer Brands Inc.",
  // Bright Idea (lighting / electrical) suppliers
  "Lumen India": "Lumen Lighting Solutions Inc.",
  "BrightCo Pvt Ltd": "BrightCo Electrical Supply Ltd.",
  Philtronics: "Philtronics Canada Inc.",
  "Voltline Supplies": "Voltline Electrical Supplies Ltd.",
  "Shine Electricals": "Shine Lighting Corporation",
  // raw material suppliers
  "Prairie Agro Co-op": "Prairie Agricultural Co-operative Ltd.",
  "Northern Grains Ltd": "Northern Grain Corporation",
  "GreenField Farms": "Greenfield Farms Ltd.",
  "Coastal Fisheries": "Coastal Seafoods Inc.",
  "Prime Meats": "Prime Quality Meats Inc.",
  // customers and export buyers
  "Annapurna Foods": "Maplewood Fine Foods Inc.",
  "Global Agri Exports": "Global Agri Exports Ltd.",
  "City Mart Chain": "CityMart Retail Group Inc.",
  "Hotel Supplies Co": "Harbourview Hospitality Supply Co.",
  "Al Noor Trading": "Northgate International Trading Ltd.",
  "Raj Electricals": "Ridgeway Electrical Contractors Ltd.",
  "Prakash Lighting": "Prestige Lighting Design Inc.",
  HomeStore: "HomeStore Canada Inc.",
  "City Electric": "City Electric Supply Ltd.",
  "Green Valley Restaurants": "Green Valley Restaurant Group Inc.",
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// longest first, and whole names only, so "City Electric" never matches inside another name
const PATTERN = new RegExp(
  `(?<![A-Za-z])(${Object.keys(PARTNER_RENAMES)
    .sort((a, b) => b.length - a.length)
    .map(esc)
    .join("|")})(?![A-Za-z])`,
  "g",
);

/** replaces every old partner name in a piece of text (or a JSON string of the whole data set) */
// a name that is already the new one (e.g. "City Electric" inside "City Electric Supply Ltd.") is left alone
export const renamePartners = (text: string) =>
  text.replace(PATTERN, (m: string, _g: string, at: number) => {
    const next = PARTNER_RENAMES[m];
    return !next || text.startsWith(next, at) ? m : next;
  });

/** set once the saved data has been renamed */
export const PARTNER_NAMES_KEY = "erp-partner-names-v2";

// second round: two customers renamed, and the chicken breast item is now chicken wings
const RENAMES_V3: Record<string, string> = {
  "Annapurna Foods Inc.": "Maplewood Fine Foods Inc.",
  "Annapurna Foods": "Maplewood Fine Foods Inc.",
  "Al Noor International Trading Ltd.": "Northgate International Trading Ltd.",
  "Al Noor Trading": "Northgate International Trading Ltd.",
  "Chicken Breast, Boneless Skinless": "Chicken Wings, Fresh",
  "Chicken Breast": "Chicken Wings",
};
const PATTERN_V3 = new RegExp(
  Object.keys(RENAMES_V3)
    .sort((a, b) => b.length - a.length)
    .map(esc)
    .join("|"),
  "g",
);
// also: long dashes (em and en) become a plain "-" everywhere
export const renameV3 = (text: string) =>
  text.replace(PATTERN_V3, (m) => RENAMES_V3[m] ?? m).replace(/[\u2013\u2014]/g, "-");
export const NAMES_V3_KEY = "erp-names-v3";

// third round: the company is no longer "Sharma Warehousing"
export const renameV4 = (text: string) => text.replace(/Sharma Warehousing/g, "Warehousing");
export const NAMES_V4_KEY = "erp-names-v4";
