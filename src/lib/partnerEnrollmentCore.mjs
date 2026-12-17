// Version 4.0 partner PDF field names and approved pricing. No buyer-supplied prices are trusted.
export const FORMS = {
  trial: {label:"Retail trial",program:"retail",drive:"1Vtdh-qUZHh5akPp6R4vfsn95KgEfut7d"},
  retail:{label:"Retail wholesale",program:"retail",drive:"1ndTJ1toxjEP2gsfnHjc9EhW5EgU2KwB6"},
  cafe:{label:"Café / coffee shop",program:"foodservice",drive:"1Vdaris_2KZCoauBNrYWIUuXxvmYDnEe9"},
  food:{label:"Restaurant / foodservice",program:"foodservice",drive:"1vZcRqyM8vLp-GzSq_897JILca5TESvJP"},
  gifting:{label:"Gifts / events",program:"business_gifting",drive:"1HWcAZzcWEzSgEp3j22tjibIsAVku__oP"},
  white:{label:"White label",program:"business_gifting",drive:"1E3tIIUQl8yadqAZep6C1ryhfFd5eseRH"},
  bulk:{label:"Industrial / bulk",program:"foodservice",drive:"1SGW1QxGm7qzjuCBeoInTM3k2lUay9L15"}
};
export const CORE_FLAVORS=["Ceylon Cinnamon","Madagascar Vanilla","Lemon","Strawberry","Blueberry","Original Raw"];
export const norm=v=>String(v??"").trim().toLowerCase().replace(/[‐‑–—]/g,"-").replace(/\s+/g," ");
export const clean=(v,max=1000)=>String(v??"").trim().slice(0,max);
export const positiveInt=v=>/^[1-9]\d{0,2}$/.test(clean(v))?Number(v):null;
export const moneyCents=v=>/^\$?\d{1,7}(?:\.\d{1,2})?$/.test(clean(v))?Math.round(Number(clean(v).replace("$",""))*100):null;
const line=(category,product_key,size_id,size_label,flavor_name,quantity,unit_price_cents,details={})=>({category,product_key,size_id,size_label,flavor_name,quantity,unit_price_cents,line_total_cents:quantity*unit_price_cents,details});
const coreFlavor=v=>CORE_FLAVORS.find(f=>norm(f)===norm(v));
const required=["business","contact","email","billing","buyer_signature","buyer_date","fulfillment"];
export function screenEnrollment(kind,f) {
  if(!Object.hasOwn(FORMS,kind)) throw Error("Choose a valid enrollment form.");
  const reasons=[],items=[];
  const missing=required.filter(k=>!clean(f[k]));
  if(missing.length) reasons.push("Missing signed account fields: "+missing.join(", "));
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(f.email))) reasons.push("Enter a valid email in the form.");
  if(!["pickup","local","ship"].includes(f.fulfillment)) reasons.push("Choose a fulfillment method.");
  if(f.fulfillment!=="pickup"&&!clean(f.delivery)) reasons.push("Delivery address missing.");
  if(f.fulfillment!=="pickup") reasons.push("Delivery/freight must be confirmed before payment.");
  if(!clean(f.requested_date)) reasons.push("Requested date must be confirmed.");
  if(clean(f.order_notes)||clean(f.custom_details)) reasons.push("Special order instructions require review.");
  if(kind==="trial"){
    const n=positiveInt(f.assortments);
    if(f.trial_mix!=="default"||clean(f.trial_mix_details)) reasons.push("Custom trial mix needs review.");
    if(!n||n>10) reasons.push("Enter 1–10 trial assortments; larger requests need review.");
    else for(const flavor of CORE_FLAVORS) items.push(line("retail","6oz-regular","6oz","6 oz",flavor,n*2,1000,{trial:true}));
  } else if(kind==="retail"){
    for(let i=1;i<=5;i++){
      const prefix="order_"+i+"_",size=clean(f[prefix+"1_Format"]),flavor=clean(f[prefix+"2_Flavor"]),q=clean(f[prefix+"3_Cases"]);
      if(!size&&!flavor&&!q) continue;
      const n=positiveInt(q),name=coreFlavor(flavor);
      if(!/^6\s*oz(?:\s*(?:jar|signature|jars))?$/i.test(size)||!name||!n||n>24){reasons.push("Retail line "+i+" needs format, core flavor and case-count review.");continue;}
      items.push(line("retail","6oz-regular","6oz","6 oz",name,n*6,1000,{case_count:n}));
    }
    if(!items.length) reasons.push("No complete retail order lines.");
    if(f.fulfillment!=="pickup"&&items.reduce((a,b)=>a+b.quantity,0)<12) reasons.push("Shipped orders require at least two cases.");
  } else if(kind==="cafe"||kind==="food"){
    if(f.order_mode!=="once") reasons.push("Monthly supply needs signed schedule and secure recurring-payment setup.");
    for(let i=1;i<=3;i++){
      const prefix="order_"+i+"_",size=norm(f[prefix+"1_Format_/_size"]),flavor=clean(f[prefix+"2_Flavor_/_specification"]),q=clean(f[prefix+"3_Qty"]);
      if(!size&&!flavor&&!q) continue;
      const n=positiveInt(q);
      const half=/^(?:½|1\/2|half|0\.5)\s*(?:gal(?:lon)?s?)(?:\s+(?:raw|infused))?$/.test(size);
      if(!half||!n||n>10){reasons.push("Commercial line "+i+" needs quote/capacity review.");continue;}
      const natural=/^(?:raw|original raw|natural|original)$/i.test(flavor)||(!flavor&&/\braw$/.test(size));
      const name=natural?"Original Raw":coreFlavor(flavor);
      if(!name){reasons.push("Commercial line "+i+" needs an available flavor.");continue;}
      items.push(line("bulk", "half_gallon-"+(natural?"natural":"infused"),"half_gallon","½ gallon",name,n,natural?5500:7000,{honey_type:natural?"natural":"infused"}));
    }
    if(!items.length) reasons.push("No complete eligible half gallon lines.");
  } else {
    reasons.push("Gifting, custom branding and bulk supply require confirmed quote, specifications, taxes, freight and any deposit before checkout.");
  }
  const subtotal=items.reduce((sum,i)=>sum+i.line_total_cents,0);
  if(subtotal>200000) reasons.push("Large order requires review.");
  // A stated PDF total may be useful evidence, but never a price source.
  if(clean(f.merchandise)&&moneyCents(f.merchandise)!==subtotal) reasons.push("Document merchandise total differs from the verified price.");
  if(clean(f.total)&&moneyCents(f.total)!==subtotal) reasons.push("Document final total needs verification.");
  if(clean(f.freight)&&moneyCents(f.freight)!==0) reasons.push("Freight must be confirmed.");
  if(clean(f.tax)&&moneyCents(f.tax)!==0) reasons.push("Tax must be confirmed.");
  return {items,subtotalCents:subtotal,reasons,eligible:reasons.length===0&&subtotal>0};
}
