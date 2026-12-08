import {createClient} from "@supabase/supabase-js";
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const clean=(x,n)=>String(x||"").trim().slice(0,n);
export default async(req)=>{
 if(req.method!=="POST")return json(405,{error:"POST only"});
 const token=req.headers.get("authorization")||"";
 if(!token.startsWith("Bearer "))return json(401,{error:"Sign in first."});
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return json(500,{error:"Account service is not configured."});
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await admin.auth.getUser(token.slice(7));
 const user=data?.user;
 if(error||!user||!user.email_confirmed_at||!user.email)return json(403,{error:"Confirm your email to activate your account."});
 const meta=user.user_metadata||{};
 if(meta.white_label_signup!==true)return json(403,{error:"White label registration is required."});
 const email=user.email.toLowerCase(),business=clean(meta.business_name,160),contact=clean(meta.contact_name,160),phone=clean(meta.phone,80);
 if(!business||!contact)return json(400,{error:"Business name and contact name are required."});
 const {data:mapping,error:me}=await admin.from("partner_users").select("partner_id,active").eq("user_id",user.id).maybeSingle();
 if(me)return json(500,{error:"Could not check account."});
 if(mapping)return mapping.active?json(200,{ok:true}):json(403,{error:"Account access is disabled. Contact NectarFusions."});
 const {data:existing,error:ee}=await admin.from("partner_accounts").select("id,relationship_status,auth_access_enabled,email").eq("email",email).maybeSingle();
 if(ee)return json(500,{error:"Could not check business account."});
 let id=existing?.id;
 if(existing){
  const {data:owners,error:oe}=await admin.from("partner_users").select("id").eq("partner_id",id).limit(1);
  if(oe||owners?.length||!["application_received","needs_information","under_review"].includes(existing.relationship_status))return json(409,{error:"This email already has a business account. Contact NectarFusions to recover access."});
  const {data:program,error:pe}=await admin.from("partner_account_programs").select("status").eq("partner_id",id).eq("program_key","business_gifting").maybeSingle();
  if(pe||["declined","suspended"].includes(program?.status))return json(403,{error:"Contact NectarFusions to restore account access."});
 }else{
  const {data:created,error:ce}=await admin.from("partner_accounts").insert({business_name:business,contact_name:contact,email,phone,relationship_status:"application_received",auth_access_enabled:false}).select("id").single();
  if(ce)return json(409,{error:"Could not create account. Please sign in again or contact NectarFusions."});id=created.id;
 }
 const now=new Date().toISOString();
 const {error:pe}=await admin.from("partner_account_programs").upsert({partner_id:id,program_key:"business_gifting",status:"approved",approved_at:now,updated_at:now},{onConflict:"partner_id,program_key"});
 if(pe)return json(500,{error:"Could not enable Business Gifting."});
 const {error:ue}=await admin.from("partner_accounts").update({relationship_status:"approved",auth_access_enabled:true,approved_at:now}).eq("id",id);
 if(ue)return json(500,{error:"Could not activate account."});
 const {error:le}=await admin.from("partner_users").insert({partner_id:id,user_id:user.id,email,partner_role:"owner",active:true,invited_at:now});
 if(le)return json(500,{error:"Could not link your login. Contact NectarFusions."});
 return json(200,{ok:true});
};