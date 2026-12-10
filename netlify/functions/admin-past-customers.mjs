import { createClient } from '@supabase/supabase-js';

const reply = (body,status=200) => new Response(JSON.stringify(body), {status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','Vary':'Authorization'}});
const emailKey = value => String(value || '').trim().toLowerCase();
const has = value => String(value ?? '').trim() !== '';
async function allRows(client, table, columns) {
  const rows = [];
  const size = 250;
  for (let from=0;;from+=size) {
    const {data,error} = await client.from(table).select(columns).order(table==='customer_account_deletion_requests'?'user_id':'id').range(from,from+size-1);
    if(error) throw error;
    rows.push(...(data||[]));
    if(!data || data.length<size) return rows;
  }
}

export function buildDirectory(orders, contacts, deletions) {
  const blocked = new Set(deletions.map(x=>emailKey(x.email_normalized)).filter(Boolean));
  const knownEmails = new Map();
  for(const o of orders) {
    const e=emailKey(o.email_normalized || o.email);
    if(o.customer_id && e) {
      if(!knownEmails.has(o.customer_id)) knownEmails.set(o.customer_id,new Set());
      knownEmails.get(o.customer_id).add(e);
    }
  }
  const blockedIds=new Set([...knownEmails].filter(([,emails])=>[...emails].some(e=>blocked.has(e))).map(([id])=>id));
  const consent = new Map();
  for(const c of contacts) {
    const e=emailKey(c.email);
    if(!e) continue;
    const value=c.unsubscribed_at || c.archived || c.consent_status==='unsubscribed'?'Not subscribed':c.consent_status==='subscribed' && c.consent_at?'Subscribed':'Unknown';
    if(!consent.has(e) || value==='Not subscribed') consent.set(e,value);
    else if(consent.get(e)!==value) consent.set(e,'Unknown');
  }
  const map=new Map();
  let unidentified=0;
  for(const o of [...orders].sort((a,b)=>String(b.placed_at||'').localeCompare(String(a.placed_at||'')) || String(b.id).localeCompare(String(a.id)))) {
    const known=knownEmails.get(o.customer_id);
    const email=emailKey(o.email_normalized||o.email) || (known?.size===1?[...known][0]:'');
    if(blocked.has(email) || blockedIds.has(o.customer_id)) continue;
    const key=email?'email:'+email:o.customer_id?'customer:'+o.customer_id:'';
    if(!key) {unidentified++;continue;}
    if(!map.has(key)) map.set(key,{id:key,name:'',email,phone:'',address:'',city:'',zip:'',firstOrder:o.placed_at,lastOrder:o.placed_at,orderCount:0,archivedCount:0,completedCount:0,paidOrderTotalCents:0,marketingStatus:consent.get(email)||'Unknown',orders:[],flavorCounts:{}});
    const c=map.get(key);
    for(const field of ['name','phone','address','city','zip']) if(!has(c[field])&&has(o[field])) c[field]=o[field];
    c.firstOrder=o.placed_at||c.firstOrder;
    c.orderCount++;
    if(o.archived_at)c.archivedCount++;
    if(o.status==='done')c.completedCount++;
    if(o.paid && !['cancelled','noshow'].includes(o.status))c.paidOrderTotalCents+=Number(o.total_cents)||0;
    const items=(o.order_items||[]).map(i=>({flavor:i.flavor_name||'',size:i.size_label||'',quantity:Number(i.qty)||0}));
    if(o.status==='done' || (o.paid&&!['cancelled','noshow'].includes(o.status))) {
      for(const i of items) if(i.flavor&&i.quantity>0)c.flavorCounts[i.flavor]=(Object.hasOwn(c.flavorCounts,i.flavor)?c.flavorCounts[i.flavor]:0)+i.quantity;
    }
    c.orders.push({number:o.order_no,date:o.placed_at,status:o.status,archived:!!o.archived_at,paid:!!o.paid,totalCents:o.total_cents,method:o.method,items});
  }
  const customers=[...map.values()].map(({flavorCounts,...c})=>({...c,topFlavors:Object.entries(flavorCounts).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5).map(([name,quantity])=>({name,quantity}))}));
  return {customers,unidentified};
}

export default async function handler(req) {
  if(req.method!=='GET')return reply({error:'GET only'},405);
  const jwt=req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if(!jwt)return reply({error:'Sign in first'},401);
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return reply({error:'Not configured'},503);
  try {
    const admin=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{autoRefreshToken:false,persistSession:false}});
    const {data:auth,error:authErr}=await admin.auth.getUser(jwt);
    if(authErr||!auth?.user)return reply({error:'Session expired'},401);
    const {data:allowed,error:adminErr}=await admin.from('admins').select('user_id').eq('user_id',auth.user.id).maybeSingle();
    if(adminErr||!allowed)return reply({error:'Administrator access required'},403);
    const [orders,contacts,deletions]=await Promise.all([
      allRows(admin,'orders','id,customer_id,order_no,name,email,email_normalized,phone,address,city,zip,placed_at,archived_at,status,paid,total_cents,method,order_items(flavor_name,size_label,qty)'),
      allRows(admin,'nf_newsletter_contacts','id,email,consent_status,consent_at,unsubscribed_at,archived'),
      allRows(admin,'customer_account_deletion_requests','user_id,email_normalized')
    ]);
    return reply(buildDirectory(orders,contacts,deletions));
  }catch(e){console.error('Past customer directory unavailable');return reply({error:'Could not load customer directory. Try again.'},503);}
}
