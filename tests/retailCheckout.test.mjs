import test from "node:test";
import assert from "node:assert/strict";
import { onlineCheckoutQuote, onlineCheckoutServiceFee, retailFulfillmentCharges } from "../netlify/functions/_checkout-fee.mjs";
import { HOLIDAY_COLLECTIONS, holidayCollectionDiscountCents } from "../src/lib/holidayCollections.mjs";

test("standard retail orders never have an online service fee", () => {
  for (const base of [0, 3000, 5500, 3700, 6200, 7500, 10000]) {
    assert.equal(onlineCheckoutServiceFee(base), 0);
    assert.deepEqual(onlineCheckoutQuote(base), {
      base_cents: base, service_fee_cents: 0, total_cents: base,
    });
  }
});

test("single gift and discounted pair keep the displayed price, shipping separate", () => {
  const merchandise = 6000 - holidayCollectionDiscountCents([
    { size_id: HOLIDAY_COLLECTIONS[0].key, qty: 1 },
    { size_id: HOLIDAY_COLLECTIONS[1].key, qty: 1 },
  ]);
  assert.equal(merchandise, 5500);
  for (const [subtotal, shipping, expected] of [[3000,0,3000],[3000,700,3700],[merchandise,0,5500],[merchandise,700,6200],[7500,0,7500]]) {
    const charges = retailFulfillmentCharges({ method: "ship", fee_cents: shipping });
    assert.equal(charges.length, shipping > 0 ? 1 : 0);
    assert.ok(charges.every(charge => charge.name === "Shipping"));
    const squareTotal = subtotal + charges.reduce((sum, charge) => sum + charge.amount_money.amount, 0);
    assert.equal(squareTotal, expected);
    assert.equal(onlineCheckoutQuote(subtotal + shipping).total_cents, squareTotal);
  }
});

test("local delivery remains separate; pickup and free fulfillment have no Square charge", () => {
  assert.deepEqual(retailFulfillmentCharges({ method: "delivery", fee_cents: 500 }), [{
    name: "Local delivery", amount_money: { amount: 500, currency: "USD" },
    calculation_phase: "TOTAL_PHASE",
  }]);
  assert.deepEqual(retailFulfillmentCharges({ method: "market", fee_cents: 0 }), []);
  assert.deepEqual(retailFulfillmentCharges({ method: "ship", fee_cents: 0 }), []);
});
