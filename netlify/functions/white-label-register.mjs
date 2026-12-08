import {createClient} from "@supabase/supabase-js";
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const clean=(v,n)=>String(v||"").trim().slice(0,n);
export default async(req)=>{
 if(req.method!=="POST")return json(405,{error:"POST only"});
 let b;try{b=await req.json();}catch{return json(400,{error:"Invalid registration."});}
 const email=clean(b.email,254).toLowerCase(),business=clean(b.businessName,160),contact=clean(b.contactName,160),phone=clean(b.phone,80),password=typeof b.password==="string"?b.password:"";
 if(!business||!contact||!/^([a-z0-9.!#$%&'*+/=?^_`{|}~-]+)@([a-z0-9-]+\.)+[a-z0-9-]+$/i.test(email)||password.length<8||password.length>128)return json(400,{error:"Complete your business details and use a password of at least 8 characters."});
 if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return json(500,{error:"Registration is not configured."});
 const admin=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 // Never grant access to an existing business record on the basis of an unverified address.
 const {data:existing,error:lookup}=await admin.from("partner_accounts").select("id").eq("email",email).maybeSingle();
 if(lookup)return json(500,{error:"Registration is temporarily unavailable."});
 if(existing)return json(409,{error:"An account may already exist. Please sign in or contact NectarFusions."});
 // Reserve the unique partner email before creating credentials. No existing account is modified.
 const {data:account,error:ae}=await admin.from("partner_accounts").insert({business_name:business,contact_name:contact,email,phone,relationship_status:"application_received",auth_access_enabled:false}).select("id").single();
 if(ae||!account)return json(409,{error:"An account may already exist. Please sign in or contact NectarFusions."});
 const {data:auth,error:ue}=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{white_label_self_registered:true},user_metadata:{business_name:business,contact_name:contact}});
 if(ue||!auth?.user){await admin.from("partner_accounts").delete().eq("id",account.id);return json(409,{error:"An account may already exist. Please sign in or contact NectarFusions."});}
 const uid=auth.user.id,now=new Date().toISOString();
 try{
  const {error:pe}=await admin.from("partner_account_programs").insert({partner_id:account.id,program_key:"business_gifting",status:"approved",approved_at:now,updated_at:now});if(pe)throw pe;
  const {error:le}=await admin.from("partner_users").insert({partner_id:account.id,user_id:uid,email,partner_role:"owner",active:true,invited_at:now});if(le)throw le;
  const {error:ac}=await admin.from("partner_accounts").update({relationship_status:"approved",auth_access_enabled:true,approved_at:now}).eq("id",account.id);if(ac)throw ac;
  return json(201,{ok:true});
 }catch{await admin.from("partner_accounts").delete().eq("id",account.id);await admin.auth.admin.deleteUser(uid);return json(500,{error:"Could not finish registration. Please try again."});}
};