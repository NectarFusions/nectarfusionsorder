import { db, ok, bad } from "./_square.mjs";
import payLink from "./pay-link.mjs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default async(req)=>{
  if(req.method!=="POST")return bad("POST only",405);
  try {
    const {items,requestId,marketDateId}=await req.json();
    if(!Array.isArray(items)||!items.length||items.length>50||typeof requestId!=="string"||!uuid.test(requestId)||(marketDateId!=null&&(typeof marketDateId!=="string"||!uuid.test(marketDateId))))return bad("Invalid market checkout.");
    const supa=db();
    const {data,error}=await supa.rpc("place_market_scan_order",{p_items:items,p_request_id:requestId,p_market_date_id:marketDateId||null});
    if(error){console.error("Market order rejected",error.message);return bad("Unable to place this market order. Check your cart and try again.",409);}
    const order=Array.isArray(data)?data[0]:data;
    if(!order?.token)return bad("Market order could not be saved.",500);
    try{
      const response=await payLink(new Request(req.url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:order.token})}));
      const result=await response.json();
      if(response.ok&&result.url)return ok({url:result.url});
    }catch(error){console.error("Square market checkout failed",error.message);}
    return ok({token:order.token});
  }catch(error){console.error("Market checkout failed",error.message);return bad("Unable to start Square checkout. Try again.",500);}
};
