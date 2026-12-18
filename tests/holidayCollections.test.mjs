import test from "node:test";
import assert from "node:assert/strict";
import {HOLIDAY_COLLECTIONS,HOLIDAY_COLLECTION_IDS,holidayCollectionCount,holidayCollectionDiscountCents} from "../src/lib/holidayCollections.mjs";
const [tea,coffee,bbq,sweet] = HOLIDAY_COLLECTIONS.map(c=>c.key);
const item=(size_id,qty)=>({size_id,qty});
test("only four unique collections, six flavors each",()=>{assert.equal(HOLIDAY_COLLECTION_IDS.size,4);for(const c of HOLIDAY_COLLECTIONS){assert.equal(c.flavors.length,6);assert.equal(new Set(c.flavors).size,6);}});
test("one $30, two $55, three $85, four $110",()=>{for(let qty=1;qty<=4;qty++){const lines=[item(tea,qty)],expected=[0,3000,5500,8500,11000][qty];assert.equal(qty*3000-holidayCollectionDiscountCents(lines),expected);}});
test("mix and match, repeated collections, and unrelated items",()=>{assert.equal(holidayCollectionDiscountCents([item(tea,1),item(coffee,1)]),500);assert.equal(holidayCollectionDiscountCents([item(bbq,2),item(sweet,2),item("4oz",3)]),1000);assert.equal(holidayCollectionCount([item("gift-bear-6oz",3),item("gift-tin-red-tartan",2),item(tea,1)]),1);assert.equal(holidayCollectionDiscountCents([item("gift-bear-6oz",3),item(tea,1)]),0);});
