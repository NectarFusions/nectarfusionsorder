import layouts from './orderLayouts.json' with {type:'json'};
export {layouts};
export const titles={cafe:'Café partner enrollment',trial:'Retail trial enrollment',retail:'Retail wholesale order'};
export const version=k=>k==='cafe'?'4.3':'4.2';
export const flavors=['Ceylon Cinnamon','Madagascar Vanilla','Lemon','Strawberry','Blueberry','Original Raw'];
export const sizes=['½ gallon','3.5 gallons','5 gallons'];
export const statuses=['Submitted','In review','Confirmed','Completed','Declined'];
export const label={business:'Legal business name',contact:'Authorized contact and role',dba:'Store or DBA',account_id:'Account ID',billing:'Billing address',delivery:'Delivery address and contact or pickup details',buyer_signature:'Buyer signature (type your full name)',buyer_date:'Date signed',requested_date:'Requested delivery or pickup date',schedule:'Monthly delivery and billing day',order_notes:'Order notes or alternate flavor',po:'PO or reference',tax_status:'Tax exempt? Yes, no or unsure',trial_mix_details:'Custom mix • list flavors and quantities for 12 jars',default:'Default assortment',custom:'Custom flavor mix',monthly:'Six monthly orders',once:'One time order',pickup:'Pickup',local:'Local delivery',ship:'Ship',merchandise:'Merchandise estimate',total:'Total pending confirmation',freight:'Delivery pending confirmation',tax:'Tax if applicable'};
export function describe(name,opt){
 const m=name.match(/^order_(\d)_(\d)_/);
 return m?'Line '+m[1]+' • '+['','Size','Flavor',name.endsWith('Cases')?'Cases':'Quantity','Unit price','Line total'][m[2]]:label[opt]||label[name]||name.replaceAll('_',' ');
}
export const locked=(n,k)=>['total','merchandise','tax','freight'].includes(n)||/^order_\d_[45]_/.test(n)||(k==='retail'&&n.endsWith('_Format'));
export const limit=(w,h)=>Math.max(10,Math.floor((w-6)/5)*Math.max(1,Math.floor((h-3)/10)));
export const required=['business','contact','email','billing','buyer_signature','buyer_date','fulfillment'];
export function compute(k,raw){
 if(!Object.hasOwn(titles,k))throw Error('Unknown form');
 const f={},issues=[];
 const check=(ok,key,note)=>{if(!ok)issues.push([key,note])};
 const fields=layouts[k].flatMap(p=>p.fields);
 for(const [n,,,w,h,opt] of fields){
  if(locked(n,k))continue;
  const value=String(raw[n]??'').trim();
  if(opt&&value!==opt)continue;
  check(value.length<=limit(w,h)&&! /[\0-\x08\x0b-\x1f]/.test(value),n,'Please shorten or check '+describe(n)+'.');
  f[n]=value;
 }
 for(const n of required)check(f[n],n,'Please complete '+describe(n)+'.');
 f.email=f.email.toLowerCase();
 check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email),'email','Please check your email address.');
 if(f.fulfillment!=='pickup')check(f.delivery,'delivery','Enter the delivery address.');
 for(const n of ['buyer_date','requested_date'])if(f[n])check(/^\d{4}-\d\d-\d\d$/.test(f[n])&&Number.isFinite(Date.parse(f[n]))&&new Date(f[n]).toISOString().startsWith(f[n]),n,'Check the date.');
 const qty=n=>/^[1-9]\d{0,2}$/.test(n);
 let amount=0,count=0,quote=false;
 if(k==='trial'){
  check(f.trial_mix,'trial_mix','Choose an assortment.');
  if(f.trial_mix==='custom')check(f.trial_mix_details,'trial_mix_details','Enter a custom mix of 12 jars.');
  else f.trial_mix_details='';
  check(qty(f.assortments),'assortments','Enter the number of assortments.');
  if(qty(f.assortments))amount=9900*Number(f.assortments);
 }else{
  if(k==='cafe'){
   check(f.order_mode,'order_mode','Choose one order or six monthly orders.');
   if(f.order_mode==='monthly')check(f.schedule,'schedule','Enter a monthly delivery and billing day.');
   else f.schedule='';
  }
  for(let i=1;i<=(k==='cafe'?3:6);i++){
   const [s,l,q,u,t]=fields.map(a=>a[0]).filter(n=>n.startsWith('order_'+i+'_'));
   if(k==='retail')f[s]='6 oz';
   if(!f[l]&&!f[q]&&(k==='retail'||!f[s]))continue;
   const idx=sizes.indexOf(f[s]);
   if(k==='cafe')check(idx>=0,s,'Choose a container size for line '+i+'.');
   check(flavors.includes(f[l])||(k==='cafe'&&f[l]),l,'Choose a flavor for line '+i+'.');
   check(qty(f[q]),q,'Enter a whole quantity for line '+i+'.');
   if(!qty(f[q])||!f[l]||(k==='cafe'&&idx<0))continue;
   count+=Number(f[q]);
   const tier=f[l]==='Original Raw'?0:f[l]==='Madagascar Vanilla'?2:1;
   const dollars=k==='retail'?49.50:!flavors.includes(f[l])?null:
    (f.order_mode==='monthly'?[[52.5,60,70],[290,350,380],[355,440,null]]:[[55,70,75],[305,365,395],[365,450,null]])[idx][tier];
   if(dollars==null){quote=true;f[u]=f[t]='Quote';continue}
   const from=idx===2&&tier===1?'From ':'';
   if(from)quote=true;
   f[u]=from+dollars.toFixed(2);f[t]=from+(dollars*f[q]).toFixed(2);
   amount+=Math.round(dollars*100)*f[q];
  }
  check(count>0,'order_1_2_Flavor'+(k==='cafe'?'_/_specification':''),'Complete at least one order line.');
  if(k==='retail'&&f.fulfillment==='ship')check(count>=2,'fulfillment','Shipping requires two or more cases.');
 }
 f.merchandise=quote?'By quote':amount?(amount/100).toFixed(2):'';
 f.total='Pending';
 return {fields:f,issues};
}