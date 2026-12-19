import test from "node:test";
import assert from "node:assert/strict";
import { getFlavorNutrition, PER_SERVING_NUTRITION } from "../src/lib/flavorNutrition.mjs";

test("storefront and bulk alias names resolve", () => {
  for (const name of ["Original", "Raw Michigan Honey", "Ceylon Cinnamon", "Madagascar Vanilla", "Lemon", "Elderberry", "Espresso", "Cocoa", "Wild Cranberry", "Gingerbread", "Candy Cane", "Peppermint Bark", "Jalapeño Lime", "Hot Thai Pepper", "Hot Thai Chili", "Chipotle", "Pumpkin Pie Spice", "Smoked Applewood", "Applewood", "Raspberry", "Strawberry", "Peach", "Dragonfruit", "Blueberry", "Passion Fruit", "Pomegranate", "Açaí", "Butterfly Pea Flower"]) {
    assert.ok(getFlavorNutrition(name), name);
    assert.equal(getFlavorNutrition(name).nutrition, PER_SERVING_NUTRITION);
  }
});
test("specific ingredients match labels rather than generic honey", () => {
  assert.match(getFlavorNutrition("Peppermint Bark").ingredients, /Red 40.*organic cocoa/);
  assert.match(getFlavorNutrition("Gingerbread").ingredients, /black pepper, allspice/);
  assert.match(getFlavorNutrition("Lime Jalapeno").ingredients, /lime powder, jalapeño powder/);
  assert.match(getFlavorNutrition("Smoked Chipotle").ingredients, /chipotle powder/);
  assert.equal(getFlavorNutrition("new infusion"), null);
  assert.equal(getFlavorNutrition("__proto__"), null);
});
