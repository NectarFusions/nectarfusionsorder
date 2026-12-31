import { createClient } from "@supabase/supabase-js";
import { db } from "./_square.mjs";

const TABLE="community_recipe_submissions", BUCKET="community-recipe-images";
const STATES=new Set(["pending","selected","declined","archived"]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow, noarchive"}});
async function requireAdmin(req,supa) {
  const match=(req.headers.get("authorization")||"").match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const client=createClient(process.env.SUPABASE_URL,process.env.VITE_SUPABASE_ANON_KEY||process.env.SUPABASE_ANON_KEY);
  const {data,error}=await client.auth.getUser(match[1]);
  if(error||!data?.user) return null;
  const {data:admin,error:adminError}=await supa.from("admins").select("user_id").eq("user_id",data.user.id).maybeSingle();
  return !adminError&&admin ? data.user : null;
}
async function detail(supa,id) {
  const {data,error}=await supa.from(TABLE).select("*").eq("id",id).maybeSingle();
  if(error) throw error;
  if(!data) return null;
  const imageUrls = await Promise.all(data.image_paths.map(async path=>{
    const {data:signed,error:err}=await supa.storage.from(BUCKET).createSignedUrl(path,3600);
    return err?null:signed?.signedUrl||null;
  }));
  return {...data,image_urls:imageUrls};
}
export default async function handler(req) {
  if(!["GET","POST"].includes(req.method)) return reply({error:"Method not allowed."},405);
  try {
    const supa=db(), user=await requireAdmin(req,supa);
    if(!user) return reply({error:"Admin authorization required."},401);
    if(req.method==="GET") {
      const u=new URL(req.url), id=u.searchParams.get("id");
      if(id) {
        if(!UUID.test(id)) return reply({error:"Invalid recipe ID."},400);
        const recipe=await detail(supa,id);
        return recipe?reply({recipe}):reply({error:"Recipe not found."},404);
      }
      const status=u.searchParams.get("status")||"pending";
      if(status!=="all"&&!STATES.has(status)) return reply({error:"Invalid review filter."},400);
      const page=Math.max(0,Math.min(10000,Number.parseInt(u.searchParams.get("page")||"0",10)||0));
      let query=supa.from(TABLE).select("id,recipe_title,credit_name,honey_flavor,category,status,created_at,image_paths",{count:"exact"}).order("created_at",{ascending:false}).order("id",{ascending:false});
      if(status!=="all") query=query.eq("status",status);
      const {data,error,count}=await query.range(page*20,page*20+19);
      if(error) throw error;
      return reply({recipes:(data||[]).map(({image_paths,...item})=>({...item,photo_count:image_paths.length})),count,page});
    }
    const body=await req.json().catch(()=>({}));
    if(!UUID.test(body.id||"")||!STATES.has(body.status)||typeof body.notes!=="string"||body.notes.length>5000) return reply({error:"Please check the review fields."},400);
    const {data,error}=await supa.from(TABLE).update({status:body.status,admin_notes:body.notes,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",body.id).select("id").maybeSingle();
    if(error) throw error;
    return data?reply({saved:true}):reply({error:"Recipe not found."},404);
  } catch(error) {
    console.error("Recipe admin failed:",error.code||error.name);
    return reply({error:"Recipe submissions could not be loaded or saved. Please try again."},500);
  }
}
