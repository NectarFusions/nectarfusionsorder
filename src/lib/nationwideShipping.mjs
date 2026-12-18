// USPS origin 486 zone chart, effective December 1, 2026.
// Domestic 50 states + DC only; exclude territories and military ZIPs.
// Rates in cents. Each parcel uses the approved flat tier, no added service fee.
import { HOLIDAY_COLLECTION_IDS } from "./holidayCollections.mjs";
const ZONE_RANGES = [[5,5,5],[10,11,5],[12,12,4],[13,49,5],[50,54,4],[55,55,5],[56,57,4],[58,66,5],[67,83,4],[84,84,5],[85,89,4],[100,116,4],[117,117,5],[118,118,4],[119,119,5],[120,140,4],[141,143,3],[144,160,4],[161,161,3],[162,162,4],[163,165,3],[166,212,4],[214,217,4],[218,218,5],[219,232,4],[233,238,5],[239,268,4],[270,271,4],[272,273,5],[274,274,4],[275,285,5],[286,288,4],[289,320,5],[321,321,6],[322,326,5],[327,339,6],[341,342,6],[344,344,6],[346,347,6],[349,349,6],[350,352,5],[354,369,5],[370,373,4],[374,375,5],[376,379,4],[380,381,5],[382,382,4],[383,384,5],[385,385,4],[386,399,5],[400,418,4],[420,427,4],[430,430,3],[431,431,4],[432,436,3],[437,437,4],[438,438,3],[439,439,4],[440,449,3],[450,452,4],[453,455,3],[456,457,4],[458,458,3],[459,459,4],[460,460,3],[461,462,4],[463,469,3],[470,472,4],[473,473,3],[474,478,4],[479,479,3],[480,485,2],[486,487,1],[488,490,2],[491,491,3],[492,497,2],[498,499,3],[500,510,4],[511,511,5],[512,515,4],[516,516,5],[520,528,4],[530,532,3],[534,535,3],[537,537,3],[538,538,4],[539,539,3],[540,540,4],[541,545,3],[546,548,4],[549,549,3],[550,551,4],[553,564,4],[565,565,5],[566,566,4],[567,567,5],[570,577,5],[580,588,5],[590,597,6],[598,599,7],[600,611,3],[612,612,4],[613,613,3],[614,620,4],[622,631,4],[633,639,4],[640,641,5],[644,644,4],[645,645,5],[646,646,4],[647,649,5],[650,654,4],[655,658,5],[660,662,5],[664,678,5],[679,679,6],[680,681,5],[683,693,5],[700,701,6],[703,703,6],[704,704,5],[705,706,6],[707,707,5],[708,708,6],[710,714,5],[716,731,5],[733,733,6],[734,734,5],[735,735,6],[736,738,5],[739,739,6],[740,741,5],[743,749,5],[750,753,6],[754,756,5],[757,770,6],[772,784,6],[785,785,7],[786,797,6],[798,799,7],[800,806,6],[807,807,5],[808,816,6],[820,831,6],[832,833,7],[834,834,6],[835,838,7],[840,840,6],[841,844,7],[845,845,6],[846,847,7],[850,853,7],[855,857,7],[859,860,7],[863,865,7],[870,871,6],[873,873,7],[874,875,6],[876,876,7],[877,877,6],[878,880,7],[881,884,6],[885,885,7],[889,891,7],[893,894,7],[895,895,8],[897,897,8],[898,898,7],[900,908,8],[910,928,8],[930,961,8],[967,968,8],[970,970,7],[971,976,8],[977,979,7],[980,986,8],[988,994,7],[995,999,8]];
const RATE_TIERS = [[895,995,1095],[995,1095,1195],[1195,1595,1795],[1295,1795,1995]];
export function postalZone(zip) {
  zip = String(zip ?? "").trim();
  if (!/^\d{5}$/.test(zip)) return null;
  const prefix = Number(zip.slice(0,3));
  return ZONE_RANGES.find(([lo,hi]) => prefix >= lo && prefix <= hi)?.[2] ?? null;
}
export const isMichiganZip = zip => /^(48|49)\d{3}$/.test(String(zip ?? "").trim()) && postalZone(zip) !== null;
export const nationwideEligible = items => items.length > 0 && items.every(i => Number.isSafeInteger(i.qty) && i.qty >= 1 && i.qty <= 999 && (i.size_id === "4oz" || i.size_id === "7oz" || HOLIDAY_COLLECTION_IDS.has(i.size_id)));
export function shippingParcels(items) {
  if (!nationwideEligible(items) || items.some(i => !Number.isSafeInteger(i.qty) || i.qty < 1 || i.qty > 999)) return null;
  let small = 0, large = 0, gifts = 0;
  for (const item of items) {
    if (item.size_id === "4oz") small += item.qty;
    else if (item.size_id === "7oz") large += item.qty;
    else gifts += item.qty;
  }
  const parcels = [];
  // Use tested gift carton capacity: max four collections and three 4 oz jars.
  // No 7 oz jars assumed to fit with collections.
  while (gifts > 0) {
    const sets = Math.min(4,gifts), jars = Math.min(3,small);
    parcels.push(sets === 1 && jars === 0 ? 2 : 3);
    gifts -= sets; small -= jars;
  }
  // Mixed cartons: at most six jars when a 7 oz jar is present.
  while (large > 0) {
    const n7 = Math.min(6,large), n4 = Math.min(6-n7,small), n = n7+n4;
    parcels.push(n === 1 ? 0 : n === 2 ? 1 : n <= 3 || (n7 === 1 && n4 === 3) ? 2 : 3);
    large -= n7; small -= n4;
  }
  // All 4 oz cartons: at most eight; 1–2 use the small carton.
  while (small > 0) {
    const n = Math.min(8,small);
    parcels.push(n === 1 ? 0 : n === 2 ? 1 : n === 3 ? 2 : 3);
    small -= n;
  }
  return parcels;
}
export function nationwideShippingCents(items,zip) {
  const z = postalZone(zip), parcels = shippingParcels(items);
  if (!z || !parcels) return null;
  const group = z <= 4 ? 0 : z <= 6 ? 1 : 2;
  return parcels.reduce((sum,tier) => sum + RATE_TIERS[tier][group],0);
}
// State on the shipping label is inferred from postal prefix, with common
// cross-border five-digit exceptions. The ZIP is saved separately in the order.
const STATES = [
["NY",5,5],["MA",10,27],["RI",28,29],["NH",30,38],["ME",39,49],["VT",50,54],["MA",55,55],["VT",56,59],["CT",60,69],["NJ",70,89],["NY",100,149],["PA",150,196],["DE",197,199],["DC",200,200],["VA",201,201],["DC",202,205],["MD",206,219],["VA",220,246],["WV",247,268],["NC",270,289],["SC",290,299],["GA",300,319],["FL",320,349],["AL",350,369],["TN",370,385],["MS",386,397],["GA",398,399],["KY",400,427],["OH",430,459],["IN",460,479],["MI",480,499],["IA",500,528],["WI",530,549],["MN",550,567],["SD",570,577],["ND",580,588],["MT",590,599],["IL",600,629],["MO",630,658],["KS",660,679],["NE",680,693],["LA",700,714],["AR",716,729],["TX",733,733],["OK",730,749],["TX",750,799],["CO",800,816],["WY",820,831],["ID",832,838],["UT",840,847],["AZ",850,865],["NM",870,884],["TX",885,885],["NV",889,898],["CA",900,961],["HI",967,968],["OR",970,979],["WA",980,994],["AK",995,999]];
export function stateForZip(zip) {
  zip = String(zip ?? "").trim();
  if (!postalZone(zip)) return "";
  if(zip === "06390") return "NY";
  if(zip === "83414") return "WY";
  const prefix = Number(zip.slice(0,3));
  return STATES.find(([,lo,hi]) => prefix >= lo && prefix <= hi)?.[0] ?? "";
}
export const cityStateZip = (city,zip) => [city,[stateForZip(zip),zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
