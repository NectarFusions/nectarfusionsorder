import { db,ok,bad } from "./_square.mjs";
export default async(req)=>{
 if(req.method!=="POST")return bad("POST only",405);
 try{
  const {code}=await req.json();
  if(typeof code!=="string"||!code.trim()||code.length>160)return bad("Invalid label.");
  const supa=db();const value=code.trim();
  const cols="id,lot_code,item_id,status";
  let result=await supa.from("nfos_lots").select(cols).eq("barcode_value",value).limit(2);
  if(result.error)throw result.error;
  if(!result.data.length){result=await supa.from("nfos_lots").select(cols).eq("lot_code",value).is("barcode_value",null).limit(2);if(result.error)throw result.error;}
  if(!result.data.length)return bad("Lot barcode not recognized. Ask a team member for help.",404);
  if(result.data.length!==1)return bad("This lot code is ambiguous. Scan its unique barcode.",409);
  const lot=result.data[0];
  if(!["available","depleted"].includes(lot.status))return bad("This lot is not released for sale. Ask a team member.",409);
  const {data:item,error}=await supa.from("nfos_items").select("item_type,active,legacy_flavor_id,legacy_size_id,legacy_texture").eq("id",lot.item_id).maybeSingle();
  if(error)throw error;
  if(!item?.active||item.item_type!=="finished_good"||!["4oz","7oz","1lb","gift-bear-6oz","gift-bear-13oz"].includes(item.legacy_size_id))return bad("This is not a supported finished honey product.",409);
  const {data:flavor,error:fe}=await supa.from("flavors").select("id,name,active").eq("id",item.legacy_flavor_id).maybeSingle();
  if(fe)throw fe;
  if(!flavor?.active)return bad("This honey is no longer available for sale.",409);
  return ok({lot:{id:lot.id,code:lot.lot_code,flavorId:flavor.id,flavorName:flavor.name,sizeId:item.legacy_size_id,texture:item.legacy_texture||"regular"}});
 }catch(e){console.error("Market lot lookup:",e.message);return bad("Lot lookup temporarily unavailable.",503);}
};
