import test from "node:test";
import assert from "node:assert/strict";
import {postalZone, isMichiganZip, nationwideEligible, nationwideShippingCents, shippingParcels, stateForZip, cityStateZip} from "../src/lib/nationwideShipping.mjs";
const q=(size_id,qty)=>({size_id,qty});
const gift=(n)=>q("gift-collection-tea",n);
test("USPS origin 486 chart returns correct group including Alaska and Hawaii",()=>{
  for(const [zip,zone] of [["48618",1],["48001",2],["44101",3],["10001",4],["30301",5],["33101",6],["85001",7],["90210",8],["99501",8],["96701",8],["96801",8]]) assert.equal(postalZone(zip),zone,zip);
  for(const zip of ["", "123", "00000", "00901", "09001", "34001","96201","96901"]) assert.equal(postalZone(zip),null,zip);
  assert.equal(isMichiganZip("48618"),true);
  assert.equal(isMichiganZip("10001"),false);
});
test("single and mixed small carton prices",()=>{
  for(const [zip,one,two] of [["10001",895,995],["30301",995,1095],["90210",1095,1195]]) {
    assert.equal(nationwideShippingCents([q("4oz",1)],zip),one);
    assert.equal(nationwideShippingCents([q("7oz",1)],zip),one);
    assert.equal(nationwideShippingCents([q("4oz",2)],zip),two);
    assert.equal(nationwideShippingCents([q("4oz",1),q("7oz",1)],zip),two);
    assert.equal(nationwideShippingCents([q("7oz",2)],zip),two);
  }
});
test("large carton tiers and measured capacity",()=>{
  for(const [zip,light,heavy] of [["10001",1195,1295],["30301",1595,1795],["90210",1795,1995]]) {
    for(const order of [[q("4oz",3)],[q("7oz",3)],[q("4oz",3),q("7oz",1)],[gift(1)]]) assert.equal(nationwideShippingCents(order,zip),light);
    for(const order of [[q("4oz",6)],[q("4oz",8)],[q("7oz",6)],[q("4oz",3),q("7oz",3)],[gift(2)],[gift(3)],[gift(4)],[gift(4),q("4oz",3)]]) assert.equal(nationwideShippingCents(order,zip),heavy);
  }
  assert.deepEqual(shippingParcels([gift(5)]),[3,2]);
  assert.deepEqual(shippingParcels([q("4oz",9)]),[3,0]);
  assert.deepEqual(shippingParcels([q("7oz",7)]),[3,0]);
  assert.deepEqual(shippingParcels([gift(1),q("7oz",1)]),[2,0]);
});
test("restrict nationwide shipping to specified products",()=>{
  for(const size of ["gift-bear-6oz","gift-bear-13oz","1lb","bulk-6lb-raw","gift-tin-red-tartan"]) {
    assert.equal(nationwideEligible([gift(1),q(size,1)]),false);
    assert.equal(nationwideShippingCents([q(size,1)],"90210"),null);
  }
  assert.equal(nationwideShippingCents([q("4oz",0)],"90210"),null);
});
test("states in order address follow the destination ZIP",()=>{
  for(const [zip,state] of [["48618","MI"],["10001","NY"],["90210","CA"],["96701","HI"],["99501","AK"],["73301","TX"],["06390","NY"]]) assert.equal(stateForZip(zip),state);
  assert.equal(cityStateZip("Los Angeles","90210"),"Los Angeles, CA 90210");
});
