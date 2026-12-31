import test from "node:test";
import assert from "node:assert/strict";
import {compute} from "../src/lib/webOrder.mjs";
const contact={business:"Sample",billing:"123 Main",contact:"Test",buyer_signature:"Test",email:"Example@example.com",buyer_date:"2027-01-01",fulfillment:"pickup"};
const cafe={...contact,order_mode:"monthly",schedule:"1st","order_1_1_Format_/_size":"3.5 gallons","order_1_2_Flavor_/_specification":"Ceylon Cinnamon",order_1_3_Qty:"1"};
test("monthly estimate and server controlled totals",()=>{
 const result=compute("cafe",{...cafe,merchandise:"1",seller_approval:"false"});
 assert.deepEqual(result.issues,[]);assert.equal(result.fields.merchandise,"350.00");assert.equal(result.fields.seller_approval,undefined);
 assert.equal(compute("cafe",{...cafe,"order_1_1_Format_/_size":"5 gallons","order_1_2_Flavor_/_specification":"Madagascar Vanilla"}).fields.merchandise,"By quote");
});
test("retail trial, shelf reorders and shipping minimum",()=>{
 const trial=compute("trial",{...contact,assortments:"1",trial_mix:"default"});
 assert.deepEqual(trial.issues,[]);assert.equal(trial.fields.merchandise,"99.00");
 const r={...contact,fulfillment:"ship",delivery:"Test",order_1_2_Flavor:"Lemon",order_1_3_Cases:"1"};
 assert.ok(compute("retail",r).issues.length);
 const order=compute("retail",{...r,order_1_3_Cases:"2"});
 assert.deepEqual(order.issues,[]);assert.equal(order.fields.merchandise,"99.00");
});
test("no missing signatures, incomplete lines, missing monthly schedule or invalid quantities",()=>{
 for(const edit of [{buyer_signature:""},{order_1_3_Qty:"-1"},{schedule:""},{order_2_3_Qty:"1"}])assert.ok(compute("cafe",{...cafe,...edit}).issues.length);
});