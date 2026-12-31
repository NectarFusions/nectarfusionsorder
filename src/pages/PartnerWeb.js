import {compute,layouts,version,titles,limit,required,describe,locked,flavors,sizes} from '../lib/webOrder.mjs';
import {call,download,portalLink,pageURL,path} from '../lib/webOrderClient';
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
 const bar=el(area,'div');bar.className='bar';
 el(bar,'span','Complete both pages. No account required.');
 const toggle=button(bar,'',()=>{form.classList.toggle('guided');mode()});
 const form=el(area,'form','',{noValidate:true});
 function mode(){toggle.textContent=form.classList.contains('guided')?'View original layout':'Use larger fields'}
 if(innerWidth<720)form.className='guided';mode();
 const controls=[];
 const today=new Date();today.setMinutes(today.getMinutes()-today.getTimezoneOffset());
 initial.buyer_date=today.toISOString().slice(0,10);
 for(const [i,page] of layouts[k].entries()){
  const sheet=el(form,'section');
  const img=el(sheet,'img','',{src:pageURL(k,i),alt:page.text});
  img.onerror=()=>{form.classList.add('guided');mode();img.hidden=true};
  const info=el(sheet,'details');el(info,'summary',i?'Account details and terms in text':'Prices and order details in text');
  el(info,'p',page.text);
  for(const [n,x,y,w,h,opt] of page.fields){
   const lock=locked(n,k);
   const label=el(sheet,'label');label.className=opt?'radio':lock?'calc':'';
   const cap=describe(n,opt);
   el(label,'span',cap+(required.includes(n)?' *':''));
   label.style.cssText='left:'+x/6.12+'%;top:'+y/7.92+'%;width:'+(opt?Math.min(108,610-x):w)/6.12+'%;height:'+h/7.92+'%';
   const options=n.includes('Format_/')?sizes:n.endsWith('_Flavor')?flavors:null;
   const node=el(label,options?'select':h>30?'textarea':'input','',{name:n,title:cap});
   node.setAttribute('aria-label',cap);
   if(opt){node.type='radio';node.value=opt;node.checked=initial[n]===opt}
   else{
    if(options)for(const value of ['',...options])el(node,'option',value,{value});
    if(n.endsWith('specification')){
     const list=el(label,'datalist','',{id:n});node.setAttribute('list',n);
     for(const value of flavors)el(list,'option',value,{value});
    }
    if(n.endsWith('_date'))node.type='date';
    if(n==='email')node.type='email';
    if(n==='phone')node.type='tel';
    if(/Cases|Qty|assortments/.test(n))node.inputMode='numeric';
    if(!options)node.maxLength=limit(w,h);
    node.value=initial[n]||'';node.readOnly=lock;
    if(n.includes('specification'))node.placeholder='Select or enter flavor';
   }
   controls.push(node);
  }
 }
 const honey=el(form,'input','',{name:'website',tabIndex:-1,autocomplete:'off'});honey.style.display='none';
 const footer=el(form,'footer');
 const terms=el(footer,'details');el(terms,'summary','Read order terms and authorization');
 el(terms,'p',layouts[k][1].text.split('ORDER TERMS & AUTHORIZATION').pop().split('Buyer signature')[0]);
 const agree=el(footer,'label');agree.className='agree';
 const consent=el(agree,'input','',{type:'checkbox'});
 el(agree,'strong','I am authorized to sign for this business. I accept the terms and my typed name serves as my signature.');
 el(footer,'p','We’ll review availability and confirm the total before payment. Submitting does not charge you or start automatic payments.');
 const error=el(footer,'div');error.setAttribute('role','alert');
 const send=el(footer,'button','Submit request',{type:'submit'});
 function update(){
  const data=Object.fromEntries(new FormData(form));
  const result=compute(k,data);
  for(const c of controls){
   if(locked(c.name,k))c.value=result.fields[c.name]||'';
   if(c.name==='schedule')c.disabled=data.order_mode!=='monthly';
   if(c.name==='trial_mix_details')c.disabled=data.trial_mix!=='custom';
  }
  return result;
 }
 let request=crypto.randomUUID();
 form.oninput=()=>{request=crypto.randomUUID();update()};form.onchange=update;
 update();
 form.onsubmit=async e=>{
  e.preventDefault();if(send.disabled)return;
  const {fields,issues}=update();
  if(issues.length||!consent.checked){
   const [name,msg]=issues[0]||['','Please accept the terms.'];
   const c=controls.find(a=>a.name===name)||consent;
   error.textContent=msg;c.focus();c.scrollIntoView({block:'center'});c.setCustomValidity(msg);c.reportValidity();c.setCustomValidity('');return;
  }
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