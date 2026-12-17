import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { PDFDocument, PDFTextField, PDFRadioGroup } from "pdf-lib";
import { createHash } from "node:crypto";
import { square, site } from "./_square.mjs";
import { FORMS, clean, norm, moneyCents, positiveInt, screenEnrollment } from "../../src/lib/partnerEnrollmentCore.mjs";

const OWNER="info@nectar-fusions.com", FROM="NectarFusions <orders@nectar-fusions.com>";
const visible="id,partner_id,form_kind,program_key,file_name,fields,screening,status,approval,order_id,notification_status,created_at,updated_at,order:partner_store_orders(id,order_no,status,paid,total_cents,square_link_url)";
const active=new Set(["approved","onboarding","active_opening","active_ongoing","optimize"]);
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s||""));
const safeUrl=s=>{try{const u=new URL(s);return u.protocol==="https:"&&["square.link","checkout.square.site","checkout.square.com","squareup.com","squareupsandbox.com"].some(d=>u.hostname===d||u.hostname.endsWith("."+d))?u.href:null;}catch{return null;}};
const allowedField=/^(?:business|dba|contact|email|phone|account_id|tax_status|billing|delivery|fulfillment|buyer_signature|buyer_date|seller_approval|seller_date_ref|trial_mix|trial_mix_details|assortments|requested_date|order_notes|merchandise|freight|tax|total|po|order_mode|schedule|event|custom_details|quote_id_date|prepared_for|approved_specifications|frequency|custom_terms|deposit|balance|valid_until|order_[1-5]_[1-5]_[A-Za-z0-9_$/]+)$/;
async function extract(bytes){
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});
  if(pdf.getPageCount()!==2) throw Error("This is not a two-page enrollment form.");
  const fields={};
  for(const f of pdf.getForm().getFields()){
    const name=f.getName();
    if(!allowedField.test(name))continue;
    if(f instanceof PDFTextField)fields[name]=clean(f.getText(),2000);
    if(f instanceof PDFRadioGroup)fields[name]=clean(f.getSelected(),100);
  }
  return fields;
}
async function notify(admin,row,account){
  let status="failed";
  try{
    const key=clean(process.env.RESEND_API_KEY);
    if(!key)throw Error("Email service not configured");
    const resend=new Resend(key);
    const result=await resend.emails.send({from:FROM,to:OWNER,subject:"New partner enrollment — "+clean(account.business_name,140),
      html:"<h2>"+esc(account.business_name)+"</h2><p>Submitted "+esc(FORMS[row.form_kind].label)+" (v4.0).</p><p>Reference: "+esc(row.id)+"</p><p>Status: "+esc(row.status)+"</p><p>Open Admin → Partner Commerce → Enrollments to view the signed document and payment eligibility.</p>"});
    if(result?.error)throw Error("Email provider rejected notification");
    status="sent";
  }catch(e){console.error("Partner enrollment email failed",row.id,e.message);}
  await admin.from("partner_enrollments").update({notification_status:status,updated_at:new Date().toISOString()}).eq("id",row.id);
  return status;
}
function approvalFor(screen,fields,source){
  return {source,items:screen.items,subtotalCents:screen.subtotalCents,freightCents:0,totalCents:screen.subtotalCents,fulfillment:"pickup",neededBy:/^\d{4}-\d{2}-\d{2}$/.test(fields.requested_date||"")?fields.requested_date:null};
}
function completeSigned(fields,account,userEmail){
  return ["business","contact","email","billing","buyer_signature","buyer_date","fulfillment"].every(k=>clean(fields[k]))&&
    [norm(account.email),norm(userEmail)].includes(norm(fields.email))&&norm(fields.business)===norm(account.business_name);
}
function manualQuote(row,body){
  const f=row.fields||{};
  if(!["business","contact","email","billing","buyer_signature","buyer_date","fulfillment"].every(k=>clean(f[k])))throw Error("The signed business and fulfillment fields must be complete.");
  if(f.fulfillment!=="pickup")throw Error("Shipping and local delivery require a separate confirmed freight workflow.");
  if(f.order_mode==="monthly")throw Error("Monthly subscriptions need secure recurring-payment setup. Use the subscription workflow.");
  if(clean(f.deposit)&&moneyCents(f.deposit)!==0)throw Error("Deposits must be invoiced separately; do not mark a partly paid order fulfilled.");
  const amount=moneyCents(body.approvedTotal);
  if(!amount||amount>2000000)throw Error("Enter a valid full approved order amount.");
  if(clean(f.total)&&moneyCents(f.total)!==amount)throw Error("Approved amount must match the buyer's signed total.");
  // Only an authenticated owner/admin can approve these prices. The signed PDF remains the specification.
  const confirmed=[];
  for(let i=1;i<=5;i++){
    const p="order_"+i+"_";
    const format=clean(f[p+"1_Format"]||f[p+"1_Format_/_size"]);
    const flavor=clean(f[p+"2_Flavor"]||f[p+"2_Flavor_/_specification"]);
    const q=positiveInt(f[p+"3_Qty"]||f[p+"3_Cases"]);
    const unit=moneyCents(f[p+"4_Unit_$"]||f[p+"4_$_/_case"]);
    if(!format&&!flavor&&!q&&!unit)continue;
    if(!format||!flavor||!q||!unit)throw Error("Each quoted line must have format, specification, quantity and unit price.");
    const category=row.program_key==="retail"?"retail":row.program_key==="foodservice"?"bulk":"gift";
    confirmed.push({category,product_key:"enrollment-approved-"+i,size_label:format,flavor_name:flavor,quantity:q,unit_price_cents:unit,line_total_cents:q*unit,details:{enrollment_id:row.id,quoted_unit:row.form_kind==="retail"?"case":"unit",custom:true}});
  }
  if(!confirmed.length)throw Error("No complete priced order lines. Use the standard trial approval or obtain an approved quote.");
  if(confirmed.reduce((s,i)=>s+i.line_total_cents,0)!==amount)throw Error("Approved lines must add to the full amount. Taxes, freight and deposits require separate approval.");
  if((clean(f.tax)&&moneyCents(f.tax)!==0)||(clean(f.freight)&&moneyCents(f.freight)!==0))throw Error("This checkout supports tax-confirmed pickup orders only.");
  return {source:"admin_quote",items:confirmed,subtotalCents:amount,freightCents:0,totalCents:amount,fulfillment:"pickup",neededBy:/^\d{4}-\d{2}-\d{2}$/.test(f.requested_date||"")?f.requested_date:null};
}
export default async req=>{
  if(req.method!=="POST")return json(405,{error:"POST only"});
  const token=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token)return json(401,{error:"Sign in to the partner portal."});
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY)return json(503,{error:"Enrollment service not configured."});
  const admin=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const {data:auth,error:authError}=await admin.auth.getUser(token);
  if(authError||!auth?.user)return json(401,{error:"Your session expired. Sign in again."});
  let body;
  try{const raw=await req.text();if(raw.length>2200000)return json(413,{error:"PDF must be 1.5 MB or smaller."});body=JSON.parse(raw);}catch{return json(400,{error:"Invalid submission."});}
  const action=clean(body.action,30);
  try{
    const {data:staff,error:staffError}=await admin.from("admins").select("user_id").eq("user_id",auth.user.id).maybeSingle();
    if(staffError)throw staffError;
    const isAdmin=!!staff;
    let account=null;
    if(!isAdmin){
      const {data:map,error:mapError}=await admin.from("partner_users").select("partner_id").eq("user_id",auth.user.id).eq("active",true).maybeSingle();
      if(mapError||!map)return json(403,{error:"Partner portal access is required."});
      const {data:a,error:aError}=await admin.from("partner_accounts").select("id,business_name,email,auth_access_enabled,relationship_status").eq("id",map.partner_id).single();
      if(aError||!a||!a.auth_access_enabled||!active.has(a.relationship_status))return json(403,{error:"Partner access is not active."});
      account=a;
    }
    if(action==="templates"){
      const {data,error}=await admin.from("partner_enrollment_templates").select("form_kind,form_version,file_name,updated_at").order("form_kind");
      if(error)throw error;
      return json(200,{templates:data||[]});
    }
    if(action==="template"||action==="set_template"){
      const kind=clean(body.kind,30);
      if(!Object.hasOwn(FORMS,kind))return json(400,{error:"Select a valid form."});
      if(action==="template"){
        const {data,error}=await admin.from("partner_enrollment_templates").select("file_name,pdf_base64").eq("form_kind",kind).maybeSingle();
        if(error)throw error;
        if(!data)return json(404,{error:"This form has not been published. Use the PDF NectarFusions provided to you."});
        return json(200,{fileName:data.file_name,pdfBase64:data.pdf_base64});
      }
      if(!isAdmin)return json(403,{error:"Admin access required."});
      const encoded=String(body.pdfBase64||"");
      if(!encoded||encoded.length>2100000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return json(400,{error:"Choose a PDF up to 1.5 MB."});
      const bytes=Buffer.from(encoded,"base64");
      if(bytes.length>1572864||bytes.subarray(0,5).toString()!=="%PDF-")return json(400,{error:"Invalid PDF."});
      const fields=await extract(bytes);
      if(!Object.hasOwn(fields,"buyer_signature")||!Object.hasOwn(fields,"business")||!Object.hasOwn(fields,"fulfillment")||clean(fields.business)||clean(fields.buyer_signature))return json(400,{error:"Upload the blank version 4.0 two-page form, not a signed customer document."});
      const {error}=await admin.from("partner_enrollment_templates").upsert({form_kind:kind,form_version:"4.0",file_name:clean(body.fileName,160).replace(/[^A-Za-z0-9_. -]/g,"_")||kind+".pdf",pdf_base64:encoded,file_sha256:createHash("sha256").update(bytes).digest("hex"),updated_by:auth.user.id,updated_at:new Date().toISOString()},{onConflict:"form_kind"});
      if(error)throw error;
      return json(200,{ok:true});
    }
    if(action==="list"){
      let query=admin.from("partner_enrollments").select(visible).order("created_at",{ascending:false}).limit(100);
      if(!isAdmin)query=query.eq("partner_id",account.id);
      const {data,error}=await query;
      if(error)throw error;
      return json(200,{rows:data||[]});
    }
    if(action==="submit"){
      if(isAdmin)return json(403,{error:"Submit from the partner account."});
      const kind=clean(body.kind,30);
      if(!Object.hasOwn(FORMS,kind))return json(400,{error:"Select the corresponding form type."});
      const encoded=String(body.pdfBase64||"");
      if(!encoded||encoded.length>2100000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return json(400,{error:"Choose a PDF up to 1.5 MB."});
      const bytes=Buffer.from(encoded,"base64");
      if(bytes.length>1572864||bytes.subarray(0,5).toString()!=="%PDF-")return json(400,{error:"Choose a valid PDF up to 1.5 MB."});
      const sha=createHash("sha256").update(bytes).digest("hex");
      const {data:existing,error:existingError}=await admin.from("partner_enrollments").select(visible).eq("partner_id",account.id).eq("form_kind",kind).eq("file_sha256",sha).maybeSingle();
      if(existingError)throw existingError;
      if(existing)return json(200,{row:existing,duplicate:true});
      let fields={},parseWarning="";
      try{fields=await extract(bytes);}catch(e){parseWarning="PDF fields could not be read; the original is saved for review.";}
      const screen=screenEnrollment(kind,fields);
      if(parseWarning)screen.reasons.push(parseWarning);
      if(!completeSigned(fields,account,auth.user.email))screen.reasons.push("Signed business identity or email needs confirmation.");
      const {data:program,error:programError}=await admin.from("partner_account_programs").select("status").eq("partner_id",account.id).eq("program_key",FORMS[kind].program).maybeSingle();
      if(programError)throw programError;
      if(program?.status!=="approved")screen.reasons.push("Requested program is not approved for this account.");
      const autoEnabled=process.env.PARTNER_ENROLLMENT_AUTO_CHECKOUT==="true"&&process.env.PARTNER_ENROLLMENT_PICKUP_TAX_CONFIRMED==="true";
      if(!autoEnabled)screen.reasons.push("Automatic pickup checkout has not been released by NectarFusions.");
      const approval=screen.eligible&&screen.reasons.length===0?approvalFor(screen,fields,"verified_catalog_v4"):null;
      const {data:row,error}=await admin.from("partner_enrollments").insert({partner_id:account.id,submitted_by:auth.user.id,form_kind:kind,program_key:FORMS[kind].program,file_name:clean(body.fileName,160).replace(/[^A-Za-z0-9_. -]/g,"_")||"enrollment.pdf",file_sha256:sha,pdf_base64:encoded,fields,screening:screen,status:approval?"ready_to_pay":"needs_review",approval}).select(visible).single();
      if(error?.code==="23505"){
        const {data:duplicate}=await admin.from("partner_enrollments").select(visible).eq("partner_id",account.id).eq("form_kind",kind).eq("file_sha256",sha).single();
        if(duplicate)return json(200,{row:duplicate,duplicate:true});
      }
      if(error||!row)throw error||Error("Enrollment could not be saved.");
      const notificationStatus=await notify(admin,row,account);
      return json(200,{row:{...row,notification_status:notificationStatus}});
    }
    if(!uuid(body.id))return json(400,{error:"Invalid enrollment reference."});
    let query=admin.from("partner_enrollments").select(visible+(action==="download"?",pdf_base64":"")).eq("id",body.id);
    if(!isAdmin)query=query.eq("partner_id",account.id);
    const {data:row,error:readError}=await query.maybeSingle();
    if(readError)throw readError;
    if(!row)return json(404,{error:"Enrollment not found."});
    if(action==="download")return json(200,{fileName:row.file_name,pdfBase64:row.pdf_base64});
    if(action==="notify"){
      if(!isAdmin)return json(403,{error:"Admin access required."});
      if(row.notification_status==="sent")return json(200,{notificationStatus:"sent"});
      const {data:a,error}=await admin.from("partner_accounts").select("business_name").eq("id",row.partner_id).single();
      if(error)throw error;
      return json(200,{notificationStatus:await notify(admin,row,a)});
    }
    if(action==="approve"){
      if(!isAdmin)return json(403,{error:"Admin access required."});
      if(row.order_id||row.status==="declined")return json(409,{error:"This enrollment cannot be changed after order creation or decline."});
      if(body.confirmed!==true)return json(400,{error:"Confirm pricing, stock/capacity, fulfillment, identity, terms and no tax due."});
      const {data:p,error:pError}=await admin.from("partner_account_programs").select("status").eq("partner_id",row.partner_id).eq("program_key",row.program_key).maybeSingle();
      if(pError)throw pError;
      if(p?.status!=="approved")return json(409,{error:"Approve this partner's program in the existing Partners tab first."});
      const screen=screenEnrollment(row.form_kind,row.fields||{});
      const approval=screen.eligible?approvalFor(screen,row.fields,"admin_verified_catalog_v4"):manualQuote(row,body);
      const {data:updated,error}=await admin.from("partner_enrollments").update({approval:{...approval,approvedBy:auth.user.id,approvedAt:new Date().toISOString()},status:"ready_to_pay",updated_at:new Date().toISOString()}).eq("id",row.id).is("order_id",null).neq("status","declined").select(visible).maybeSingle();
      if(error)throw error;
      if(!updated)return json(409,{error:"The order changed. Refresh the enrollment."});
      return json(200,{row:updated});
    }
    if(action==="decline"){
      if(!isAdmin)return json(403,{error:"Admin access required."});
      const {data,error}=await admin.from("partner_enrollments").update({status:"declined",approval:null,updated_at:new Date().toISOString()}).eq("id",row.id).is("order_id",null).select("id").maybeSingle();
      if(error)throw error;
      if(!data)return json(409,{error:"An existing order must be handled through the Orders tab."});
      return json(200,{ok:true});
    }
    if(action==="checkout"){
      if(isAdmin)return json(403,{error:"The partner must initiate payment."});
      if(row.status!=="ready_to_pay"||!row.approval)return json(409,{error:"This order is awaiting confirmation."});
      const {data:orderId,error:rpcError}=await admin.rpc("create_partner_enrollment_order",{p_enrollment_id:row.id});
      if(rpcError)throw rpcError;
      const {data:order,error:oError}=await admin.from("partner_store_orders").select("id,order_no,paid,status,square_link_url,total_cents,email,items:partner_store_order_items(size_label,flavor_name,quantity,unit_price_cents)").eq("id",orderId).eq("partner_id",account.id).single();
      if(oError||!order)throw oError||Error("Order unavailable.");
      if(order.paid||order.status==="cancelled")return json(409,{error:"This order is already paid or cancelled."});
      if(safeUrl(order.square_link_url))return json(200,{checkoutUrl:safeUrl(order.square_link_url),orderNo:order.order_no});
      if(!process.env.SQUARE_LOCATION_ID||!process.env.SQUARE_ACCESS_TOKEN)return json(503,{error:"Order saved; payment service is unavailable. Do not resubmit."});
      const lineItems=(order.items||[]).map(i=>({name:clean([i.size_label,i.flavor_name].filter(Boolean).join(" — "),120)||"Honey order",quantity:String(i.quantity),base_price_money:{amount:i.unit_price_cents,currency:"USD"}}));
      if(lineItems.reduce((a,i)=>a+Number(i.quantity)*i.base_price_money.amount,0)!==order.total_cents)throw Error("Order total needs review.");
      const sq=await square("/v2/online-checkout/payment-links",{body:{idempotency_key:"enr-"+row.id,order:{location_id:process.env.SQUARE_LOCATION_ID,reference_id:order.order_no,line_items:lineItems},checkout_options:{redirect_url:(site()||"https://nectar-fusions.com")+"/partner/login?partner-order="+encodeURIComponent(order.order_no),ask_for_shipping_address:false,merchant_support_email:OWNER},pre_populated_data:{buyer_email:order.email},description:"NectarFusions order "+order.order_no}});
      const link=sq?.payment_link,url=safeUrl(link?.url);
      if(!url||!link?.id||!link?.order_id)throw Error("Square did not provide a valid payment link.");
      const {error:saveError}=await admin.from("partner_store_orders").update({square_link_url:url,square_link_id:link.id,square_order_id:link.order_id,updated_at:new Date().toISOString()}).eq("id",order.id);
      if(saveError)throw saveError;
      return json(200,{checkoutUrl:url,orderNo:order.order_no});
    }
    return json(400,{error:"Unknown enrollment action."});
  }catch(error){
    console.error("Partner enrollment action failed",action,error?.message||error);
    return json(400,{error:action==="checkout"?"Payment could not be opened. Your submission is saved; use the same Pay Now button to retry.":action==="approve"?clean(error.message,240)||"Approval could not be saved.":"The enrollment action could not be completed. Please retry or contact NectarFusions."});
  }
};
