import test from "node:test";
import assert from "node:assert/strict";
import {HOLIDAY_COLLECTIONS,HOLIDAY_COLLECTION_IDS,holidayCollectionCount,HOLIDAY_COLLECTION_PRICE,legacyHolidayCollectionDiscountCents} from "../src/lib/holidayCollections.mjs";
const [tea,coffee,bbq,sweet] = HOLIDAY_COLLECTIONS.map(c=>c.key);
const item=(size_id,qty)=>({size_id,qty});
test("only four unique collections, six flavors each",()=>{assert.equal(HOLIDAY_COLLECTION_IDS.size,4);for(const c of HOLIDAY_COLLECTIONS){assert.equal(c.flavors.length,6);assert.equal(new Set(c.flavors).size,6);}});
test("new collections cost $25 each without a bundle discount",()=>{assert.equal(HOLIDAY_COLLECTION_PRICE,25);for(let qty=1;qty<=4;qty++){const lines=[{...item(tea,qty),unit_cents:2500}];assert.equal(qty*HOLIDAY_COLLECTION_PRICE*100-legacyHolidayCollectionDiscountCents(lines),qty*2500);}assert.equal(legacyHolidayCollectionDiscountCents([{...item(tea,1),unit_cents:2500},{...item(coffee,1),unit_cents:2500}]),0);});
test("historic $30 order discounts remain payable; unrelated items are excluded",()=>{const old=(size_id,qty)=>({...item(size_id,qty),unit_cents:3000});assert.equal(legacyHolidayCollectionDiscountCents([old(tea,1),old(coffee,1)]),500);assert.equal(legacyHolidayCollectionDiscountCents([old(bbq,2),old(sweet,2),old("4oz",3)]),1000);assert.equal(holidayCollectionCount([item("gift-bear-6oz",3),item("gift-tin-red-tartan",2),item(tea,1)]),1);assert.equal(legacyHolidayCollectionDiscountCents([old("gift-bear-6oz",3),old(tea,1)]),0);});
