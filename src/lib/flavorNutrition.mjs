// Flavor label transcriptions. Source: the October 4 oz print packet and
// the newer, flavor-specific NectarFusions labels for December 2026.
// Nutrition is per tablespoon, not per jar. Do not infer data for new flavors.
const records = [
  [["original", "original raw", "original raw michigan", "raw", "natural raw", "raw michigan", "full pollen raw", "raw full pollen"], "Raw Michigan honey (full pollen)."],
  [["cinnamon", "ceylon cinnamon"], "Raw honey (full pollen), organic Ceylon cinnamon."],
  [["madagascar vanilla", "vanilla bean", "vanilla"], "Raw honey (full pollen), organic Madagascar vanilla powder."],
  [["lemon"], "Raw Michigan honey, organic lemon powder."],
  [["elderberry"], "Raw honey, organic elderberry powder."],
  [["blueberry"], "Raw honey, organic blueberry powder."],
  [["raspberry"], "Raw honey, organic raspberry."],
  [["strawberry"], "Raw honey, organic strawberry powder."],
  [["peach", "peaches"], "Raw Michigan honey, organic peach powder."],
  [["wild cranberry", "cranberry"], "Raw honey, organic cranberry juice powder."],
  [["dragon fruit", "dragonfruit"], "Raw Michigan honey, organic dragonfruit powder."],
  [["passion fruit", "passionfruit"], "Raw honey, passion fruit powder."],
  [["pomegranate"], "Raw honey, organic pomegranate juice powder."],
  [["acai", "organic acai"], "Raw honey, organic acai powder."],
  [["apple", "organic apple"], "Raw honey, organic apple powder."],
  [["fuji apple"], "Raw honey, Fuji apple powder."],
  [["butterfly pea", "butterfly pea flower"], "Raw honey, organic butterfly pea flower powder (Clitoria ternatea)."],
  [["cocoa", "chocolate cocoa"], "Raw Michigan honey, organic cocoa."],
  [["espresso", "coffee"], "Raw Michigan honey, organic coffee."],
  [["lime jalapeno", "jalapeno lime"], "Raw Michigan honey, organic lime powder, jalapeño powder."],
  [["smoked chipotle", "smoky chipotle", "smokey chipotle", "chipotle"], "Raw honey, organic chipotle powder."],
  [["thai hot pepper", "hot thai pepper", "hot thai chili", "thai hot chili", "thai chili", "thai pepper", "chili", "chili pepper"], "Raw honey, chili powder.", "Please contact us for the chili powder ingredient details."],
  [["applewood", "applewood smoked", "smoked applewood", "applewood smoke"], "Raw honey, applewood smoke."],
  [["pumpkin spice", "pumpkin pie spice"], "Raw Michigan honey, pumpkin pie spice.", "Please contact us for the spice blend ingredient details."],
  [["gingerbread"], "Raw honey, ginger, cinnamon, clove, nutmeg, black pepper, allspice."],
  [["candy cane"], "Raw honey, candy canes (sugar, corn syrup, natural flavor, Red 40)."],
  [["peppermint bark"], "Raw honey, candy canes (sugar, corn syrup, natural flavor, Red 40), organic cocoa."],
];

export const PER_SERVING_NUTRITION = Object.freeze({
  serving: "1 Tbsp (21 g)",
  calories: 60,
  fat: "0 g",
  sodium: "0 mg",
  carbohydrate: "17 g",
  sugars: "17 g",
  protein: "0 g",
});

export function normalizeNutritionFlavor(name) {
  return String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[®™]/g, "").replace(/[-–—]/g, " ")
    .replace(/\b(?:infused\s+)?honey\b/g, "").trim().replace(/\s+/g, " ");
}

const lookup = new Map();
for (const [aliases, ingredients, detail] of records) {
  const entry = Object.freeze({ ingredients, detail, nutrition: PER_SERVING_NUTRITION });
  for (const alias of aliases) lookup.set(normalizeNutritionFlavor(alias), entry);
}
export function getFlavorNutrition(name) {
  return lookup.get(normalizeNutritionFlavor(name)) ?? null;
}
