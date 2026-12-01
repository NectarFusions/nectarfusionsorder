import { db, ok, bad } from "./_square.mjs";

const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function summary(supa){
  const buckets=await Promise.all([1,2,3,4,5].map(async rating=>{
    const [anonymous,approved]=await Promise.all([
      supa.from("quick_bee_ratings").select("id",{head:true,count:"exact"}).eq("rating",rating),
      supa.from("reviews").select("id",{head:true,count:"exact"}).eq("status","approved").eq("rating",rating)
    ]);
    if(anonymous.error||approved.error)throw new Error("Could not count ratings");
    return {rating,count:(anonymous.count||0)+(approved.count||0)};
  }));
  const count=buckets.reduce((n,b)=>n+b.count,0);
  return {count,average:count?buckets.reduce((n,b)=>n+b.rating*b.count,0)/count:0};
}
export default async(req)=>{
  if(req.method!=="GET"&&req.method!=="POST")return bad("GET or POST only",405);
  try{
    const supa=db();
    if(req.method==="GET")return ok({summary:await summary(supa)});
    const input=await req.json();
    if(input.website)return ok({submitted:true});
    const {rating,id,startedAt}=input;
    if(!Number.isInteger(rating)||rating<1||rating>5||typeof id!=="string"||!UUID_RE.test(id))return bad("Choose a bee rating from 1 to 5.");
    if(!Number.isFinite(startedAt)||Date.now()-startedAt<900)return bad("Please take a moment before submitting.");
    const {error}=await supa.from("quick_bee_ratings").insert({id,rating});
    const duplicate=error?.code==="23505";
    if(error&&!duplicate)throw new Error(error.message);
    return ok({submitted:true,duplicate,summary:await summary(supa)});
  }catch(error){console.error("Bee rating request failed:",error.message);return bad("Ratings are temporarily unavailable. Please try again.",500);}
};
