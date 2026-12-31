import {compute,layouts,version,titles,limit,required,describe,flavors,sizes} from '../lib/webOrder.mjs';
import {call,download,portalLink,path} from '../lib/webOrderClient';
import css from './PartnerWeb.css?inline';

export default async function mount(host){
 const root=host.attachShadow({mode:'open'});
 function el(parent,tag,txt='',props={}){
  const node=document.createElement(tag);node.textContent=txt;Object.assign(node,props);parent.append(node);return node;
 }
 el(root,'style',css);
 const wrap=el(root,'main');
 const k=location.pathname.split('/')[2];
 const link=(parent,s,href)=>el(parent,'a',s,{href});
 const button=(parent,s,onclick)=>el(parent,'button',s,{type:'button',onclick});
 const banner=el(wrap,'nav');
 link(banner,'NectarFusions®','/');link(banner,'Partner portal','/partner/login');
 const area=el(wrap,'div');
 if(!Object.hasOwn(titles,k)){
  el(area,'h1','Partner order forms');
  for(const [id,title] of Object.entries(titles))link(area,title,path(id)).className='option';
  return;
 }
 el(document.head,'meta','',{name:'robots',content:'noindex,nofollow'});
 document.title=titles[k]+' | NectarFusions®';
 const receipt=new URLSearchParams(location.search).get('submitted');
 if(receipt&&/^[a-f0-9-]{36}$/.test(receipt)){
  const card=el(area,'article');el(card,'h1','Submission reference');
  el(card,'p',receipt);el(card,'p','Use the same email as your request to see documents and start reorders.');
  const address=el(card,'input','',{type:'email',placeholder:'Partner email'});address.style.cssText='font-size:16px;padding:12px;height:48px;margin-bottom:14px';
  const feedback=el(card,'p');button(card,'Create or access my portal',async()=>{
   try{await portalLink(address.value.trim());feedback.textContent='Check your email for the secure sign in link.'}catch{feedback.textContent='Check the address or try again later.'}
  });
  link(card,'Sign in','/partner/login');return;
 }
 const initial={order_mode:'once',trial_mix:'default',assortments:'1'};
 const previous=new URLSearchParams(location.search).get('reorder');
 if(previous){
  const wait=el(area,'p','Opening your previous request…');
  try{
   const {rows}=await call('mine',{id:previous});
   const row=rows.find(r=>r.id===previous);
   if(!row)throw Error();
   for(const [key,val] of Object.entries(row.fields)){
    if(/^(business|dba|email|contact|phone|delivery|billing|account_id|fulfillment|receiving_hours|tax_status)$/.test(key)||row.kind===k&&/^(order_\d|trial_mix|assortments)/.test(key))initial[key]=val;
   }
   if(row.kind==='trial'&&k==='retail')wait.textContent='Choose six jar cases for this reorder. We filled in your account details.';
   else wait.textContent='Check your quantities and sign again. This is a new request.';
  }catch{wait.textContent='Could not load the previous request. Sign in with the original email or start a blank form.'}
 }
 const cafe=k==='cafe', trial=k==='trial';
 const form=el(area,'form','',{noValidate:true});
 const meter=el(form,'ol');
 const steps=['Order','Details','Review'].map((name,i)=>{
  el(meter,'li',name);
  const s=el(form,'section','',{hidden:i!==0});
  el(s,'h1',[cafe?'Honey for your café':trial?'Try a case of honey':'Restock your shelves','Business details','Review your request'][i],{tabIndex:-1});return s
 });
 const [order,details,review]=steps;
 const block=(parent,cls)=>el(parent,'div','',{className:cls});
 const note=(parent,s)=>el(parent,'p',s,{className:'note'});
 function more(parent,title,body){
  const d=el(parent,'details');el(d,'summary',title);
  if(body)el(d,'p',body);return d
 }
 const meta=layouts[k].flatMap(p=>p.fields);
 const controls=new Map();
 function field(parent,n,caption,type='text',value=initial[n]||''){
  const l=el(parent,'label');el(l,'span',caption);
  const c=el(l,type==='textarea'?'textarea':'input','',{name:n,value});
  if(type!=='textarea')c.type=type;
  const spec=meta.find(a=>a[0]===n);
  if(spec)c.maxLength=limit(spec[3],spec[4]);
  if(type==='number'){c.min=1;c.max=999;c.inputMode='numeric'}
  if(required.includes(n))c.required=true;
  controls.set(n,c);return c;
 }
 function choices(parent,n,heading,items,value,cls=''){
  const group=el(parent,'fieldset','',{className:cls});
  el(group,'legend',heading);const box=block(group,'choices');
  for(const [v,name,hint,badge] of items){
   const l=el(box,'label');
   const input=el(l,'input','',{type:'radio',name:n,value:v,checked:v===value});
   if(!controls.has(n))controls.set(n,input);
   const card=block(l,'card');
   if(badge)el(card,'small',badge);
   el(card,'strong',name);if(hint)el(card,'span',hint)
  }
  return group
 }
 const cash=n=>'$'+Number(n).toLocaleString('en-US',{minimumFractionDigits:Number.isInteger(Number(n))?0:2,maximumFractionDigits:2});
 const rows=[];
 const preferred=['Madagascar Vanilla','Ceylon Cinnamon','Original Raw'];
 const other=flavors.filter(f=>!preferred.includes(f));
 if(trial){
  el(order,'h2','12 jars  ·  6 oz each  ·  $99');
  note(order,'$8.25 per jar. Suggested shelf price $15. No commitment to reorder.');
  choices(order,'trial_mix','Choose your assortment',[['default','Signature mix','Two of each flavor','Recommended'],['custom','Custom mix','Pick 12 jars']],initial.trial_mix);
  note(order,flavors.join('  •  '));
  field(order,'trial_mix_details','Flavors and quantities per case (12 jars)','textarea');
  field(order,'assortments','Number of cases','number');
  more(order,'How the trial works','A paid, one month trial with check ins at weeks two and four. Selling all 12 jars at $15 brings in $180 before costs. Unsold jars are not automatically returnable.');
 }else{
  if(cafe){
   choices(order,'order_mode','Order frequency',[['once','One time'],['monthly','Monthly · 6 orders']],initial.order_mode,'frequency');
  }else note(order,'Each case contains six 6 oz jars of one flavor for $49.50. Choose at least two cases for shipping.');
  const stack=block(order,'lines');
  function add(i){
   const keys=meta.map(a=>a[0]).filter(n=>n.startsWith('order_'+i+'_'));
   const [s,l,q,u,t]=keys;
   const card=block(stack,'line');
   if(cafe)choices(card,s,'Size',sizes.map((size,j)=>[size,size,['6 lb','42 lb','60 lb'][j],j===1?'Featured':'']),initial[s]||sizes[0],'sizes');
   const picks=cafe?preferred:flavors;
   const start=initial[l]||(i===1?preferred[0]:'');
   const options=picks.map((f,j)=>[f,f,cafe?['Lattes & cold brew','Chai & espresso','Coffee & tea'][j]:'',cafe&&j===0?'Recommended':'']);
   if(cafe)options.push(['other','More flavors','Choose or request']);
   choices(card,l,cafe?'Honey & infusions':'Choose a flavor',options,picks.includes(start)?start:start?'other':'','flavors');
   let custom;
   if(cafe){
    custom=field(card,'extra'+i,'Other flavor','text',start&&!picks.includes(start)?start:'');
    custom.placeholder='Choose or enter a flavor';custom.maxLength=40;
    custom.setAttribute('list','extras'+i);
    const list=el(card,'datalist','',{id:'extras'+i});
    for(const v of other)el(list,'option',v,{value:v})
   }
   const line=block(card,'amount');
   const quantity=field(line,q,cafe?'Containers':'Cases','number',initial[q]||'1');
   const cost=el(line,'output');
   const row={s,l,q,u,t,card,custom,cost,quantity};rows.push(row);
   if(i>1)button(card,'Remove this flavor',()=>{rows.splice(rows.indexOf(row),1);card.remove();changed()}).className='quiet';
   return row
  }
  const max=cafe?3:6;
  for(let i=1;i<=max;i++)if(i===1||initial['order_'+i+'_3_'+(cafe?'Qty':'Cases')])add(i);
  const plus=button(order,'+ Add another flavor',()=>{
   for(let i=2;i<=max;i++)if(!rows.some(r=>r.q.startsWith('order_'+i+'_'))){const r=add(i);changed();r.card.scrollIntoView({block:'center'});break}
  });plus.className='quiet';plus.id='plus';
  if(cafe){
   const info=more(order,'Compare sizes and pricing');
   const grid=el(info,'table');
   const tr=el(grid,'tr');for(const v of ['Size','Raw','Infused','Vanilla'])el(tr,'th',v);
   for(let i=0;i<3;i++){
    const line=el(grid,'tr');el(line,'th',sizes[i]);
    for(const f of ['Original Raw','Ceylon Cinnamon','Madagascar Vanilla']){
     const td=el(line,'td');td.dataset.price=i+'|'+f
    }
   }
   note(info,'Prices follow your selected frequency. Standard infusions in 5 gallons start at the displayed price. Premium and bulk orders require confirmation.');
   more(order,'How much honey will I use?','At ½ oz by weight per drink, a half gallon makes about 192 drinks, 3.5 gallons makes 1,344 and 5 gallons makes 1,920. Actual yield varies.');
   const deliveryInfo=more(order,'Free local delivery','Delivery is free when your honey order meets the minimum for your location.');
   const tiers=el(deliveryInfo,'table');
   const headers=el(tiers,'tr');
   el(headers,'th','Distance',{scope:'col'});
   el(headers,'th','Minimum honey order',{scope:'col'});
   for(const [distance,minimum] of [['Up to 10 miles',150],['Over 10 to 20 miles',250],['Over 20 to 30 miles',400]]){
    const tier=el(tiers,'tr');
    el(tier,'td',distance);
    el(tier,'td',cash(minimum));
   }
   note(deliveryInfo,'For smaller orders, ask about pickup or an existing route. Beyond 30 miles, request a delivery quote.');
   more(order,'Monthly supply','Six monthly orders, with no automatic renewal. We confirm availability and billing separately.');
   field(details,'schedule','Monthly delivery and billing day');
  }else more(order,'Retail pricing','Each 6 oz jar costs $8.25 wholesale. Suggested shelf price $15. Four cases total $198.');
 }
 const total=block(order,'total');
 button(order,'Continue to details',()=>advance(1));
 field(details,'business','Legal business name');
 field(details,'contact','Contact name and role');
 field(details,'email','Email for your documents','email');
 field(details,'billing','Billing address','textarea');
 choices(details,'fulfillment','How would you like your order?',[['pickup','Pickup'],['local','Local delivery'],['ship','Ship']],initial.fulfillment,'frequency');
 field(details,'delivery','Delivery address and receiving contact','textarea');
 const pickup=note(details,'');
 field(details,'requested_date','Requested date (optional)','date');
 const optional=more(details,'Add notes or other business details');
 for(const [n,caption] of Object.entries({phone:'Phone',dba:'Store name',account_id:'Account ID',receiving_hours:'Receiving hours',po:'Purchase order',tax_status:'Tax exempt? Yes, no or unsure',order_notes:'Order notes'})){
  if(meta.some(a=>a[0]===n))field(optional,n,caption,n==='order_notes'?'textarea':'text')
 }
 const actions=(parent,prev)=>{const row=block(parent,'actions');button(row,'Back',()=>show(prev)).className='light';return row};
 button(actions(details,0),'Review request',()=>advance(2));
 const summary=block(review,'summary');
 const terms=more(review,'Order terms and authorization');
 const source=layouts[k][1].text.split('ORDER TERMS & AUTHORIZATION').pop();
 const paragraphs=source.split('Buyer signature')[0].trim().split(/\n (?=[A-Z])/);
 if(cafe)paragraphs.splice(1,0,source.match(/Delivery & timing\.[\s\S]*?if needed\./)[0],source.match(/Subscription \(only[\s\S]*?agreed balances\./)[0],source.match(/Bulk supply\.[\s\S]*?secure authorization\./)[0]);
 for(const s of paragraphs)el(terms,'p',s.replace(/\s+/g,' '));
 field(review,'buyer_signature','Signature (type your full name)');
 const today=new Date();today.setMinutes(today.getMinutes()-today.getTimezoneOffset());
 field(review,'buyer_date','Date signed','date',today.toISOString().slice(0,10));
 const agree=el(review,'label','',{className:'agree'});
 const consent=el(agree,'input','',{type:'checkbox'});
 el(agree,'span','I am authorized to sign for this business and accept the order terms.');
 note(review,'We’ll confirm the final amount before payment. No charge or automatic payment starts here.');
 const send=el(actions(review,1),'button','Submit request',{type:'submit'});
 const honey=el(form,'input','',{name:'website',tabIndex:-1,autocomplete:'off',hidden:true});
 const error=el(form,'div');error.setAttribute('role','alert');
 let step=0,request=crypto.randomUUID();
 const price=v=>!v?'Select a flavor':v.startsWith('From ')?'From '+cash(v.slice(5)):isNaN(Number(v))?v:cash(v);
 function update(){
  const raw=Object.fromEntries(new FormData(form));
  const monthly=raw.order_mode==='monthly';
  function visible(n,yes){
   const node=controls.get(n);if(!node)return;
   node.parentElement.hidden=!yes;node.disabled=!yes;if(!yes)delete raw[n];
  }
  visible('schedule',monthly);visible('trial_mix_details',raw.trial_mix==='custom');
  visible('delivery',!!raw.fulfillment&&raw.fulfillment!=='pickup');
  pickup.hidden=!raw.fulfillment||raw.fulfillment==='pickup';
  pickup.textContent=raw.fulfillment==='local'&&cafe?'We’ll check your address and order subtotal to confirm whether you qualify for free delivery.':'We’ll confirm any shipping or delivery charges before payment.';
  for(const r of rows)if(r.custom){
   const other=raw[r.l]==='other';r.custom.parentElement.hidden=!other;
   if(other)raw[r.l]=r.custom.value
  }
  const result=compute(k,raw),f=result.fields;
  const plus=form.querySelector('#plus');if(plus)plus.hidden=rows.length===(cafe?3:6);
  for(const r of rows)r.cost.textContent=rows.length>1?price(f[r.t]):'';
  if(cafe){
   const {s,l,q,u}=rows[0];
   for(const cell of order.querySelectorAll('td[data-price]')){
    const [j,flavor]=cell.dataset.price.split('|');
    cell.textContent=price(compute(k,{order_mode:raw.order_mode,[s]:sizes[j],[l]:flavor,[q]:'1'}).fields[u])
   }
  }
  total.replaceChildren();el(total,'span',monthly?'Monthly estimate':'Merchandise estimate');el(total,'strong',price(f.merchandise));
  summary.replaceChildren();
  if(trial)el(summary,'p',f.assortments+' × 12 jars · '+(f.trial_mix_details||'Signature mix'));
  for(const r of rows)el(summary,'p',f[r.q]+' × '+(cafe?f[r.s]:'6 jar case')+' · '+(f[r.l]||'')+' · '+price(f[r.t]));
  el(summary,'strong',price(f.merchandise)+(monthly?' per order · 6 monthly orders':' · One time request'));
  el(summary,'p',[f.business,f.contact,f.email].join(' · '));
  note(summary,[describe('fulfillment',f.fulfillment),f.delivery,f.requested_date,f.schedule,f.order_notes].filter(Boolean).join(' · '));
  return result;
 }
 function show(i){
  step=i;error.textContent='';
  steps.forEach((s,j)=>{s.hidden=i!==j;meter.children[j].className=i===j?'active':i>j?'done':''});
  if(i!==2){consent.checked=false;controls.get('buyer_signature').value=''}
  steps[i].querySelector('h1').focus({preventScroll:true});scrollTo(0,0)
 }
 function changed(){request=crypto.randomUUID();error.textContent='';update()}
 form.oninput=changed;form.onchange=changed;
 function page(n){
  if(n==='buyer_signature'||n==='buyer_date'||!n)return 2;
  if(n==='fulfillment'&&k==='retail')return 1;
  if(n==='schedule'||n==='requested_date'||n==='po'||n==='order_notes')return 1;
  return layouts[k][0].fields.some(a=>a[0]===n)?0:1
 }
 function advance(i){
  const {fields,issues}=update();
  if(!consent.checked)issues.push(['','Please accept the terms.']);
  const issue=issues.filter(([n])=>page(n)<i).sort(([a],[b])=>page(a)-page(b))[0];
  if(issue){
   const [name,msg]=issue;
   if(step!==page(name))show(page(name));
   let c=controls.get(name)||consent;
   const line=rows.find(r=>r.l===name);
   if(line?.custom&&!line.custom.parentElement.hidden)c=line.custom;
   if(c.closest('details'))c.closest('details').open=true;
   error.textContent=msg;c.focus();c.scrollIntoView({block:'center'});c.setCustomValidity(msg);c.reportValidity();c.setCustomValidity('');return;
  }
  if(i<3){show(i);return}
  return fields
 }
 update();show(0);
 form.onsubmit=async e=>{
  e.preventDefault();if(send.disabled)return;
  const fields=advance(step+1);if(!fields)return;
  send.disabled=true;send.textContent='Submitting…';form.inert=true;
  try{
   const saved=await call('submit',{request,kind:k,fields,website:honey.value,accept:true,version:version(k)});
   history.replaceState(null,'',path(k)+'?submitted='+saved.id);
   area.replaceChildren();scrollTo(0,0);document.title='Submitted | NectarFusions®';
   const card=el(area,'article');el(card,'small','NECTARFUSIONS®  /  '+titles[k].toUpperCase());
   el(card,'h1','Submitted!');
   el(card,'p','Thank you, '+fields.contact+'. We received your request and will confirm availability, timing and the final total before payment.');
   el(card,'small','Reference '+saved.id);
   const note=el(card,'p');note.setAttribute('role','status');
   button(card,'Create my partner portal',async ev=>{
    const target=ev.currentTarget;target.disabled=true;
    try{await portalLink(fields.email);note.textContent='Check '+fields.email+' for your secure sign in link. Open it to see your forms and reorder.'}
    catch{note.textContent='Unable to send your link. Please try again later or use partner sign in.';target.disabled=false}
   });
   el(card,'p','Optional. Verify '+fields.email+' by email to access submitted documents and request reorders. Existing users can use the same link.');
   button(card,'Download my signed PDF',()=>download({...saved,kind:k,fields}).catch(()=>note.textContent='Please download your form from the portal.')).className='light';
   link(card,'Sign in','/partner/login');link(card,'Start another request',path(k));
  }catch(err){form.inert=false;send.disabled=false;send.textContent='Retry submission';error.textContent=err.message}
 };
}