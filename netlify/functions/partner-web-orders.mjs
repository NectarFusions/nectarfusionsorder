import {createClient} from '@supabase/supabase-js';
import {createHmac} from 'node:crypto';
import {compute,version,statuses,titles} from '../../src/lib/webOrder.mjs';
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(n,error)=>reply(n,{error});
export async function handle(req,db,source){
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return fail(400,'Use a JSON POST.');
 const raw=await req.text();
 if(raw.length>20000)return fail(413,'Form too large.');
 let b;try{b=JSON.parse(raw)}catch{return fail(400,'Invalid request.')}
 if(!b?.action)return fail(400,'Missing action.');
 const table=()=>db.from('partner_web_orders');
 const visible='id,kind,version,fields,created_at,status';
 if(b.action==='submit'){
  if(b.website||!Object.hasOwn(titles,b.kind)||b.accept!==true||!b.fields||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.request))return fail(400,'Please check the form and accept the terms.');
  if(b.version!==version(b.kind))return fail(409,'The form changed. Refresh before submitting.');
  const {fields,issues}=compute(b.kind,b.fields);
  if(issues.length)return fail(400,issues[0][1]);
  const {error:limitError,count}=await table().select('id',{head:true,count:'exact'}).eq('source_key',source).gte('created_at',new Date(Date.now()-600000).toISOString());
  if(limitError)throw limitError;
  if(count>=15)return fail(429,'Please wait a few minutes before submitting another order.');
  const {data,error}=await table().insert({request_id:b.request,kind:b.kind,version:b.version,fields,email:fields.email,source_key:source}).select('id,created_at').single();
  if(error?.code==='23505'){
   const prior=await table().select('id,created_at').eq('request_id',b.request).eq('kind',b.kind).eq('email',fields.email).contains('fields',fields).maybeSingle();
   if(prior.data)return reply(200,prior.data);
   return fail(409,'Check your portal before starting a new request.');
  }
  if(error)throw error;
  return reply(201,data);
 }
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return fail(401,'Sign in to see your forms.');
 const {data:auth,error:authError}=await db.auth.getUser(token);
 const user=auth?.user;
 if(authError||!user?.email_confirmed_at||!user.email)return fail(403,'Verify your email to view documents.');
 const mine=b.action==='mine';
 if(!mine){
  const staff=await db.from('admins').select('user_id').eq('user_id',user.id).maybeSingle();
  if(!staff.data||staff.error)return fail(403,'Admin access required.');
 }
 if(b.action==='status'&&statuses.includes(b.status)){
  const {data,error}=await table().update({status:b.status}).eq('id',b.id).select('id,status').single();
  if(error)throw error;
  return reply(200,data);
 }
 if(!mine&&b.action!=='admin')return fail(400,'Unknown action.');
 const start=Number.isSafeInteger(b.start)&&b.start>=0?b.start:0;
 let q=table().select(visible).order('created_at',{ascending:false}).order('id').range(start,start+49);
 if(mine)q=q.eq('email',user.email.trim().toLowerCase());
 if(mine&&b.id)q=q.eq('id',b.id);
 const {data,error}=await q;
 if(error)throw error;
 return reply(200,{rows:data});
}
export default async (req,context)=>{
 try{
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const db=createClient(process.env.SUPABASE_URL,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const source=createHmac('sha256',key).update('orders:'+context.ip).digest('hex');
  return await handle(req,db,source);
 }catch{return fail(500,'We could not confirm this request. Please retry or contact info@nectar-fusions.com.')}
};